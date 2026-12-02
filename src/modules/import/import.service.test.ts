import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { InvalidIbanError, NotUtf8Error } from '../../errors/app-error.js'
import { syntheticIban } from '../../lib/iban.fixture.js'
import type { AppDriveClient } from '../../lib/drive.js'
import type { ParsedMovement, ParsedStatement } from '../../lib/parsed-statement.js'
import { ValidationError } from '../../errors/app-error.js'
import type {
  ProductParserAdapter,
  SavingsSnapshotInput,
} from '../investments/investments.types.js'
import type { AppPrismaClient, TransactionClient } from '../../lib/prisma.js'
import { persistSavingsSnapshot } from '../investments/investments.service.js'
import {
  deriveAnchorFromStatement,
  importPending,
  importStatement,
  toMovementRows,
  totals,
} from './import.service.js'
import type {
  AttemptedFileReport,
  AttemptedProductFileReport,
  BankParserAdapter,
  FileCounts,
} from './import.types.js'

const folderMime = 'application/vnd.google-apps.folder'

// ── Fixtures of the parsed contract ────────────────────────────────────────

function movement(overrides: Partial<ParsedMovement> = {}): ParsedMovement {
  return {
    bookingDate: '2026-07-24',
    valueDate: '2026-07-24',
    description: 'IMPORT TEST MOVEMENT',
    amount: -10,
    balance: null,
    currency: 'EUR',
    type: 'expense',
    daySequence: 1,
    ...overrides,
  }
}

function statement(bank: string, overrides: Partial<ParsedStatement> = {}): ParsedStatement {
  return {
    bank,
    accountIban: null,
    // The statement balance of feature 16 is parser-only: the importer neither
    // reads it nor persists it, so every double here leaves it as the contract
    // says a file without that line looks.
    accountBalance: null,
    movements: [movement()],
    unparsedRows: [],
    ...overrides,
  }
}

/**
 * A parser adapter declared HERE, in the test: the importer knows no bank, so
 * its own suite must not name one either (guarded by architecture.test.ts).
 */
function fakeAdapter(
  bank: string,
  parse: BankParserAdapter['parse'],
  extensions = ['.csv'],
): BankParserAdapter {
  return { bank, extensions, parse }
}

// ── Drive double ───────────────────────────────────────────────────────────

interface DriveTree {
  folders: Record<string, Array<{ id: string; name: string; createdTime?: string }>>
  files: Record<string, Array<{ id: string; name: string; mimeType: string }>>
}

interface DriveOverrides {
  get?: ReturnType<typeof vi.fn>
  update?: ReturnType<typeof vi.fn>
}

function buildDrive(tree: DriveTree, overrides: DriveOverrides = {}) {
  const list = vi.fn(async ({ q }: { q: string }) => {
    const parent = (q.match(/'([^']+)' in parents/) ?? [])[1] ?? ''
    if (q.includes(`mimeType != '${folderMime}'`)) {
      return { data: { files: tree.files[parent] ?? [] } }
    }
    if (q.includes("name = 'procesados'")) {
      const matches = (tree.folders[parent] ?? []).filter((folder) => folder.name === 'procesados')
      return { data: { files: matches } }
    }
    return { data: { files: tree.folders[parent] ?? [] } }
  })
  const get =
    overrides.get ??
    vi.fn(async ({ fileId }: { fileId: string }) => ({ data: Buffer.from(`content-of-${fileId}`) }))
  const update = overrides.update ?? vi.fn(async () => ({ data: {} }))
  const create = vi.fn(async () => ({ data: { id: 'created-folder' } }))
  const client = { files: { list, get, update, create } } as unknown as AppDriveClient
  return { client, list, get, update, create }
}

/** One bank folder, one year, the given files, with its `procesados/` present. */
function treeWith(
  bankSlug: string,
  files: Array<{ id: string; name: string }>,
  year = '2026',
): DriveTree {
  return {
    folders: {
      root: [{ id: `b-${bankSlug}`, name: bankSlug }],
      [`b-${bankSlug}`]: [{ id: `y-${bankSlug}`, name: year }],
      [`y-${bankSlug}`]: [
        { id: `proc-${bankSlug}`, name: 'procesados', createdTime: '2020-01-01T00:00:00Z' },
      ],
    },
    files: {
      [`y-${bankSlug}`]: files.map((file) => ({
        ...file,
        mimeType: 'text/csv',
      })),
    },
  }
}

// ── Pure mapping ───────────────────────────────────────────────────────────

describe('toMovementRows (mapping of specs/08-data-model/design.md §9)', () => {
  it('maps a parsed movement to a movement row of its account', () => {
    const [row] = toMovementRows(
      [
        movement({
          bookingDate: '2026-07-24',
          valueDate: '2026-07-25',
          description: 'RECIBO /Recibo GIMNASIO',
          amount: -34.15,
          balance: 22800.11,
          currency: 'USD',
          daySequence: 4,
        }),
      ],
      77,
    )

    expect(row).toEqual({
      accountId: 77,
      type: 'expense',
      bookingDate: new Date('2026-07-24T00:00:00.000Z'),
      valueDate: new Date('2026-07-25T00:00:00.000Z'),
      // Always positive: the sign lives in `type`. And a string, so no floating
      // point can reach a Decimal(10,2).
      amount: '34.15',
      description: 'RECIBO /Recibo GIMNASIO',
      balanceAfter: '22800.11',
      currency: 'USD',
      daySequence: 4,
      origin: 'imported',
      status: 'pending_review',
      categoryId: null,
      paymentMethod: null,
      transferId: null,
      productId: null,
      note: null,
    })
  })

  it('re-derives the type from the sign, with 0 becoming neutral', () => {
    const rows = toMovementRows(
      [
        // The `type` of the contract is deliberately wrong here: the importer
        // re-derives it, so the sign rule lives in a single place.
        movement({ amount: 150.25, type: 'expense' }),
        movement({ amount: 0, type: 'expense' }),
        movement({ amount: -1.5, type: 'income' }),
      ],
      1,
    )

    expect(rows.map((row) => [row.type, row.amount])).toEqual([
      ['income', '150.25'],
      ['neutral', '0.00'],
      ['expense', '1.50'],
    ])
  })

  it('keeps a balance the file does not carry as null and defaults an empty currency', () => {
    const [row] = toMovementRows([movement({ balance: null, currency: '' })], 1)

    expect(row.balanceAfter).toBeNull()
    expect(row.currency).toBe('EUR')
  })

  it('returns no rows for a statement with no movements', () => {
    expect(toMovementRows([], 1)).toEqual([])
  })
})

// ── The importer against the real database ─────────────────────────────────

describe('importPending', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let bankCounter = 0

  /** A bank slug of its own per test, so no test sees another test's accounts. */
  function uniqueBank(): string {
    bankCounter += 1
    const slug = `zz-import-${Date.now()}-${bankCounter}`
    usedBanks.push(slug)
    return slug
  }

  function uniqueIban(): string {
    return syntheticIban()
  }

  /**
   * How many accounts exist for THIS test's bank. Always scoped to its own slug:
   * the suite runs in parallel, so a global count would read other tests' rows.
   */
  function accountsOfTheBank(bank: string): Promise<number> {
    return app.prisma.account.count({ where: { bank: { equals: bank, mode: 'insensitive' } } })
  }

  function run(
    client: AppDriveClient,
    parsers: BankParserAdapter[],
    rootFolderId = 'root',
  ): ReturnType<typeof importPending> {
    return importPending({ client, prisma: app.prisma, rootFolderId, parsers })
  }

  function attempted(report: { files: unknown[] }, index = 0): AttemptedFileReport {
    const file = report.files[index] as AttemptedFileReport
    expect(file.status).not.toBe('skipped')
    return file
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        // Case-insensitive: one test registers its account with the bank name in
        // upper case, on purpose.
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      // Feature 48: the warnings an import now stores are deleted FIRST, both
      // because a descuadre holds a foreign key to the account and because a
      // leftover row would turn up in the listing of another test.
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  it('creates the account from the iban of the file and reports the defaults used (R4)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () => statement(bank, { accountIban: iban, movements: [movement()] })),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.account).toMatchObject({
      iban,
      bank,
      alias: `${bank} ···${iban.slice(-4)}`,
      type: 'checking',
      created: true,
      appliedDefaults: { alias: true, type: true },
    })
    expect(file.imported).toBe(1)
    expect(file.movedToProcessed).toBe(true)
    expect(update).toHaveBeenCalledOnce()

    const stored = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(await app.prisma.movement.count({ where: { accountId: stored.id } })).toBe(1)
  })

  it('stores every field of the mapping, ordered and enriched by nobody (R1, R12, R16)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [
            movement({
              bookingDate: '2026-07-31',
              valueDate: '2026-08-01',
              description: 'ABONO NOMINA',
              amount: 1500,
              balance: 10000,
              currency: '',
              daySequence: 1,
            }),
            movement({
              bookingDate: '2026-07-24',
              description: 'PAGO SIN SALDO',
              amount: -15,
              balance: null,
              daySequence: 2,
            }),
          ],
        }),
      ),
    ]

    await run(client, parsers)

    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const stored = await app.prisma.movement.findMany({
      where: { accountId: account.id },
      orderBy: [{ bookingDate: 'desc' }, { daySequence: 'desc' }],
    })

    expect(stored).toHaveLength(2)
    expect(stored[0].type).toBe('income')
    expect(stored[0].amount.toFixed(2)).toBe('1500.00')
    expect(stored[0].bookingDate.toISOString().slice(0, 10)).toBe('2026-07-31')
    expect(stored[0].valueDate.toISOString().slice(0, 10)).toBe('2026-08-01')
    expect(stored[0].balanceAfter?.toFixed(2)).toBe('10000.00')
    expect(stored[0].currency).toBe('EUR')
    // The balance the file does not carry is never invented (R12).
    expect(stored[1].balanceAfter).toBeNull()
    expect(stored[1].type).toBe('expense')
    expect(stored[1].amount.toFixed(2)).toBe('15.00')
    for (const row of stored) {
      expect(row.origin).toBe('imported')
      expect(row.status).toBe('pending_review')
      expect(row.categoryId).toBeNull()
      expect(row.paymentMethod).toBeNull()
      expect(row.transferId).toBeNull()
      expect(row.productId).toBeNull()
      expect(row.note).toBeNull()
    }

    // The balance of the account is READ from the statement, never summed (R12).
    const [withBalance] = await app.prisma.account.findMany({ where: { id: account.id } })
    expect(withBalance.initialBalance.toFixed(2)).toBe('0.00')
  })

  it('creates no InvestmentProduct nor Valuation while importing (R17)', async () => {
    const bank = uniqueBank()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: uniqueIban() }))]
    const productsBefore = await app.prisma.investmentProduct.count({ where: { bank } })

    await run(client, parsers)

    // Scoped to this test's own bank: the suite runs in parallel, so a global
    // count would be reading other tests' rows.
    expect(productsBefore).toBe(0)
    expect(await app.prisma.investmentProduct.count({ where: { bank } })).toBe(0)
    expect(await app.prisma.valuation.count({ where: { product: { bank } } })).toBe(0)
  })

  it('uses the single account already registered for the bank when the file has no iban (R5)', async () => {
    const bank = uniqueBank()
    const existing = await app.prisma.account.create({
      data: { iban: uniqueIban(), bank: bank.toUpperCase(), alias: 'already there' },
    })
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: null }))]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.account).toMatchObject({ id: existing.id, created: false })
    expect(await accountsOfTheBank(bank)).toBe(1)
    expect(await app.prisma.movement.count({ where: { accountId: existing.id } })).toBe(1)
  })

  it('fails with MISSING_ACCOUNT_DATA and creates no account when the bank has none (R6, R19)', async () => {
    const bank = uniqueBank()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: null }))]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(result.failedCount).toBe(1)
    expect(file.error?.code).toBe('MISSING_ACCOUNT_DATA')
    expect(file.error?.message).toContain('iban;<IBAN>')
    expect(file.account).toBeNull()
    expect(file.imported).toBe(0)
    // Nothing was created and the file stays pending in Drive.
    expect(await accountsOfTheBank(bank)).toBe(0)
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it('never creates an account without iban, whatever the file brings (R19)', async () => {
    const bank = uniqueBank()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    // An empty string is "no iban", exactly like null: it never creates anything.
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: '   ' }))]

    const result = await run(client, parsers)

    expect(attempted(result).error?.code).toBe('MISSING_ACCOUNT_DATA')
    expect(await accountsOfTheBank(bank)).toBe(0)
    expect(await app.prisma.account.count({ where: { iban: '' } })).toBe(0)
  })

  it('fails with MISSING_ACCOUNT_DATA when the bank has more than one account (R6)', async () => {
    const bank = uniqueBank()
    await app.prisma.account.create({ data: { iban: uniqueIban(), bank, alias: 'one' } })
    await app.prisma.account.create({ data: { iban: uniqueIban(), bank, alias: 'two' } })
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: null }))]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('MISSING_ACCOUNT_DATA')
    expect(file.error?.message).toContain('2 accounts registered')
    expect(update).not.toHaveBeenCalled()
  })

  it('reimports the same file without duplicating anything, and reports what it dropped (R7, R13)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const parse = () =>
      statement(bank, {
        accountIban: iban,
        movements: [
          movement({ description: 'FIRST', amount: -10, daySequence: 1 }),
          movement({ description: 'SECOND', amount: -20, daySequence: 2 }),
        ],
      })
    const first = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))

    const firstRun = await run(first.client, [fakeAdapter(bank, parse)])
    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const afterFirst = await app.prisma.movement.findMany({
      where: { accountId: account.id },
      orderBy: { id: 'asc' },
    })

    // The human put the file back in the year folder and imported it again.
    const second = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const secondRun = await run(second.client, [fakeAdapter(bank, parse)])

    expect(attempted(firstRun)).toMatchObject({ imported: 2, duplicates: 0 })
    expect(attempted(secondRun)).toMatchObject({ status: 'imported', imported: 0, duplicates: 2 })
    expect(secondRun.duplicateCount).toBe(2)
    // Case 3 of the zero-movements decision (feature 25): `imported: 0` because
    // every row was ALREADY stored is a healthy import, so the file still moves.
    expect(attempted(secondRun).movedToProcessed).toBe(true)

    const afterSecond = await app.prisma.movement.findMany({
      where: { accountId: account.id },
      orderBy: { id: 'asc' },
    })
    // Same rows, same ids, same values: the second run added nothing.
    expect(afterSecond).toEqual(afterFirst)
  })

  it('stores three identical lines of the same day as three movements (R8)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const identical = { description: 'PAGO DUPLICADO', amount: -50, bookingDate: '2026-07-24' }
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [
            movement({ ...identical, daySequence: 1 }),
            movement({ ...identical, daySequence: 2 }),
            movement({ ...identical, daySequence: 3 }),
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    expect(attempted(result)).toMatchObject({ imported: 3, duplicates: 0 })
    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const stored = await app.prisma.movement.findMany({ where: { accountId: account.id } })
    expect(stored).toHaveLength(3)
    expect(stored.map((row) => row.daySequence).sort()).toEqual([1, 2, 3])
  })

  it('moves the file to procesados only after its movements are stored (R9)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const tag = `MOVED-AFTER-${Date.now()}`
    let storedWhenMoved = -1
    const update = vi.fn(
      async (args: { fileId: string; addParents: string; removeParents: string }) => {
        storedWhenMoved = await app.prisma.movement.count({
          where: { description: { startsWith: tag } },
        })
        return { data: { id: args.fileId } }
      },
    )
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]), { update })
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [
            movement({ description: `${tag}-1`, daySequence: 1 }),
            movement({ description: `${tag}-2`, daySequence: 2 }),
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    // At the very moment of the move, both movements were already in the table.
    expect(storedWhenMoved).toBe(2)
    expect(attempted(result).movedToProcessed).toBe(true)
    expect(update.mock.calls[0][0]).toMatchObject({
      fileId: 'f1',
      addParents: `proc-${bank}`,
      removeParents: `y-${bank}`,
    })
  })

  it('does not move a file whose import failed and goes on with the rest (R10)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client, update } = buildDrive(
      treeWith(bank, [
        { id: 'bad', name: 'broken.csv' },
        { id: 'good', name: 'ok.csv' },
      ]),
    )
    const parsers = [
      fakeAdapter(bank, (content) => {
        if (content.toString('utf8').includes('bad')) {
          throw new Error('unreadable file')
        }
        return statement(bank, { accountIban: iban })
      }),
    ]

    const result = await run(client, parsers)

    const broken = attempted(result, 0)
    const ok = attempted(result, 1)
    expect(broken).toMatchObject({ fileId: 'bad', status: 'failed', movedToProcessed: false })
    expect(broken.error?.message).toContain('unreadable file')
    expect(ok).toMatchObject({ fileId: 'good', status: 'imported', movedToProcessed: true })
    // Only the healthy one moved; the broken one stays pending and retryable.
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.calls[0][0].fileId).toBe('good')
    expect(result.failedCount).toBe(1)
    expect(result.importedCount).toBe(1)
  })

  it('reports a file its parser refuses for not being UTF-8 with NOT_UTF8, and does not move it (feature 17)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client, update } = buildDrive(
      treeWith(bank, [
        { id: 'bad', name: 'ansi.csv' },
        { id: 'good', name: 'ok.csv' },
      ]),
    )
    // Any parser may reject the bytes of its file: the importer knows no bank,
    // it only propagates the per-file failure.
    const parsers = [
      fakeAdapter(bank, (content) => {
        if (content.toString('utf8').includes('bad')) {
          throw new NotUtf8Error('el archivo no está guardado en UTF-8 (byte 0xD3 …)')
        }
        return statement(bank, { accountIban: iban })
      }),
    ]

    const result = await run(client, parsers)

    const rejected = attempted(result, 0)
    expect(rejected).toMatchObject({ fileId: 'bad', status: 'failed', movedToProcessed: false })
    expect(rejected.error?.code).toBe('NOT_UTF8')
    expect(rejected.error?.message).toContain('UTF-8')
    expect(rejected.imported).toBe(0)
    // The rest of the batch is imported all the same, and only it moves.
    expect(attempted(result, 1)).toMatchObject({ fileId: 'good', status: 'imported' })
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.calls[0][0].fileId).toBe('good')
    expect(result.failedCount).toBe(1)
    expect(result.importedCount).toBe(1)
  })

  it('sanitizes a download failure instead of leaking the token (R10)', async () => {
    const bank = uniqueBank()
    const get = vi.fn(async () => {
      throw new Error('download failed for token 1//fake-token-value')
    })
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]), { get })
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: uniqueIban() }))]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('DRIVE_CONNECTION_ERROR')
    expect(JSON.stringify(file)).not.toContain('1//fake-token-value')
    expect(update).not.toHaveBeenCalled()
  })

  it('saves the good rows of a partial import, counts the unparsed ones and moves it anyway (R2, R11)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement({ description: 'GOOD ONE' })],
          unparsedRows: [
            { row: 42, reason: 'importe no interpretable' },
            { row: 43, reason: 'fecha de valor inválida' },
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file).toMatchObject({ status: 'imported', imported: 1, unparsedCount: 2 })
    expect(file.unparsedRows).toEqual([
      { row: 42, reason: 'importe no interpretable' },
      { row: 43, reason: 'fecha de valor inválida' },
    ])
    expect(result.unparsedCount).toBe(2)
    // A row nobody could read is reported, never a reason to hold the file back.
    expect(file.movedToProcessed).toBe(true)
    expect(update).toHaveBeenCalledOnce()
    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(await app.prisma.movement.count({ where: { accountId: account.id } })).toBe(1)
  })

  it('skips a file with no parser or an unsupported extension, importing and moving nothing (R14)', async () => {
    const bank = uniqueBank()
    const other = uniqueBank()
    const tree = treeWith(bank, [
      { id: 'f1', name: 'movs.csv' },
      { id: 'f2', name: 'fondo-indexado.json' },
    ])
    // A second bank folder whose bank has no parser at all.
    tree.folders.root.push({ id: `b-${other}`, name: other })
    tree.folders[`b-${other}`] = [{ id: `y-${other}`, name: '2026' }]
    tree.files[`y-${other}`] = [{ id: 'f3', name: 'extracto.csv', mimeType: 'text/csv' }]

    const { client, update, create } = buildDrive(tree)
    // The readable file brings a movement on purpose: since feature 25 a file
    // that parses to zero movements is a failure and does NOT move.
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, { accountIban: uniqueIban(), movements: [movement()] }),
      ),
    ]

    const result = await run(client, parsers)

    const byId = new Map(result.files.map((file) => [file.fileId, file]))
    expect(byId.get('f2')).toEqual({
      bank,
      year: '2026',
      fileId: 'f2',
      name: 'fondo-indexado.json',
      status: 'skipped',
      reason: `extensión no soportada por el parser de ${bank}`,
      movedToProcessed: false,
    })
    expect(byId.get('f3')).toMatchObject({
      status: 'skipped',
      reason: `no hay parser para el banco ${other}`,
      movedToProcessed: false,
    })
    expect(result.skippedCount).toBe(2)
    // Only the readable file moved, and no procesados/ was created for the bank
    // whose files were all skipped.
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.calls[0][0].fileId).toBe('f1')
    expect(create).not.toHaveBeenCalled()
  })

  it('reports nothing and touches nothing when there is no pending file', async () => {
    const bank = uniqueBank()
    const tree = treeWith(bank, [])
    const { client, get, update, create } = buildDrive(tree)

    const result = await run(client, [fakeAdapter(bank, () => statement(bank))])

    expect(result).toEqual({
      importedCount: 0,
      duplicateCount: 0,
      unparsedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      balanceMismatchCount: 0,
      importedProductCount: 0,
      anchoredCount: 0,
      balanceFilledCount: 0,
      files: [],
      // The detection runs even on an empty run (feature 40): "nothing was
      // looked at" would be indistinguishable from this otherwise. Same for
      // the categorization run (feature 43, R12).
      transfers: { pairsCreated: 0, ambiguousCount: 0, ambiguous: [] },
      categorization: {
        categorized: 0,
        categorizedMovements: [],
        conflictCount: 0,
        conflicts: [],
        unmatched: 0,
      },
      // The closing step runs too, and the test database has no seed
      // categories: `null`, never an absent field (2026-10-16).
      closing: null,
      // Feature 72: always present; nothing pending before nor after.
      needsAttention: {
        ownershipDoubtful: [],
        uncertainPurchases: [],
        doubtfulDeposits: [],
        balanceMismatches: [],
        unparsedRows: [],
        ambiguousTransfers: [],
        gaps: [],
        newCount: 0,
        pendingTotal: 0,
      },
    })
    expect(get).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('propagates a top-level Drive failure (it cannot even list the banks)', async () => {
    const list = vi.fn(async () => {
      throw new Error('network down')
    })
    const client = { files: { list } } as unknown as AppDriveClient

    await expect(run(client, [])).rejects.toMatchObject({ code: 'DRIVE_CONNECTION_ERROR' })
  })
  it('hands the parser the bytes of the download and reads the bank from the FOLDER (C1)', async () => {
    // The Drive folder is written in capitals, like a real one: the parser is
    // found through the normalized slug, never through the raw folder name.
    const bank = uniqueBank()
    const folder = bank.toUpperCase()
    const tree = treeWith(bank, [{ id: 'f1', name: 'movs.csv' }])
    tree.folders.root = [{ id: `b-${bank}`, name: folder }]
    const { client } = buildDrive(tree)
    const seen: string[] = []
    const parsers = [
      fakeAdapter(bank, (content) => {
        seen.push(content.toString('utf8'))
        return statement(bank, { accountIban: uniqueIban() })
      }),
    ]

    const result = await run(client, parsers)

    expect(seen).toEqual(['content-of-f1'])
    // The report keeps the folder as it is in Drive; the parser was chosen by slug.
    expect(attempted(result)).toMatchObject({ bank: folder, status: 'imported', imported: 1 })
  })

  it('imports the pending files of every year folder of a bank (C1)', async () => {
    const bank = uniqueBank()
    const tree = treeWith(bank, [{ id: 'f-old', name: 'old.csv' }], '2025')
    tree.folders[`b-${bank}`].push({ id: `y2-${bank}`, name: '2026' })
    tree.files[`y2-${bank}`] = [{ id: 'f-new', name: 'new.csv', mimeType: 'text/csv' }]
    const { client } = buildDrive(tree)
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: uniqueIban() }))]

    const result = await run(client, parsers)

    expect(result.files.map((file) => [file.year, file.name])).toEqual([
      ['2025', 'old.csv'],
      ['2026', 'new.csv'],
    ])
    expect(result.importedCount).toBe(2)
  })

  // ── Feature 25 `reimport-from-local-copy`: the zero-movements rule ───────
  //
  // The hole the diagnosis of 2026-08-20 left alive (its section 1.4): a file
  // nothing enters from used to be reported as `imported` and moved to
  // `procesados/` all the same, which is a one-way door.
  it('fails a file that parses with no error and brings no movement, and does NOT move it (C3, C4)', async () => {
    const bank = uniqueBank()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, { accountIban: uniqueIban(), movements: [], unparsedRows: [] }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('EMPTY_STATEMENT')
    expect(file.error?.message).toContain('no trae ni una línea de movimiento')
    expect(file.imported).toBe(0)
    expect(result.importedCount).toBe(0)
    expect(result.failedCount).toBe(1)
    // The two halves of the hole: it is not counted as imported AND it stays
    // pending in Drive, so it can be retried.
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it('creates no account for a file that brings no movement (C3)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: iban, movements: [] }))]

    const result = await run(client, parsers)

    expect(attempted(result).account).toBeNull()
    // The check runs before the account is resolved: an empty file cannot even
    // leave an account behind.
    expect(await accountsOfTheBank(bank)).toBe(0)
    expect(await app.prisma.account.findUnique({ where: { iban } })).toBeNull()
  })

  it('fails a file whose rows could ALL not be read with its own code, and does NOT move it (C4)', async () => {
    const bank = uniqueBank()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: uniqueIban(),
          movements: [],
          unparsedRows: [
            { row: 2, reason: 'importe no interpretable' },
            { row: 3, reason: 'importe no interpretable' },
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    // A different case from the empty one, so a different code: a full file
    // nobody can read is a format that changed.
    expect(file.error?.code).toBe('ALL_ROWS_UNPARSED')
    expect(file.error?.message).toContain('ninguna de las 2 líneas')
    expect(file.unparsedCount).toBe(2)
    expect(file.unparsedRows).toHaveLength(2)
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it('keeps moving a file where SOME rows were read: the rule is about zero, not about partial (C6)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement({ description: 'THE ONE GOOD ROW' })],
          unparsedRows: [{ row: 7, reason: 'fecha de valor inválida' }],
        }),
      ),
    ]

    const result = await run(client, parsers)

    expect(attempted(result)).toMatchObject({
      status: 'imported',
      imported: 1,
      unparsedCount: 1,
      movedToProcessed: true,
    })
    expect(update).toHaveBeenCalledOnce()
  })

  // ── Feature 21 `iban-normalization` ──────────────────────────────────────
  //
  // Criteria C2, C4 and C8 at the seam: the importer is where an IBAN becomes
  // an account, so it is where the same account written two ways used to become
  // two accounts.
  it('lands the file on the SAME account when the iban is written with spaces (C2, C8)', async () => {
    const bank = uniqueBank()
    const iban = uniqueIban()
    const spaced = (iban.match(/.{1,4}/g) ?? []).join(' ').toLowerCase()
    await app.prisma.account.create({ data: { iban, bank, alias: 'the one and only' } })
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: spaced }))]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.account).toMatchObject({ iban, created: false })
    // The whole point of the feature: ONE account, not two.
    expect(await accountsOfTheBank(bank)).toBe(1)
    const stored = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(await app.prisma.movement.count({ where: { accountId: stored.id } })).toBe(1)
  })

  it('fails the file and creates NO account when its iban is not valid (C4)', async () => {
    const bank = uniqueBank()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    // What a bank parser does with a mistyped IBAN since feature 21: it rejects
    // the file, the same way it rejects one that is not UTF-8.
    const parsers = [
      fakeAdapter(bank, () => {
        throw new InvalidIbanError(
          'el iban de la línea 2 no es válido: el dígito de control no cuadra',
        )
      }),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('INVALID_IBAN')
    expect(file.error?.message).toContain('el dígito de control no cuadra')
    expect(file.imported).toBe(0)
    expect(await accountsOfTheBank(bank)).toBe(0)
    // And the file stays pending in Drive, so fixing the line and re-running is
    // all it takes: nothing was half-imported (C8).
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })
})

// ── Feature 26: the SECOND registry, the product files ──────────────────────
//
// 🔒 Nothing here is real (ADR-017): the bank slugs are unique `zz-product-…`,
// the account names are generated and the five amounts are built by hand so
// they add up. The importer knows no bank and neither does its suite: the
// product adapter below is declared HERE, in the test.

/** The account file as the human writes it, wrong values included. */
type ProductFile = Record<string, unknown>

function productFile(overrides: ProductFile = {}): ProductFile {
  return {
    type: 'savings_account',
    name: 'Cuenta Sintetica Remunerada',
    date: '2026-08-31',
    openedAt: '2025-03-10',
    currency: 'EUR',
    openingBalance: 4000,
    moneyIn: 0,
    moneyOut: 0,
    interest: 6.4,
    balance: 4006.4,
    closedAt: null,
    ...overrides,
  }
}

function productBytes(file: ProductFile): Buffer {
  return Buffer.from(`${JSON.stringify(file, null, 2)}\n`, 'utf8')
}

/**
 * A PRODUCT parser adapter declared HERE, like `fakeAdapter` above. It repeats
 * the ONE rule this feature must not weaken -- the five amounts have to add up,
 * checked in whole cents -- because that check has to happen BEFORE anything is
 * written, and that is what these tests exercise.
 */
function fakeProductAdapter(bank: string, extensions = ['.json']): ProductParserAdapter {
  return {
    bank,
    extensions,
    parse(_fileName: string, content: Buffer): SavingsSnapshotInput {
      const raw = JSON.parse(content.toString('utf8')) as Record<string, number & string>
      const cents = (value: unknown) => Math.round(Number(value) * 100)
      const expected =
        cents(raw.openingBalance) + cents(raw.moneyIn) - cents(raw.moneyOut) + cents(raw.interest)
      if (Math.abs(cents(raw.balance) - expected) > 1) {
        throw new ValidationError(
          `los importes no cuadran: saldo final esperado ${(expected / 100).toFixed(2)}, ` +
            `escrito ${Number(raw.balance).toFixed(2)}`,
        )
      }
      return {
        bank: 'never-this-one',
        name: raw.name,
        type: 'savings_account',
        currency: raw.currency,
        openedAt: raw.openedAt,
        closedAt: raw.closedAt ?? null,
        date: raw.date,
        openingBalance: Number(raw.openingBalance),
        moneyIn: Number(raw.moneyIn),
        moneyOut: Number(raw.moneyOut),
        interest: Number(raw.interest),
        balance: Number(raw.balance),
      }
    },
  }
}

describe('totals (feature 45: the three totals the per-file reports already carried)', () => {
  const statementFile = (overrides: Partial<FileCounts> = {}): FileCounts => ({
    status: 'imported',
    imported: 3,
    duplicates: 1,
    unparsedCount: 0,
    balanceMismatches: [],
    anchored: false,
    balancesFilled: 0,
    ...overrides,
  })
  const storedProduct: FileCounts['product'] = {
    id: 1,
    bank: 'zz',
    name: 'x',
    type: 'savings_account',
    created: true,
  }

  it('adds them up from the per-file reports without changing the existing counters', () => {
    const files: FileCounts[] = [
      statementFile({ anchored: true, balancesFilled: 2 }),
      statementFile({ anchored: true, balancesFilled: 3, imported: 0, duplicates: 5 }),
      statementFile({ anchored: false, balancesFilled: 0 }),
      { status: 'imported', product: storedProduct },
      { status: 'imported', product: storedProduct },
      { status: 'skipped' },
    ]

    expect(totals(files)).toEqual({
      importedCount: 6,
      duplicateCount: 7,
      unparsedCount: 0,
      failedCount: 0,
      skippedCount: 1,
      balanceMismatchCount: 0,
      importedProductCount: 2,
      anchoredCount: 2,
      balanceFilledCount: 5,
    })
  })

  it('counts nothing from a failed file: it neither anchors, fills nor stores a product', () => {
    const files: FileCounts[] = [
      statementFile({ status: 'failed', imported: 0, duplicates: 0, anchored: false }),
      { status: 'failed', product: null },
    ]

    expect(totals(files)).toMatchObject({
      failedCount: 2,
      importedProductCount: 0,
      anchoredCount: 0,
      balanceFilledCount: 0,
    })
  })
})

describe('importPending: the product files (feature 26)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let bankCounter = 0

  function uniqueBank(): string {
    bankCounter += 1
    const slug = `zz-product-${Date.now()}-${bankCounter}`
    usedBanks.push(slug)
    return slug
  }

  function uniqueAccountName(): string {
    bankCounter += 1
    return `Cuenta Sintetica ${Date.now()}-${bankCounter}`
  }

  function run(
    client: AppDriveClient,
    parsers: BankParserAdapter[],
    productParsers: ProductParserAdapter[],
  ) {
    return importPending({
      client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers,
      productParsers,
    })
  }

  function productReport(report: { files: unknown[] }, index = 0): AttemptedProductFileReport {
    return report.files[index] as AttemptedProductFileReport
  }

  function productsOfTheBank(bank: string) {
    return app.prisma.investmentProduct.findMany({ where: { bank } })
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const products = await app.prisma.investmentProduct.findMany({
        where: { bank: { in: usedBanks } },
      })
      const ids = products.map((product) => product.id)
      await app.prisma.savingsSnapshot.deleteMany({ where: { productId: { in: ids } } })
      await app.prisma.investmentProduct.deleteMany({ where: { id: { in: ids } } })
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const accountIds = accounts.map((account) => account.id)
      await app.prisma.movement.deleteMany({ where: { accountId: { in: accountIds } } })
      await app.prisma.account.deleteMany({ where: { id: { in: accountIds } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  it('stops reporting the .json as skipped: it persists it and moves it (R10, R12, R13)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client, update } = buildDrive(
      treeWith(bank, [{ id: 'f1', name: 'cuenta-remunerada-2026-08-31.json' }]),
      { get: vi.fn(async () => ({ data: productBytes(productFile({ name })) })) },
    )

    const result = await run(client, [], [fakeProductAdapter(bank)])

    const file = productReport(result)
    expect(file.status).toBe('imported')
    expect(result.skippedCount).toBe(0)
    expect(file.product).toMatchObject({ bank, name, type: 'savings_account', created: true })
    expect(file.snapshot).toEqual({ date: '2026-08-31', created: true })
    // The move is a CONSEQUENCE of storing: the row is there and only then the
    // original travels to `procesados/` (ADR-025).
    expect(file.movedToProcessed).toBe(true)
    expect(update).toHaveBeenCalledTimes(1)

    const [product] = await productsOfTheBank(bank)
    expect(product.name).toBe(name)
    const photos = await app.prisma.savingsSnapshot.findMany({ where: { productId: product.id } })
    expect(photos).toHaveLength(1)
    expect(photos[0]?.balance.toFixed(2)).toBe('4006.40')
    expect(photos[0]?.interest.toFixed(2)).toBe('6.40')
  })

  it('takes the bank from the FOLDER and never from what the parser claims (R4)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'cuenta.json' }]), {
      get: vi.fn(async () => ({ data: productBytes(productFile({ name })) })),
    })

    await run(client, [], [fakeProductAdapter(bank)])

    // The double returns `bank: 'never-this-one'` on purpose.
    expect(await app.prisma.investmentProduct.count({ where: { bank: 'never-this-one' } })).toBe(0)
    expect((await productsOfTheBank(bank))[0]?.bank).toBe(bank)
  })

  it('adds one row for the next month and keeps the same account (R11, R7)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const months: Record<string, ProductFile> = {
      july: productFile({ name, date: '2026-07-31' }),
      august: productFile({
        name,
        date: '2026-08-31',
        openingBalance: 4006.4,
        balance: 4012.9,
        interest: 6.5,
      }),
    }
    const { client } = buildDrive(
      treeWith(bank, [
        { id: 'july', name: 'cuenta-07.json' },
        { id: 'august', name: 'cuenta-08.json' },
      ]),
      {
        get: vi.fn(async ({ fileId }: { fileId: string }) => ({
          data: productBytes(months[fileId]),
        })),
      },
    )

    const result = await run(client, [], [fakeProductAdapter(bank)])

    expect(result.files).toHaveLength(2)
    expect(productReport(result, 0).product?.created).toBe(true)
    expect(productReport(result, 1).product?.created).toBe(false)
    expect(result.importedProductCount).toBe(2)
    expect(await productsOfTheBank(bank)).toHaveLength(1)
    const photos = await app.prisma.savingsSnapshot.findMany({
      where: { product: { bank } },
      orderBy: { date: 'asc' },
    })
    expect(photos.map((photo) => photo.date.toISOString().slice(0, 10))).toEqual([
      '2026-07-31',
      '2026-08-31',
    ])
  })

  it('leaves NO trace when the five amounts do not add up (R8, R9, R12)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'cuenta.json' }]), {
      // A mistyped digit: 4106.40 where 4006.40 was due.
      get: vi.fn(async () => ({ data: productBytes(productFile({ name, balance: 4106.4 })) })),
    })

    const result = await run(client, [], [fakeProductAdapter(bank)])

    const file = productReport(result)
    expect(file.status).toBe('failed')
    expect(result.failedCount).toBe(1)
    expect(file.error?.message).toContain('los importes no cuadran')
    expect(file.error?.message).toContain('4106.40')
    expect(file.product).toBeNull()
    expect(file.snapshot).toBeNull()
    // Not the product, not the photo, and not the move: the file stays pending
    // in Drive so it can be fixed and uploaded again.
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
    expect(await productsOfTheBank(bank)).toEqual([])
    expect(await app.prisma.savingsSnapshot.count({ where: { product: { bank } } })).toBe(0)
  })

  it('reports created:false on the second pass of the same month (R6, R13)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const drive = () =>
      buildDrive(treeWith(bank, [{ id: 'f1', name: 'cuenta.json' }]), {
        get: vi.fn(async () => ({ data: productBytes(productFile({ name, balance: 4006.41 })) })),
      })

    const first = await run(drive().client, [], [fakeProductAdapter(bank)])
    const second = await run(drive().client, [], [fakeProductAdapter(bank)])

    expect(productReport(first).product?.created).toBe(true)
    expect(productReport(first).snapshot?.created).toBe(true)
    expect(productReport(second).product?.created).toBe(false)
    expect(productReport(second).snapshot?.created).toBe(false)
    expect(await productsOfTheBank(bank)).toHaveLength(1)
    expect(await app.prisma.savingsSnapshot.count({ where: { product: { bank } } })).toBe(1)
  })

  it('counts the stored product files of the run apart from the movements (feature 45)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client } = buildDrive(
      treeWith(bank, [
        { id: 'ok', name: 'cuenta-07.json' },
        { id: 'bad', name: 'cuenta-08.json' },
      ]),
      {
        get: vi.fn(async ({ fileId }: { fileId: string }) => ({
          data: productBytes(
            fileId === 'ok'
              ? productFile({ name, date: '2026-07-31' })
              : // A mistyped digit: 4106.40 where 4006.40 was due.
                productFile({ name, date: '2026-08-31', balance: 4106.4 }),
          ),
        })),
      },
    )

    const result = await run(client, [], [fakeProductAdapter(bank)])

    expect(productReport(result, 0).status).toBe('imported')
    expect(productReport(result, 1).status).toBe('failed')
    // The stored one shows up in its own total; the failed one only in
    // `failedCount`; and `importedCount` keeps counting movements, of which a
    // product file brings none.
    expect(result).toMatchObject({
      importedProductCount: 1,
      failedCount: 1,
      importedCount: 0,
      duplicateCount: 0,
      anchoredCount: 0,
      balanceFilledCount: 0,
    })
  })

  it('counts a product written again as stored, like the per-file report does (feature 45)', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const drive = () =>
      buildDrive(treeWith(bank, [{ id: 'f1', name: 'cuenta.json' }]), {
        get: vi.fn(async () => ({ data: productBytes(productFile({ name })) })),
      })

    await run(drive().client, [], [fakeProductAdapter(bank)])
    const second = await run(drive().client, [], [fakeProductAdapter(bank)])

    // Writing the same month again overwrites the photo instead of dropping it,
    // so it is `imported` with `created: false`, and the total says so too.
    expect(productReport(second).status).toBe('imported')
    expect(productReport(second).snapshot?.created).toBe(false)
    expect(second.importedProductCount).toBe(1)
  })

  it('keeps a file no registry reads as skipped, with the statement reason (R14)', async () => {
    const bank = uniqueBank()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'extracto.pdf' }]))

    const result = await run(client, [], [fakeProductAdapter(bank)])

    const file = result.files[0] as { status: string; reason: string; movedToProcessed: boolean }
    expect(file.status).toBe('skipped')
    expect(result.skippedCount).toBe(1)
    expect(file.reason).toBe(`no hay parser para el banco ${bank}`)
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it('imports a statement exactly as before while the product registry is wired (R14)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: iban }))]

    const result = await run(client, parsers, [fakeProductAdapter(bank)])

    const file = result.files[0] as AttemptedFileReport
    expect(file.status).toBe('imported')
    expect(result.importedCount).toBe(1)
    expect(result.skippedCount).toBe(0)
    expect(file.account?.iban).toBe(iban)
    expect(file.movedToProcessed).toBe(true)
    expect(update).toHaveBeenCalledTimes(1)
    // And not one investment row came out of a statement.
    expect(await productsOfTheBank(bank)).toEqual([])
  })

  it('writes no Account and no Movement when a product file is imported (R14)', async () => {
    const bank = uniqueBank()
    const accountsBefore = await app.prisma.account.count()
    const movementsBefore = await app.prisma.movement.count()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'cuenta.json' }]), {
      get: vi.fn(async () => ({ data: productBytes(productFile({ name: uniqueAccountName() })) })),
    })

    await run(client, [], [fakeProductAdapter(bank)])

    expect(await app.prisma.account.count()).toBe(accountsBefore)
    expect(await app.prisma.movement.count()).toBe(movementsBefore)
  })
})

/// ── Feature 53: two product files of one run with the same product and date ──
//
// 🔒 Nothing here is real (ADR-017): `zz-product-…` slugs, generated names and
// amounts built by hand so the five of each file add up.

describe('importPending: two product files of one run declaring the same product and date (feature 53)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let counter = 0

  /** The amounts of a second file: different from the default ones, and adding up. */
  const otherAmounts = {
    openingBalance: 3150.2,
    moneyIn: 120,
    moneyOut: 45.5,
    interest: 5.15,
    balance: 3229.85,
  }
  const firstAmounts = ['4000.00', '0.00', '0.00', '6.40', '4006.40']
  const secondAmounts = ['3150.20', '120.00', '45.50', '5.15', '3229.85']

  interface PendingProductFile {
    id: string
    name: string
    file: ProductFile
  }

  function uniqueBank(): string {
    counter += 1
    const slug = `zz-product-${Date.now()}-dup-${counter}`
    usedBanks.push(slug)
    return slug
  }

  function uniqueAccountName(): string {
    counter += 1
    return `Cuenta Sintetica Repetida ${Date.now()}-${counter}`
  }

  /** A tree of bank folders, each with its year folders and their pending files. */
  function treeOf(banks: Record<string, Record<string, PendingProductFile[]>>): DriveTree {
    const tree: DriveTree = { folders: { root: [] }, files: {} }
    for (const [bank, years] of Object.entries(banks)) {
      tree.folders.root.push({ id: `b-${bank}`, name: bank })
      tree.folders[`b-${bank}`] = []
      for (const [year, files] of Object.entries(years)) {
        const yearId = `y-${bank}-${year}`
        tree.folders[`b-${bank}`].push({ id: yearId, name: year })
        tree.folders[yearId] = [{ id: `proc-${yearId}`, name: 'procesados' }]
        tree.files[yearId] = files.map(({ id, name }) => ({
          id,
          name,
          mimeType: 'application/json',
        }))
      }
    }
    return tree
  }

  function driveOf(
    banks: Record<string, Record<string, PendingProductFile[]>>,
    overrides: DriveOverrides = {},
  ) {
    const contents = new Map<string, ProductFile>()
    for (const years of Object.values(banks)) {
      for (const files of Object.values(years)) {
        for (const { id, file } of files) {
          contents.set(id, file)
        }
      }
    }
    return buildDrive(treeOf(banks), {
      get: vi.fn(async ({ fileId }: { fileId: string }) => ({
        data: productBytes(contents.get(fileId) ?? {}),
      })),
      ...overrides,
    })
  }

  function run(client: AppDriveClient, banks: string[]) {
    return importPending({
      client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers: [],
      productParsers: banks.map((bank) => fakeProductAdapter(bank)),
    })
  }

  function reports(result: { files: unknown[] }): AttemptedProductFileReport[] {
    return result.files as AttemptedProductFileReport[]
  }

  /** The five amounts of every stored value of the bank, oldest date first. */
  async function storedAmounts(bank: string): Promise<string[][]> {
    const rows = await app.prisma.savingsSnapshot.findMany({
      where: { product: { bank } },
      orderBy: { date: 'asc' },
    })
    return rows.map((row) =>
      [row.openingBalance, row.moneyIn, row.moneyOut, row.interest, row.balance].map((amount) =>
        amount.toFixed(2),
      ),
    )
  }

  /** Two files of the same bank, name and date, with different amounts. */
  function sameProductAndDate(name: string): PendingProductFile[] {
    return [
      { id: 'first', name: 'cuenta-a.json', file: productFile({ name }) },
      { id: 'second', name: 'cuenta-b.json', file: productFile({ name, ...otherAmounts }) },
    ]
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const products = await app.prisma.investmentProduct.findMany({
        where: { bank: { in: usedBanks } },
      })
      const ids = products.map((product) => product.id)
      await app.prisma.savingsSnapshot.deleteMany({ where: { productId: { in: ids } } })
      await app.prisma.investmentProduct.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  it('rejects the second product file of a run that declares the same bank, name and date, naming the first', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client } = driveOf({ [bank]: { '2026': sameProductAndDate(name) } })

    const result = await run(client, [bank])

    const [first, second] = reports(result)
    expect(first.status).toBe('imported')
    expect(first.product).toMatchObject({ bank, name, created: true })
    expect(second.status).toBe('failed')
    expect(second.error?.code).toBe('DUPLICATE_PRODUCT_FILE')
    expect(second.error?.message).toContain(`el producto '${name}' con fecha 2026-08-31`)
    expect(second.error?.message).toContain("el archivo 'cuenta-a.json' de la carpeta 2026")
  })

  it('leaves the rejected product file pending in Drive and moves only the first', async () => {
    const bank = uniqueBank()
    const { client, update } = driveOf({
      [bank]: { '2026': sameProductAndDate(uniqueAccountName()) },
    })

    const result = await run(client, [bank])

    const [first, second] = reports(result)
    expect(first.movedToProcessed).toBe(true)
    expect(second.movedToProcessed).toBe(false)
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]?.[0]).toMatchObject({ fileId: 'first' })
  })

  it('keeps the value the first file stored exactly as it stored it', async () => {
    const bank = uniqueBank()
    const { client } = driveOf({ [bank]: { '2026': sameProductAndDate(uniqueAccountName()) } })

    await run(client, [bank])

    expect(await storedAmounts(bank)).toEqual([firstAmounts])
    expect(await app.prisma.investmentProduct.count({ where: { bank } })).toBe(1)
  })

  it('imports two files of the same product with different dates in one run', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client } = driveOf({
      [bank]: {
        '2026': [
          { id: 'july', name: 'cuenta-07.json', file: productFile({ name, date: '2026-07-31' }) },
          {
            id: 'august',
            name: 'cuenta-08.json',
            file: productFile({ name, date: '2026-08-31', ...otherAmounts }),
          },
        ],
      },
    })

    const result = await run(client, [bank])

    expect(reports(result).map((file) => file.status)).toEqual(['imported', 'imported'])
    expect(await storedAmounts(bank)).toEqual([firstAmounts, secondAmounts])
  })

  it('still replaces the value when a corrected file of the same product and date arrives in a later run', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const original = driveOf({
      [bank]: { '2026': [{ id: 'f1', name: 'cuenta.json', file: productFile({ name }) }] },
    })
    const corrected = driveOf({
      [bank]: {
        '2026': [{ id: 'f2', name: 'cuenta.json', file: productFile({ name, ...otherAmounts }) }],
      },
    })

    await run(original.client, [bank])
    const later = await run(corrected.client, [bank])

    const [file] = reports(later)
    expect(file.status).toBe('imported')
    expect(file.snapshot).toEqual({ date: '2026-08-31', created: false })
    expect(file.movedToProcessed).toBe(true)
    expect(await storedAmounts(bank)).toEqual([secondAmounts])
  })

  it('counts only the stored file in importedProductCount and the rejected one in failedCount', async () => {
    const bank = uniqueBank()
    const { client } = driveOf({ [bank]: { '2026': sameProductAndDate(uniqueAccountName()) } })

    const result = await run(client, [bank])

    expect(result).toMatchObject({ importedProductCount: 1, failedCount: 1 })
    const rejected = reports(result)[1]
    expect(rejected.product).toBeNull()
    expect(rejected.snapshot).toBeNull()
  })

  it('goes on with the files that come after the rejected one', async () => {
    const bank = uniqueBank()
    const otherName = uniqueAccountName()
    const { client, update } = driveOf({
      [bank]: {
        '2026': [
          ...sameProductAndDate(uniqueAccountName()),
          // Feature 70: another opening day, or a new name with the bank, type
          // and opening day of the stored one would be rejected for that.
          {
            id: 'third',
            name: 'cuenta-c.json',
            file: productFile({ name: otherName, openedAt: '2025-04-22' }),
          },
        ],
      },
    })

    const result = await run(client, [bank])

    const [, second, third] = reports(result)
    expect(second.error?.code).toBe('DUPLICATE_PRODUCT_FILE')
    expect(third.status).toBe('imported')
    expect(third.product).toMatchObject({ name: otherName, created: true })
    expect(third.movedToProcessed).toBe(true)
    expect(update.mock.calls.map(([call]) => (call as { fileId: string }).fileId)).toEqual([
      'first',
      'third',
    ])
  })

  it('does not hold a file that failed against the next one with the same product and date', async () => {
    const bank = uniqueBank()
    const name = uniqueAccountName()
    const { client } = driveOf({
      [bank]: {
        '2026': [
          // A mistyped digit: 4106.40 where 4006.40 was due.
          { id: 'first', name: 'cuenta-a.json', file: productFile({ name, balance: 4106.4 }) },
          { id: 'second', name: 'cuenta-b.json', file: productFile({ name, ...otherAmounts }) },
        ],
      },
    })

    const result = await run(client, [bank])

    const [first, second] = reports(result)
    expect(first.status).toBe('failed')
    expect(first.error?.message).toContain('los importes no cuadran')
    expect(second.status).toBe('imported')
    expect(second.snapshot).toEqual({ date: '2026-08-31', created: true })
    expect(await storedAmounts(bank)).toEqual([secondAmounts])
  })

  it('holds a stored file against the next one even when its move to procesados failed', async () => {
    const bank = uniqueBank()
    const update = vi.fn(async ({ fileId }: { fileId: string }) => {
      if (fileId === 'first') {
        throw new Error('drive refused the move')
      }
      return { data: {} }
    })
    const { client } = driveOf(
      { [bank]: { '2026': sameProductAndDate(uniqueAccountName()) } },
      { update },
    )

    const result = await run(client, [bank])

    const [first, second] = reports(result)
    expect(first.status).toBe('failed')
    expect(first.movedToProcessed).toBe(false)
    expect(second.status).toBe('failed')
    expect(second.error?.code).toBe('DUPLICATE_PRODUCT_FILE')
    expect(second.error?.message).toContain("'cuenta-a.json'")
    expect(await storedAmounts(bank)).toEqual([firstAmounts])
  })

  it('rejects the second file across two year folders of the same bank, and not across two banks', async () => {
    const bank = uniqueBank()
    const otherBank = uniqueBank()
    const name = uniqueAccountName()
    const { client } = driveOf({
      [bank]: {
        '2025': [{ id: 'old-year', name: 'cuenta-a.json', file: productFile({ name }) }],
        '2026': [
          {
            id: 'new-year',
            name: 'cuenta-b.json',
            file: productFile({ name, ...otherAmounts }),
          },
        ],
      },
      [otherBank]: {
        '2026': [
          {
            id: 'other-bank',
            name: 'cuenta-a.json',
            file: productFile({ name, ...otherAmounts }),
          },
        ],
      },
    })

    const result = await run(client, [bank, otherBank])

    const [oldYear, newYear, ofOtherBank] = reports(result)
    expect(oldYear).toMatchObject({ year: '2025', status: 'imported' })
    expect(newYear).toMatchObject({ year: '2026', status: 'failed' })
    expect(newYear.error?.code).toBe('DUPLICATE_PRODUCT_FILE')
    expect(newYear.error?.message).toContain("el archivo 'cuenta-a.json' de la carpeta 2025")
    expect(ofOtherBank).toMatchObject({ bank: otherBank, status: 'imported' })
    expect(ofOtherBank.product).toMatchObject({ bank: otherBank, name, created: true })
    expect(await storedAmounts(bank)).toEqual([firstAmounts])
    expect(await storedAmounts(otherBank)).toEqual([secondAmounts])
    expect(
      await app.prisma.investmentProduct.count({ where: { bank: { in: [bank, otherBank] } } }),
    ).toBe(2)
  })
})

// ── Feature 70: a new product name with the opening day of a stored product ──
//
// 🔒 Nothing here is real (ADR-017): unique `zz-product-…` banks, generated
// names, invented dates and amounts that add up by hand.

describe('importPending: a product file with a new name and the opening day of an existing product (feature 70)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let counter = 0

  /** The day every product of these tests was opened unless a test says otherwise. */
  const openedAt = '2024-11-18'
  const firstImport = new Date('2026-09-02T08:15:00.000Z')
  const secondImport = new Date('2026-10-03T09:40:00.000Z')

  interface PendingProductFile {
    id: string
    name: string
    file: ProductFile
  }

  function uniqueBank(): string {
    counter += 1
    const slug = `zz-product-${Date.now()}-open-${counter}`
    usedBanks.push(slug)
    return slug
  }

  function uniqueAccountName(): string {
    counter += 1
    return `Cuenta Sintetica Apertura ${Date.now()}-${counter}`
  }

  /** One year folder per bank, with its pending files in order. */
  function driveOf(banks: Record<string, PendingProductFile[]>) {
    const tree: DriveTree = { folders: { root: [] }, files: {} }
    const contents = new Map<string, ProductFile>()
    for (const [bank, files] of Object.entries(banks)) {
      const yearId = `y-${bank}-2026`
      tree.folders.root.push({ id: `b-${bank}`, name: bank })
      tree.folders[`b-${bank}`] = [{ id: yearId, name: '2026' }]
      tree.folders[yearId] = [{ id: `proc-${yearId}`, name: 'procesados' }]
      tree.files[yearId] = files.map(({ id, name }) => ({
        id,
        name,
        mimeType: 'application/json',
      }))
      for (const { id, file } of files) {
        contents.set(id, file)
      }
    }
    return buildDrive(tree, {
      get: vi.fn(async ({ fileId }: { fileId: string }) => ({
        data: productBytes(contents.get(fileId) ?? {}),
      })),
    })
  }

  function run(client: AppDriveClient, banks: string[], at = secondImport) {
    return importPending({
      client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers: [],
      productParsers: banks.map((bank) => fakeProductAdapter(bank)),
      now: () => at,
    })
  }

  function reports(result: { files: unknown[] }): AttemptedProductFileReport[] {
    return result.files as AttemptedProductFileReport[]
  }

  function movedIds(update: ReturnType<typeof vi.fn>): string[] {
    return update.mock.calls.map(([call]) => (call as { fileId: string }).fileId)
  }

  /** Stores product `name` of `bank` through a first import, as the human did. */
  async function storeFirst(bank: string, name: string, overrides: ProductFile = {}) {
    const { client } = driveOf({
      [bank]: [
        {
          id: 'stored',
          name: 'cuenta-guardada.json',
          file: productFile({ name, openedAt, date: '2026-08-31', ...overrides }),
        },
      ],
    })
    const [stored] = reports(await run(client, [bank], firstImport))
    expect(stored.status).toBe('imported')
  }

  /** The file of a later month that declares `name` with the shared opening day. */
  function laterFile(name: string, overrides: ProductFile = {}): ProductFile {
    return productFile({
      name,
      openedAt,
      date: '2026-09-30',
      openingBalance: 4006.4,
      moneyIn: 250,
      moneyOut: 80.35,
      interest: 6.95,
      balance: 4183,
      ...overrides,
    })
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const products = await app.prisma.investmentProduct.findMany({
        where: { bank: { in: usedBanks } },
      })
      const ids = products.map((product) => product.id)
      await app.prisma.savingsSnapshot.deleteMany({ where: { productId: { in: ids } } })
      await app.prisma.investmentProduct.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  it('rejects a product file whose new name matches the bank, type and opening day of an existing product, naming it', async () => {
    const bank = uniqueBank()
    const storedName = uniqueAccountName()
    const renamed = uniqueAccountName()
    await storeFirst(bank, storedName)
    const { client } = driveOf({
      [bank]: [{ id: 'renamed', name: 'cuenta-renombrada.json', file: laterFile(renamed) }],
    })

    const [file] = reports(await run(client, [bank]))

    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('SAME_OPENING_PRODUCT')
    expect(file.error?.message).toContain(`ya existe en ${bank} el producto '${storedName}'`)
    expect(file.error?.message).toContain('del mismo tipo (savings_account)')
    expect(file.error?.message).toContain(`abierto el mismo día (${openedAt})`)
    expect(file.error?.message).toContain(`este archivo declara '${renamed}'`)
    expect(file.error?.message).toContain(
      `corrige el "name" del archivo para que diga '${storedName}'`,
    )
    expect(file.error?.message).toContain('NO se ha movido a procesados/')
    expect(file.product).toBeNull()
    expect(file.snapshot).toBeNull()
  })

  it('stores nothing from a file rejected for its opening day and leaves it pending in Drive', async () => {
    const bank = uniqueBank()
    const storedName = uniqueAccountName()
    await storeFirst(bank, storedName)
    const storedWith = {
      where: { bank_name: { bank, name: storedName } },
      include: { savingsSnapshots: { orderBy: { date: 'asc' as const } } },
    }
    const before = await app.prisma.investmentProduct.findUniqueOrThrow(storedWith)
    const { client, update } = driveOf({
      [bank]: [
        { id: 'renamed', name: 'cuenta-renombrada.json', file: laterFile(uniqueAccountName()) },
      ],
    })

    const [file] = reports(await run(client, [bank]))

    expect(file.error?.code).toBe('SAME_OPENING_PRODUCT')
    expect(file.movedToProcessed).toBe(false)
    expect(movedIds(update)).not.toContain('renamed')
    expect(await app.prisma.investmentProduct.count({ where: { bank } })).toBe(1)
    const after = await app.prisma.investmentProduct.findUniqueOrThrow(storedWith)
    expect(after).toEqual(before)
    expect(after.savingsSnapshots).toHaveLength(1)
    expect(after.lastImportedAt).toEqual(firstImport)
  })

  it('goes on with the files after one rejected for its opening day', async () => {
    const bank = uniqueBank()
    await storeFirst(bank, uniqueAccountName())
    const otherName = uniqueAccountName()
    const { client, update } = driveOf({
      [bank]: [
        { id: 'renamed', name: 'cuenta-renombrada.json', file: laterFile(uniqueAccountName()) },
        {
          id: 'other',
          name: 'cuenta-otra.json',
          file: laterFile(otherName, { openedAt: '2025-06-09' }),
        },
      ],
    })

    const [rejected, other] = reports(await run(client, [bank]))

    expect(rejected.error?.code).toBe('SAME_OPENING_PRODUCT')
    expect(other.status).toBe('imported')
    expect(other.product).toMatchObject({ bank, name: otherName, created: true })
    expect(other.movedToProcessed).toBe(true)
    expect(movedIds(update)).toEqual(['other'])
  })

  it('imports a file whose name already exists as always, even with another product opened that same day', async () => {
    const bank = uniqueBank()
    const storedName = uniqueAccountName()
    await storeFirst(bank, storedName)
    // Product B, same bank, type and opening day, stored by calling the writer
    // directly: the writer does not check, only the import does.
    const sibling = fakeProductAdapter(bank).parse(
      'hermana.json',
      productBytes(productFile({ name: uniqueAccountName(), openedAt, date: '2026-08-31' })),
    )
    await persistSavingsSnapshot(app.prisma, { ...sibling, bank } as SavingsSnapshotInput)
    expect(await app.prisma.investmentProduct.count({ where: { bank } })).toBe(2)
    const { client } = driveOf({
      [bank]: [{ id: 'same', name: 'cuenta-septiembre.json', file: laterFile(storedName) }],
    })

    const [file] = reports(await run(client, [bank]))

    expect(file.status).toBe('imported')
    expect(file.product).toMatchObject({ bank, name: storedName, created: false })
    expect(file.snapshot).toEqual({ date: '2026-09-30', created: true })
    expect(file.movedToProcessed).toBe(true)
  })

  it('creates a new product with another opening day as it did before', async () => {
    const bank = uniqueBank()
    await storeFirst(bank, uniqueAccountName())
    const newName = uniqueAccountName()
    const { client } = driveOf({
      [bank]: [
        {
          id: 'new',
          name: 'cuenta-nueva.json',
          file: laterFile(newName, { openedAt: '2026-09-01' }),
        },
      ],
    })

    const [file] = reports(await run(client, [bank]))

    expect(file.status).toBe('imported')
    expect(file.product).toMatchObject({ bank, name: newName, created: true })
    expect(await app.prisma.investmentProduct.count({ where: { bank } })).toBe(2)
  })

  it('creates the product when only the bank differs', async () => {
    const bank = uniqueBank()
    const otherBank = uniqueBank()
    await storeFirst(bank, uniqueAccountName())
    const newName = uniqueAccountName()
    const { client } = driveOf({
      [otherBank]: [{ id: 'elsewhere', name: 'cuenta-otro-banco.json', file: laterFile(newName) }],
    })

    const [file] = reports(await run(client, [otherBank]))

    expect(file.status).toBe('imported')
    expect(file.product).toMatchObject({ bank: otherBank, name: newName, created: true })
  })

  it('rejects against a closed product opened the same day', async () => {
    const bank = uniqueBank()
    const storedName = uniqueAccountName()
    await storeFirst(bank, storedName, { closedAt: '2026-08-31' })
    const stored = await app.prisma.investmentProduct.findUniqueOrThrow({
      where: { bank_name: { bank, name: storedName } },
    })
    expect(stored.closedAt).not.toBeNull()
    const { client } = driveOf({
      [bank]: [
        { id: 'renamed', name: 'cuenta-renombrada.json', file: laterFile(uniqueAccountName()) },
      ],
    })

    const [file] = reports(await run(client, [bank]))

    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('SAME_OPENING_PRODUCT')
    expect(file.error?.message).toContain(`'${storedName}'`)
    expect(await app.prisma.investmentProduct.count({ where: { bank } })).toBe(1)
  })
})

// ── Feature 31: the importer anchors the account and fills missing balances ──
//
// 🔒 ADR-017: not one real amount here. Every figure is invented, every bank is
// a `zz-anchor-…` slug of its own and every IBAN comes from `syntheticIban()`.

describe('deriveAnchorFromStatement (pure: no database, no clock)', () => {
  it('takes the preamble balance with the date of the MOST RECENT movement (R1)', () => {
    const anchor = deriveAnchorFromStatement(
      statement('zz-anchor-pure', {
        accountBalance: 1234.5,
        movements: [
          movement({ bookingDate: '2026-07-24', daySequence: 1, balance: 900 }),
          movement({ bookingDate: '2026-07-26', daySequence: 2, balance: 800 }),
          movement({ bookingDate: '2026-07-26', daySequence: 1, balance: 850 }),
        ],
      }),
    )

    // The preamble is the balance of the ACCOUNT: it outranks the 800 of a line.
    // Its date is the one of the last movement of the file, because that is what
    // the human means when writing the `saldo;` line (confirmed 2026-08-25).
    expect(anchor).toEqual({
      amount: '1234.50',
      bookingDate: new Date('2026-07-26T00:00:00.000Z'),
      daySequence: 2,
    })
  })

  it('falls back to the balance of the most recent LINE, with its own date (R2)', () => {
    const anchor = deriveAnchorFromStatement(
      statement('zz-anchor-pure', {
        accountBalance: null,
        movements: [
          movement({ bookingDate: '2026-07-26', daySequence: 1, balance: 640.25 }),
          movement({ bookingDate: '2026-07-24', daySequence: 3, balance: 700.75 }),
        ],
      }),
    )

    expect(anchor).toEqual({
      amount: '640.25',
      bookingDate: new Date('2026-07-26T00:00:00.000Z'),
      daySequence: 1,
    })
  })

  it('keeps the newest line that DOES carry a balance when the newest one has none (R2)', () => {
    const anchor = deriveAnchorFromStatement(
      statement('zz-anchor-pure', {
        accountBalance: null,
        movements: [
          movement({ bookingDate: '2026-07-24', daySequence: 1, balance: 310.4 }),
          movement({ bookingDate: '2026-07-25', daySequence: 1, balance: null }),
        ],
      }),
    )

    // Without a preamble there is nothing to attach to the newest line: the
    // anchor is the newest line that DOES carry a balance, with its own date.
    expect(anchor).toEqual({
      amount: '310.40',
      bookingDate: new Date('2026-07-24T00:00:00.000Z'),
      daySequence: 1,
    })
  })

  it('treats a preamble balance of zero as a REAL anchor (R4)', () => {
    const anchor = deriveAnchorFromStatement(
      statement('zz-anchor-pure', {
        accountBalance: 0,
        movements: [movement({ bookingDate: '2026-07-24', daySequence: 1, balance: null })],
      }),
    )

    // `if (statement.accountBalance)` would return null here: that is the bug
    // this test exists to keep out.
    expect(anchor).toEqual({
      amount: '0.00',
      bookingDate: new Date('2026-07-24T00:00:00.000Z'),
      daySequence: 1,
    })
  })

  it('offers no anchor when neither the preamble nor a line brings a balance (R5)', () => {
    expect(
      deriveAnchorFromStatement(
        statement('zz-anchor-pure', { accountBalance: null, movements: [movement()] }),
      ),
    ).toBeNull()
  })

  it('offers no anchor for a file with no movement to date it', () => {
    expect(
      deriveAnchorFromStatement(
        statement('zz-anchor-pure', { accountBalance: 500, movements: [] }),
      ),
    ).toBeNull()
  })
})

describe('the importer anchors the account and fills the balances it left empty', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let bankCounter = 0

  function uniqueBank(): string {
    bankCounter += 1
    const slug = `zz-anchor-${Date.now()}-${bankCounter}`
    usedBanks.push(slug)
    return slug
  }

  function run(
    client: AppDriveClient,
    parsers: BankParserAdapter[],
  ): ReturnType<typeof importPending> {
    return importPending({
      client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers,
    })
  }

  function attempted(report: { files: unknown[] }, index = 0): AttemptedFileReport {
    const file = report.files[index] as AttemptedFileReport
    expect(file.status).not.toBe('skipped')
    return file
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      // Feature 48: the warnings an import now stores are deleted FIRST, both
      // because a descuadre holds a foreign key to the account and because a
      // leftover row would turn up in the listing of another test.
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  it('anchors an account that had no anchor, with the date of the last movement (R1)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          accountBalance: 2500.75,
          movements: [
            movement({ bookingDate: '2026-07-20', daySequence: 1, amount: -10 }),
            movement({ bookingDate: '2026-07-22', daySequence: 2, amount: -20 }),
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.anchored).toBe(true)
    expect(file.account?.balanceAnchor).toBe('2500.75')

    const stored = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(stored.balanceAnchor?.toFixed(2)).toBe('2500.75')
    expect(stored.balanceAnchorDate).toEqual(new Date('2026-07-22T00:00:00.000Z'))
    expect(stored.balanceAnchorDaySequence).toBe(2)
  })

  it('does NOT rewrite the anchor of an account a previous file already anchored (R3)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const parse = (accountBalance: number, bookingDate: string) => () =>
      statement(bank, {
        accountIban: iban,
        accountBalance,
        movements: [
          movement({ bookingDate, daySequence: 1, amount: -10, description: bookingDate }),
        ],
      })

    const first = buildDrive(treeWith(bank, [{ id: 'f1', name: 'primero.csv' }]))
    const firstRun = await run(first.client, [fakeAdapter(bank, parse(400.1, '2026-07-31'))])

    const second = buildDrive(treeWith(bank, [{ id: 'f2', name: 'segundo.csv' }]))
    const secondRun = await run(second.client, [fakeAdapter(bank, parse(999.99, '2026-08-31'))])

    expect(attempted(firstRun).anchored).toBe(true)
    // The second file imports normally and reports the anchor that stayed: what
    // it must NOT do is move it. The condition lives in the WHERE, so two runs
    // at once could not race each other into a different answer either.
    expect(attempted(secondRun).status).toBe('imported')
    expect(attempted(secondRun).anchored).toBe(false)
    expect(attempted(secondRun).account?.balanceAnchor).toBe('400.10')

    const stored = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(stored.balanceAnchor?.toFixed(2)).toBe('400.10')
    expect(stored.balanceAnchorDate).toEqual(new Date('2026-07-31T00:00:00.000Z'))
    expect(await app.prisma.movement.count({ where: { accountId: stored.id } })).toBe(2)
  })

  it('stores an anchor of zero as a real anchor (R4)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          accountBalance: 0,
          movements: [movement({ bookingDate: '2026-07-24', daySequence: 1 })],
        }),
      ),
    ]

    const result = await run(client, parsers)

    expect(attempted(result).anchored).toBe(true)
    expect(attempted(result).account?.balanceAnchor).toBe('0.00')
    const stored = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(stored.balanceAnchor?.toFixed(2)).toBe('0.00')
    expect(stored.balanceAnchorDate).not.toBeNull()
  })

  it('imports a file with no balance at all and leaves the account unanchored (R5)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, { accountIban: iban, accountBalance: null, movements: [movement()] }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.imported).toBe(1)
    expect(file.anchored).toBe(false)
    expect(file.account?.balanceAnchor).toBeNull()

    const stored = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(stored.balanceAnchor).toBeNull()
    expect(stored.balanceAnchorDate).toBeNull()
    expect(stored.balanceAnchorDaySequence).toBeNull()
  })

  it('anchors nothing when the file fails (R1, R3)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const account = await app.prisma.account.create({
      data: { iban, bank, alias: `${bank} account`, type: 'checking' },
    })
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () => {
        throw new NotUtf8Error('el archivo no se puede leer')
      }),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.anchored).toBe(false)
    expect(update).not.toHaveBeenCalled()

    const stored = await app.prisma.account.findUniqueOrThrow({ where: { id: account.id } })
    expect(stored.balanceAnchor).toBeNull()
    expect(stored.balanceAnchorDate).toBeNull()
  })

  it('fills the balance of a row already stored empty, without touching the rest (R12, R13)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const rows = (balances: Array<number | null>) => () =>
      statement(bank, {
        accountIban: iban,
        accountBalance: null,
        movements: [
          movement({ description: 'EMPTY ONE', amount: -10, daySequence: 1, balance: balances[0] }),
          movement({ description: 'FULL ONE', amount: -20, daySequence: 2, balance: balances[1] }),
        ],
      })

    // First pass: the parser of the day dropped the balance of the first row.
    const first = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const firstRun = await run(first.client, [fakeAdapter(bank, rows([null, 300.3]))])

    // Second pass: the same file, now read by a parser that reports both.
    const second = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const secondRun = await run(second.client, [fakeAdapter(bank, rows([120.15, 999.99]))])

    expect(attempted(firstRun)).toMatchObject({ imported: 2, duplicates: 0, balancesFilled: 0 })
    // Not a single new row: the two are duplicates, and only the EMPTY one was
    // written to. The stored 300.30 wins over the 999.99 of the file (R13):
    // reconciling the two is feature 32, not this one.
    expect(attempted(secondRun)).toMatchObject({ imported: 0, duplicates: 2, balancesFilled: 1 })

    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const stored = await app.prisma.movement.findMany({
      where: { accountId: account.id },
      orderBy: { daySequence: 'asc' },
    })
    expect(stored).toHaveLength(2)
    expect(stored.map((row) => row.balanceAfter?.toFixed(2) ?? null)).toEqual(['120.15', '300.30'])
  })

  it('totals the accounts anchored and the balances filled over the whole run (feature 45)', async () => {
    const bank = uniqueBank()
    const ibans = [syntheticIban(), syntheticIban()]
    const rows = (balance: number | null) => (content: Buffer) => {
      const index = content.toString('utf8').includes('second') ? 1 : 0
      return statement(bank, {
        accountIban: ibans[index],
        accountBalance: 500 + index,
        movements: [
          movement({ description: `ROW ${index}`, amount: -10, daySequence: 1, balance }),
        ],
      })
    }
    const tree = () =>
      buildDrive(
        treeWith(bank, [
          { id: 'first', name: 'primera.csv' },
          { id: 'second', name: 'segunda.csv' },
        ]),
      )

    // First pass: both files anchor their account and no row was there to fill.
    const firstRun = await run(tree().client, [fakeAdapter(bank, rows(null))])
    // Second pass: both accounts are already anchored (R3), and each file fills
    // the one balance its first pass stored empty.
    const secondRun = await run(tree().client, [fakeAdapter(bank, rows(87.31))])

    expect(attempted(firstRun, 0).anchored).toBe(true)
    expect(attempted(firstRun, 1).anchored).toBe(true)
    expect(firstRun).toMatchObject({
      importedCount: 2,
      anchoredCount: 2,
      balanceFilledCount: 0,
      importedProductCount: 0,
    })
    expect(attempted(secondRun, 0)).toMatchObject({ anchored: false, balancesFilled: 1 })
    expect(attempted(secondRun, 1)).toMatchObject({ anchored: false, balancesFilled: 1 })
    expect(secondRun).toMatchObject({
      importedCount: 0,
      duplicateCount: 2,
      anchoredCount: 0,
      balanceFilledCount: 2,
    })
  })

  it('does not count a failed file as anchored (feature 45)', async () => {
    const bank = uniqueBank()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () => {
        throw new NotUtf8Error('el archivo no se puede leer')
      }),
    ]

    const result = await run(client, parsers)

    expect(attempted(result).status).toBe('failed')
    expect(result).toMatchObject({ failedCount: 1, anchoredCount: 0, balanceFilledCount: 0 })
  })

  it('fills nothing when the file brought no duplicate at all (R12)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement({ description: 'BRAND NEW', balance: 55.55 })],
        }),
      ),
    ]

    const result = await run(client, parsers)

    expect(attempted(result)).toMatchObject({ imported: 1, duplicates: 0, balancesFilled: 0 })
  })
})

// ── Feature 32 `balance-reconciliation`: the descuadres of a file ───────────
//
// 🔒 Every amount here is invented (ADR-017). The chains are built so the sums
// are readable: 100 → 60 with a −20 in between does not add up, and −40 against
// −20 is the descuadre it must report.

/** One call to `prisma.account`, recorded to say WHEN it happened and with what. */
interface AccountCall {
  method: string
  /** `true` when the call asked for the three anchor columns: the anchor read. */
  readsAnchor: boolean
  /** What that call gave back, so the test can say WHICH anchor travelled. */
  balanceAnchor: string | null
}

/** The options each `$transaction` of a wrapped client was opened with, in order. */
type RecordedTransactionOptions = unknown[]

/**
 * The real client, except that every `$transaction(fn, options)` hands `fn` the
 * transaction client passed through `wrap` (feature 66). Since then a statement
 * writes through the `tx` Prisma gives its callback, not through the client the
 * test passed in, so a `Proxy` of the client alone no longer sees those writes:
 * this is where a test reaches them. The options of every call are recorded in
 * `options`, so a test can read the timeout a statement was opened with (R12).
 */
function insideStatementTransaction(
  prisma: AppPrismaClient,
  wrap: (tx: TransactionClient) => TransactionClient,
  options: RecordedTransactionOptions = [],
): AppPrismaClient {
  const transaction = async (
    fn: (tx: TransactionClient) => Promise<unknown>,
    transactionOptions?: unknown,
  ) => {
    options.push(transactionOptions)
    return prisma.$transaction((tx) => fn(wrap(tx)), transactionOptions as never)
  }

  return new Proxy(prisma, {
    get(target, property) {
      if (property === '$transaction') return transaction
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  }) as AppPrismaClient
}

/**
 * A transaction client whose ONLY difference is that `<model>.<method>` throws
 * `message`. Everything else is the real `tx`, so what a test observes is the
 * reaction to that one failure, inside the transaction of the statement.
 */
function txWhere<T extends TransactionClient | AppPrismaClient>(
  tx: T,
  model: string,
  method: string,
  message: string,
): T {
  const delegate = Reflect.get(tx, model) as Record<string, unknown>
  const broken = new Proxy(delegate, {
    get(target, property) {
      if (property === method) {
        return () => {
          throw new Error(message)
        }
      }
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? (value as () => unknown).bind(target) : value
    },
  })

  return new Proxy(tx, {
    get(target, property) {
      if (property === model) return broken
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  }) as T
}

/**
 * The real client with every `account` call recorded, in order. It is the only
 * way to pin the ONE thing the preamble check depends on and no black-box
 * assertion can see: that the anchor it receives is the one from BEFORE this
 * file anchored the account. Read it afterwards and the check compares the file
 * against itself, finds nothing for ever, and stays green while checking nothing.
 *
 * Since feature 66 those calls go through the transaction of the statement, so
 * the recording is applied to its `tx` (`insideStatementTransaction`).
 */
function recordingPrisma(prisma: AppPrismaClient, calls: AccountCall[]): AppPrismaClient {
  return insideStatementTransaction(prisma, (tx) => recordingAccountCalls(tx, calls))
}

function recordingAccountCalls(tx: TransactionClient, calls: AccountCall[]): TransactionClient {
  const delegate = tx.account as unknown as Record<string, unknown>
  const spied = new Proxy(delegate, {
    get(target, property) {
      const original = Reflect.get(target, property)
      if (typeof original !== 'function') return original
      const call = original as (...args: unknown[]) => Promise<unknown>
      return async (...args: unknown[]) => {
        const result = await call.apply(target, args)
        const argument = (args[0] ?? {}) as { select?: Record<string, unknown> }
        const row = (result ?? null) as {
          balanceAnchor?: { toFixed(digits: number): string } | null
        } | null
        calls.push({
          method: String(property),
          readsAnchor: argument.select?.balanceAnchorDate !== undefined,
          balanceAnchor: row?.balanceAnchor?.toFixed(2) ?? null,
        })
        return result
      }
    },
  })

  return new Proxy(tx, {
    get(target, property) {
      if (property === 'account') return spied
      const value = Reflect.get(target, property)
      return typeof value === 'function' ? value.bind(target) : value
    },
  }) as TransactionClient
}

describe('the importer reports the descuadres of a file and lets nothing else change', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let bankCounter = 0

  function uniqueBank(): string {
    bankCounter += 1
    const slug = `zz-mismatch-${Date.now()}-${bankCounter}`
    usedBanks.push(slug)
    return slug
  }

  function run(
    client: AppDriveClient,
    parsers: BankParserAdapter[],
  ): ReturnType<typeof importPending> {
    return importPending({
      client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers,
    })
  }

  function attempted(report: { files: unknown[] }, index = 0): AttemptedFileReport {
    const file = report.files[index] as AttemptedFileReport
    expect(file.status).not.toBe('skipped')
    return file
  }

  /** Two lines whose balances jump 40 while the amount in between says 20. */
  function chainThatDoesNotAddUp(): ParsedMovement[] {
    return [
      movement({ bookingDate: '2026-07-20', daySequence: 1, amount: -10, balance: 100 }),
      movement({ bookingDate: '2026-07-21', daySequence: 1, amount: -20, balance: 60 }),
    ]
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      // Feature 48: the warnings an import now stores are deleted FIRST, both
      // because a descuadre holds a foreign key to the account and because a
      // leftover row would turn up in the listing of another test.
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  // ── T11: a descuadre stops nothing (R6, R7) ──────────────────────────────

  it('reports a per-line descuadre, imports the file anyway and goes on with the next (R6, R7)', async () => {
    const bank = uniqueBank()
    const broken = syntheticIban()
    const clean = syntheticIban()
    const { client, update } = buildDrive(
      treeWith(bank, [
        { id: 'f1', name: 'descuadra.csv' },
        { id: 'f2', name: 'cuadra.csv' },
      ]),
    )
    const parsers = [
      fakeAdapter(bank, (content) =>
        content.toString().includes('f1')
          ? statement(bank, { accountIban: broken, movements: chainThatDoesNotAddUp() })
          : statement(bank, {
              accountIban: clean,
              movements: [
                movement({ bookingDate: '2026-07-20', daySequence: 1, amount: -10, balance: 100 }),
                movement({ bookingDate: '2026-07-21', daySequence: 1, amount: -20, balance: 80 }),
              ],
            }),
      ),
    ]

    const result = await run(client, parsers)

    const first = attempted(result, 0)
    const second = attempted(result, 1)
    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban: broken } })

    // The file with the descuadre is imported, moved and complete...
    expect(first.status).toBe('imported')
    expect(first.imported).toBe(2)
    expect(first.movedToProcessed).toBe(true)
    expect(await app.prisma.movement.count({ where: { accountId: account.id } })).toBe(2)
    // ...and it reports the five data of the descuadre.
    expect(first.balanceMismatches).toEqual([
      {
        accountId: account.id,
        accountAlias: account.alias,
        accountBank: account.bank,
        accountIban: account.iban,
        date: '2026-07-21',
        computed: '-40.00',
        fromFile: '-20.00',
        difference: '-20.00',
        check: 'per-line',
      },
    ])
    // The next file of the run enters exactly as it would have on its own.
    expect(second.status).toBe('imported')
    expect(second.imported).toBe(2)
    expect(second.balanceMismatches).toEqual([])
    expect(result.balanceMismatchCount).toBe(1)
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('leaves the stored anchor untouched when the file that arrives descuadra (R8)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const anchored = await app.prisma.account.create({
      data: {
        iban,
        bank,
        alias: `${bank} account`,
        type: 'checking',
        balanceAnchor: '750.00',
        balanceAnchorDate: new Date('2026-07-01T00:00:00.000Z'),
        balanceAnchorDaySequence: 1,
      },
    })
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'descuadra.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, { accountIban: iban, movements: chainThatDoesNotAddUp() }),
      ),
    ]

    const result = await run(client, parsers)

    expect(attempted(result).balanceMismatches).toHaveLength(1)
    const stored = await app.prisma.account.findUniqueOrThrow({ where: { id: anchored.id } })
    expect(stored.balanceAnchor?.toFixed(2)).toBe('750.00')
    expect(stored.balanceAnchorDate).toEqual(new Date('2026-07-01T00:00:00.000Z'))
    expect(stored.balanceAnchorDaySequence).toBe(1)
  })

  // ── The preamble check, through the real import (R3, R6) ─────────────────

  it('reports the preamble descuadre of a file reaching an ALREADY anchored account (R3, R6)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const account = await app.prisma.account.create({
      data: {
        iban,
        bank,
        alias: `${bank} account`,
        type: 'checking',
        balanceAnchor: '500.00',
        balanceAnchorDate: new Date('2026-07-01T00:00:00.000Z'),
        balanceAnchorDaySequence: 1,
      },
    })
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'preambulo.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          // 500.00 − 30.00 = 470.00, and the file says 450.00: 20.00 of descuadre.
          accountBalance: 450,
          movements: [movement({ bookingDate: '2026-07-05', daySequence: 1, amount: -30 })],
        }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.balanceMismatches).toEqual([
      {
        accountId: account.id,
        accountAlias: account.alias,
        accountBank: account.bank,
        accountIban: account.iban,
        date: '2026-07-05',
        computed: '470.00',
        fromFile: '450.00',
        difference: '20.00',
        check: 'statement-balance',
      },
    ])
    expect(result.balanceMismatchCount).toBe(1)
  })

  // ── The order of the two steps, which nothing else can see ───────────────

  it('hands the preamble check the anchor from BEFORE this file anchored the account (R4)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const calls: AccountCall[] = []
    const adapter = fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: iban,
        accountBalance: 300,
        movements: [movement({ bookingDate: '2026-07-10', daySequence: 1, amount: -25 })],
      }),
    )

    const stored = await importStatement({
      prisma: recordingPrisma(app.prisma, calls),
      content: Buffer.from('raw'),
      adapter,
      bankSlug: bank,
      file: { bank, year: '2026', name: 'preambulo.csv' },
    })

    expect(stored.status).toBe('imported')
    // R4: there was no anchor before this file, so there is nothing to compare
    // and NOTHING is reported -- a first file is not a descuadre.
    expect(stored.balanceMismatches).toEqual([])

    // And here is why that emptiness is honest. The account IS anchored now, so
    // an anchor read AFTER the anchoring would have come back with this file's
    // own 300.00 and the check would compare the file against itself, for ever
    // and in silence. The read that travels has to be the one that came back null.
    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(account.balanceAnchor?.toFixed(2)).toBe('300.00')

    const anchorRead = calls.findIndex((call) => call.readsAnchor)
    const anchoring = calls.findIndex((call) => call.method === 'updateMany')
    expect(anchorRead).toBeGreaterThanOrEqual(0)
    expect(anchoring).toBeGreaterThanOrEqual(0)
    expect(anchorRead).toBeLessThan(anchoring)
    expect(calls[anchorRead]?.balanceAnchor).toBeNull()
  })

  // ── T12: nothing to compare is not a descuadre (R9) ──────────────────────

  it('imports a file with no preamble balance and no per-line balance, reporting no descuadre (R9)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'sin-saldos.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          accountBalance: null,
          movements: [
            movement({ bookingDate: '2026-07-20', daySequence: 1, amount: -10, balance: null }),
            movement({ bookingDate: '2026-07-21', daySequence: 1, amount: -20, balance: null }),
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.imported).toBe(2)
    expect(file.balanceMismatches).toEqual([])
    expect(result.balanceMismatchCount).toBe(0)
  })

  // ── T14: the descuadre does not move the balance anyone reads (R8) ───────

  it('does NOT move the balance GET /api/accounts and GET /api/accounts/:id return (R8)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'descuadra.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, { accountIban: iban, movements: chainThatDoesNotAddUp() }),
      ),
    ]

    const result = await run(client, parsers)
    expect(attempted(result).balanceMismatches).toHaveLength(1)

    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const list = await app.inject({ method: 'GET', url: '/api/accounts' })
    const one = await app.inject({ method: 'GET', url: `/api/accounts/${account.id}` })

    // Where the file rules, the file goes on ruling: the balance is the one of
    // the most recent line of the file, descuadre or no descuadre.
    const listed = list
      .json<Array<{ id: number; balance: string }>>()
      .find((candidate) => candidate.id === account.id)
    expect(listed?.balance).toBe('60.00')
    expect(one.json<{ balance: string }>().balance).toBe('60.00')
    // And the account reports the very same anchor feature 31 left in it.
    expect(one.json<{ balanceAnchor: string | null }>().balanceAnchor).toBe('60.00')
  })
})

// ── Feature 43: the categorization run inside an import (R12) ───────────────

describe('importPending: the categorization run of the report (feature 43, R12)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  const createdCategoryIds: number[] = []
  const createdRuleIds: number[] = []
  let counter = 0

  function uniqueBank(): string {
    counter += 1
    const slug = `zz-import-catrules-${Date.now()}-${counter}`
    usedBanks.push(slug)
    return slug
  }

  function run(
    parsers: BankParserAdapter[],
    bank: string,
    prisma: AppPrismaClient = app.prisma,
  ): ReturnType<typeof importPending> {
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    return importPending({ client, prisma, rootFolderId: 'root', parsers })
  }

  async function createRule(matchText: string) {
    counter += 1
    const category = await app.prisma.category.create({
      data: { name: `Import rules ${Date.now()}-${counter}`, kind: 'expense' },
    })
    createdCategoryIds.push(category.id)
    const rule = await app.prisma.categoryRule.create({
      data: { categoryId: category.id, matchText },
    })
    createdRuleIds.push(rule.id)
    return { category, rule }
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    await app.prisma.categoryRule.deleteMany({ where: { id: { in: createdRuleIds } } })
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      // Feature 48: the warnings an import now stores are deleted FIRST, both
      // because a descuadre holds a foreign key to the account and because a
      // leftover row would turn up in the listing of another test.
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
    await app.prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } })
    createdRuleIds.length = 0
    createdCategoryIds.length = 0
  })

  afterAll(async () => {
    await app.close()
  })

  it('categorizes the movements this run just imported, after the detection (R12)', async () => {
    const bank = uniqueBank()
    const { category } = await createRule('sintetico importado')
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: syntheticIban(),
          movements: [movement({ description: 'PAGO SINTETICO IMPORTADO 7' })],
        }),
      ),
    ]

    const result = await run(parsers, bank)

    expect(result.importedCount).toBe(1)
    expect(result.categorization.categorized).toBeGreaterThanOrEqual(1)
    expect(result.categorization.error).toBeUndefined()
    const account = await app.prisma.account.findFirstOrThrow({
      where: { bank: { equals: bank, mode: 'insensitive' } },
    })
    const stored = await app.prisma.movement.findFirstOrThrow({
      where: { accountId: account.id },
    })
    expect(stored.categoryId).toBe(category.id)
    // The run writes NOTHING else: the movement stays pending, no transfer link.
    expect(stored.status).toBe('pending_review')
    expect(stored.transferId).toBeNull()
  })

  it('carries the categorized movements list inside categorization', async () => {
    // Feature 56: the report carries the very object `applyCategoryRules` returns.
    const bank = uniqueBank()
    const { category, rule } = await createRule('sintetico listado importado')
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: syntheticIban(),
          movements: [
            movement({ description: 'PAGO SINTETICO LISTADO IMPORTADO 9', amount: -23.46 }),
            movement({ description: 'OTRO APUNTE SIN REGLA', amount: -5.12, daySequence: 2 }),
          ],
        }),
      ),
    ]

    const result = await run(parsers, bank)

    expect(result.importedCount).toBe(2)
    const account = await app.prisma.account.findFirstOrThrow({
      where: { bank: { equals: bank, mode: 'insensitive' } },
    })
    const stored = await app.prisma.movement.findFirstOrThrow({
      where: { accountId: account.id, categoryId: category.id },
    })
    expect(result.categorization.categorized).toBe(1)
    expect(result.categorization.categorizedMovements).toEqual([
      {
        movementId: stored.id,
        description: 'PAGO SINTETICO LISTADO IMPORTADO 9',
        bookingDate: '2026-07-24',
        amount: '23.46',
        type: 'expense',
        categoryId: category.id,
        categoryName: category.name,
        rules: [{ ruleId: rule.id, matchText: 'sintetico listado importado' }],
      },
    ])
  })

  it('reports a categorization failure inside the report, with the import intact (R12)', async () => {
    const bank = uniqueBank()
    const parsers = [fakeAdapter(bank, () => statement(bank, { accountIban: syntheticIban() }))]
    // Fails ONLY the eligible-movements read of the categorization run (the one
    // that filters by `categoryId`); every other query passes through untouched.
    const real = app.prisma
    const bound = (holder: object, property: string | symbol): unknown => {
      const value = Reflect.get(holder, property)
      return typeof value === 'function' ? value.bind(holder) : value
    }
    const wrapped = new Proxy(real, {
      get(target, property) {
        if (property === 'movement') {
          const movementDelegate = target.movement
          return new Proxy(movementDelegate, {
            get(movementTarget, movementProperty) {
              if (movementProperty === 'findMany') {
                return (args: { where?: Record<string, unknown> }) => {
                  if (args?.where !== undefined && 'categoryId' in args.where) {
                    throw new Error('synthetic categorization failure')
                  }
                  return movementTarget.findMany(args)
                }
              }
              return bound(movementTarget, movementProperty)
            },
          })
        }
        return bound(target, property)
      },
    }) as typeof real

    const result = await run(parsers, bank, wrapped)

    // The import itself stands, and so does the transfer detection.
    expect(result.importedCount).toBe(1)
    expect(result.failedCount).toBe(0)
    expect(result.transfers.error).toBeUndefined()
    expect(result.categorization).toEqual({
      categorized: 0,
      categorizedMovements: [],
      conflictCount: 0,
      conflicts: [],
      unmatched: 0,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'synthetic categorization failure' },
    })
  })
})

// ── 2026-10-16: the closing step at the end of every import run ──────────────

describe('importPending: the closing step of the report (2026-10-16)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  const createdCategoryIds: number[] = []
  let counter = 0

  function uniqueBank(): string {
    counter += 1
    const slug = `zz-import-closing-${Date.now()}-${counter}`
    usedBanks.push(slug)
    return slug
  }

  function run(
    parsers: BankParserAdapter[],
    bank: string,
    prisma: AppPrismaClient = app.prisma,
  ): ReturnType<typeof importPending> {
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'movs.csv' }]))
    return importPending({ client, prisma, rootFolderId: 'root', parsers })
  }

  /** The two root categories the closing step looks up by their exact seed names. */
  async function createClosingCategories() {
    const expense = await app.prisma.category.create({
      data: { name: 'Otros gastos', kind: 'expense' },
    })
    const income = await app.prisma.category.create({
      data: { name: 'Otros ingresos', kind: 'income' },
    })
    createdCategoryIds.push(expense.id, income.id)
    return { expense, income }
  }

  function twoMovementsParser(bank: string): BankParserAdapter {
    return fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: syntheticIban(),
        movements: [
          movement({ description: 'PAGO SINTETICO SIN REGLA', amount: -31.19 }),
          movement({ description: 'ABONO SINTETICO SIN REGLA', amount: 12.77, daySequence: 2 }),
        ],
      }),
    )
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
    await app.prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } })
    createdCategoryIds.length = 0
  })

  afterAll(async () => {
    await app.close()
  })

  it('gives the generic category to what no rule recognized and confirms everything, when both categories exist', async () => {
    const bank = uniqueBank()
    const { expense, income } = await createClosingCategories()

    const result = await run([twoMovementsParser(bank)], bank)

    expect(result.importedCount).toBe(2)
    expect(result.closingError).toBeUndefined()
    expect(result.closing).toEqual({ categorized: { expense: 1, income: 1 }, confirmed: 2 })
    const account = await app.prisma.account.findFirstOrThrow({
      where: { bank: { equals: bank, mode: 'insensitive' } },
    })
    const stored = await app.prisma.movement.findMany({
      where: { accountId: account.id },
      orderBy: { daySequence: 'asc' },
    })
    expect(stored.map((row) => [row.status, row.categoryId])).toEqual([
      ['confirmed', expense.id],
      ['confirmed', income.id],
    ])
  })

  it('lets a rule keep priority: the closing step only fills what the rules left empty', async () => {
    const bank = uniqueBank()
    const { expense } = await createClosingCategories()
    const ruled = await app.prisma.category.create({
      data: { name: `Closing rule ${Date.now()}`, kind: 'expense' },
    })
    createdCategoryIds.push(ruled.id)
    const rule = await app.prisma.categoryRule.create({
      data: { categoryId: ruled.id, matchText: 'pago sintetico sin regla' },
    })

    try {
      const result = await run([twoMovementsParser(bank)], bank)

      expect(result.categorization.categorized).toBe(1)
      expect(result.closing).toEqual({ categorized: { expense: 0, income: 1 }, confirmed: 2 })
      const account = await app.prisma.account.findFirstOrThrow({
        where: { bank: { equals: bank, mode: 'insensitive' } },
      })
      const byRule = await app.prisma.movement.findFirstOrThrow({
        where: { accountId: account.id, type: 'expense' },
      })
      expect(byRule.categoryId).toBe(ruled.id)
      expect(byRule.categoryId).not.toBe(expense.id)
      expect(byRule.status).toBe('confirmed')
    } finally {
      await app.prisma.categoryRule.delete({ where: { id: rule.id } })
    }
  })

  it('an import still applies the rules to its new movements and closes the rest, marked as closing', async () => {
    // Feature 60: the import keeps the scope of feature 43 (R12). A movement an
    // EARLIER closing step left in the generic category matches the rule too,
    // and the import must not move it: that is only for creating or changing a
    // rule. Each category written here says who wrote it (R5, R6).
    const bank = uniqueBank()
    const { expense, income } = await createClosingCategories()
    const ruled = await app.prisma.category.create({
      data: { name: `Closing source rule ${Date.now()}`, kind: 'expense' },
    })
    createdCategoryIds.push(ruled.id)
    const rule = await app.prisma.categoryRule.create({
      data: { categoryId: ruled.id, matchText: 'pago sintetico sin regla' },
    })
    // Same bank slug, so the afterEach of this describe removes it too.
    const earlierAccount = await app.prisma.account.create({
      data: { iban: syntheticIban(), bank, alias: 'Import closing earlier account' },
    })
    const earlierDate = new Date('2026-05-19T00:00:00.000Z')
    const earlier = await app.prisma.movement.create({
      data: {
        accountId: earlierAccount.id,
        type: 'expense',
        amount: '58.31',
        description: 'PAGO SINTETICO SIN REGLA DE MAYO',
        bookingDate: earlierDate,
        valueDate: earlierDate,
        daySequence: 1,
        origin: 'imported',
        status: 'confirmed',
        categoryId: expense.id,
        categorySource: 'closing',
      },
    })
    const earlierBefore = await app.prisma.movement.findUniqueOrThrow({ where: { id: earlier.id } })

    try {
      const result = await run([twoMovementsParser(bank)], bank)

      expect(result.importedCount).toBe(2)
      expect(result.categorization.categorizedMovements.map((row) => row.description)).toEqual([
        'PAGO SINTETICO SIN REGLA',
      ])
      expect(result.closing).toEqual({ categorized: { expense: 0, income: 1 }, confirmed: 2 })
      const imported = await app.prisma.movement.findMany({
        where: {
          accountId: { not: earlierAccount.id },
          account: { bank: { equals: bank, mode: 'insensitive' } },
        },
        orderBy: { daySequence: 'asc' },
      })
      expect(imported.map((row) => [row.status, row.categoryId, row.categorySource])).toEqual([
        ['confirmed', ruled.id, 'rule'],
        ['confirmed', income.id, 'closing'],
      ])
      // Identical INCLUDING updatedAt: neither the rules nor the closing step wrote on it.
      const earlierAfter = await app.prisma.movement.findUniqueOrThrow({
        where: { id: earlier.id },
      })
      expect(earlierAfter).toEqual(earlierBefore)
    } finally {
      await app.prisma.categoryRule.delete({ where: { id: rule.id } })
    }
  })

  it('writes nothing and reports closing: null when one of the two categories is missing', async () => {
    const bank = uniqueBank()
    // Only the expense one exists: the step needs both or does nothing.
    const expense = await app.prisma.category.create({
      data: { name: 'Otros gastos', kind: 'expense' },
    })
    createdCategoryIds.push(expense.id)

    const result = await run([twoMovementsParser(bank)], bank)

    expect(result.importedCount).toBe(2)
    expect(result.closing).toBeNull()
    expect(result.closingError).toBeUndefined()
    const account = await app.prisma.account.findFirstOrThrow({
      where: { bank: { equals: bank, mode: 'insensitive' } },
    })
    const stored = await app.prisma.movement.findMany({ where: { accountId: account.id } })
    expect(stored).toHaveLength(2)
    for (const row of stored) {
      expect(row.status).toBe('pending_review')
      expect(row.categoryId).toBeNull()
    }
  })

  it('reports a closing failure inside the report, with the import and the rules intact', async () => {
    const bank = uniqueBank()
    await createClosingCategories()
    // Fails ONLY the category lookup of the closing step (the one that filters
    // by name); every other query passes through untouched.
    const real = app.prisma
    const bound = (holder: object, property: string | symbol): unknown => {
      const value = Reflect.get(holder, property)
      return typeof value === 'function' ? value.bind(holder) : value
    }
    const wrapped = new Proxy(real, {
      get(target, property) {
        if (property === 'category') {
          const categoryDelegate = target.category
          return new Proxy(categoryDelegate, {
            get(categoryTarget, categoryProperty) {
              if (categoryProperty === 'findFirst') {
                return (args: { where?: Record<string, unknown> }) => {
                  if (args?.where !== undefined && 'name' in args.where) {
                    throw new Error('synthetic closing failure')
                  }
                  return categoryTarget.findFirst(args)
                }
              }
              return bound(categoryTarget, categoryProperty)
            },
          })
        }
        return bound(target, property)
      },
    }) as typeof real

    const result = await run([twoMovementsParser(bank)], bank, wrapped)

    expect(result.importedCount).toBe(2)
    expect(result.failedCount).toBe(0)
    expect(result.transfers.error).toBeUndefined()
    expect(result.categorization.error).toBeUndefined()
    expect(result.closing).toBeNull()
    expect(result.closingError).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'synthetic closing failure',
    })
    const account = await app.prisma.account.findFirstOrThrow({
      where: { bank: { equals: bank, mode: 'insensitive' } },
    })
    const stored = await app.prisma.movement.findMany({ where: { accountId: account.id } })
    expect(stored.map((row) => row.status)).toEqual(['pending_review', 'pending_review'])
  })
})

// ── Feature 48: the warnings of an imported file stop dying with the report ──

describe('the importer stores the warnings of the files that entered (feature 48)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let bankCounter = 0

  function uniqueBank(): string {
    bankCounter += 1
    const slug = `zz-warnings-${Date.now()}-${bankCounter}`
    usedBanks.push(slug)
    return slug
  }

  function run(
    client: AppDriveClient,
    parsers: BankParserAdapter[],
    prisma: AppPrismaClient = app.prisma,
  ): ReturnType<typeof importPending> {
    return importPending({ client, prisma, rootFolderId: 'root', parsers })
  }

  function attempted(report: { files: unknown[] }, index = 0): AttemptedFileReport {
    const file = report.files[index] as AttemptedFileReport
    expect(file.status).not.toBe('skipped')
    return file
  }

  /** Two lines whose balances jump 40 while the amount in between says 20. */
  function chainThatDoesNotAddUp(): ParsedMovement[] {
    return [
      movement({ bookingDate: '2026-07-20', daySequence: 1, amount: -10, balance: 100 }),
      movement({ bookingDate: '2026-07-21', daySequence: 1, amount: -20, balance: 60 }),
    ]
  }

  /**
   * A client whose ONLY difference is that storing a warning blows up. It is the
   * single seam R5 needs: everything before it behaves exactly as in production,
   * so what the test observes is the reaction to that one failure. Since feature
   * 66 the warnings are stored through the transaction of the statement, so it
   * is its `tx` that is broken.
   */
  function prismaThatCannotStoreWarnings(prisma: AppPrismaClient): AppPrismaClient {
    return insideStatementTransaction(prisma, (tx) =>
      txWhere(tx, 'importUnparsedRow', 'upsert', 'la escritura del aviso ha fallado'),
    )
  }

  function storedWarningsOf(bank: string) {
    return Promise.all([
      app.prisma.importUnparsedRow.findMany({ where: { bank }, orderBy: { rowNumber: 'asc' } }),
      app.prisma.importBalanceMismatch.findMany({ where: { bank } }),
    ])
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      // Feature 48: the warnings an import now stores are deleted FIRST, both
      // because a descuadre holds a foreign key to the account and because a
      // leftover row would turn up in the listing of another test.
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  // ── T10: what R3 protects does not move; what the file leaves is now kept ──

  it('imports and moves a file with unreadable rows exactly as before, AND stores them (R1, R3)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'medio-legible.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement()],
          unparsedRows: [
            { row: 7, reason: 'la columna del importe viene vacía' },
            { row: 9, reason: 'la fecha no se ha podido interpretar' },
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    // Every single thing the criterion protects, unchanged.
    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.movedToProcessed).toBe(true)
    expect(file.imported).toBe(1)
    expect(file.duplicates).toBe(0)
    expect(file.unparsedCount).toBe(2)
    expect(file.unparsedRows).toEqual([
      { row: 7, reason: 'la columna del importe viene vacía' },
      { row: 9, reason: 'la fecha no se ha podido interpretar' },
    ])
    expect(result.importedCount).toBe(1)
    expect(result.unparsedCount).toBe(2)
    expect(result.failedCount).toBe(0)
    expect(update).toHaveBeenCalledOnce()

    // And the only thing that IS new: the two rows are now on the table, each
    // with the file it came out of and the bank as its slug.
    const [unparsed, mismatches] = await storedWarningsOf(bank)
    expect(mismatches).toEqual([])
    expect(unparsed).toHaveLength(2)
    expect(unparsed[0]).toMatchObject({
      bank,
      year: '2026',
      fileName: 'medio-legible.csv',
      rowNumber: 7,
      reason: 'la columna del importe viene vacía',
    })
    expect(unparsed[1]).toMatchObject({ rowNumber: 9, fileName: 'medio-legible.csv' })
  })

  it('stores the descuadre of an imported file with the file it came out of (R2)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'descuadra.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, { accountIban: iban, movements: chainThatDoesNotAddUp() }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('imported')
    expect(file.balanceMismatches).toHaveLength(1)

    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const [unparsed, mismatches] = await storedWarningsOf(bank)
    expect(unparsed).toEqual([])
    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]).toMatchObject({
      bank,
      year: '2026',
      fileName: 'descuadra.csv',
      accountId: account.id,
      check: 'per-line',
      status: 'pending',
      note: null,
    })
    expect(mismatches[0]?.bookingDate).toEqual(new Date('2026-07-21T00:00:00.000Z'))
    expect(mismatches[0]?.computed.toFixed(2)).toBe('-40.00')
    expect(mismatches[0]?.fromFile.toFixed(2)).toBe('-20.00')
  })

  // ── Importing the same file again updates, never duplicates (R1, R2, R6) ──

  it('stores the warnings with the file they came out of and does not duplicate them on a second run (R1, R2, R6)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    // The folder is spelled in capitals on purpose: what identifies a warning is
    // the SLUG, so the same file under a differently spelled folder is the same
    // file and must not store a second set of warnings.
    const tree = () => {
      const drive = treeWith(bank, [{ id: 'f1', name: 'reimportado.csv' }])
      drive.folders.root = [{ id: `b-${bank}`, name: bank.toUpperCase() }]
      return drive
    }
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: chainThatDoesNotAddUp(),
          unparsedRows: [{ row: 11, reason: 'el importe trae dos separadores decimales' }],
        }),
      ),
    ]

    const first = await run(buildDrive(tree()).client, parsers)

    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    const firstFile = attempted(first)
    expect(firstFile.status).toBe('imported')
    expect(firstFile.imported).toBe(2)
    expect(firstFile.unparsedCount).toBe(1)
    expect(firstFile.balanceMismatches).toHaveLength(1)

    const [unparsed, mismatches] = await storedWarningsOf(bank)
    expect(unparsed).toHaveLength(1)
    expect(unparsed[0]).toMatchObject({
      bank,
      year: '2026',
      fileName: 'reimportado.csv',
      rowNumber: 11,
      reason: 'el importe trae dos separadores decimales',
    })
    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]).toMatchObject({
      bank,
      year: '2026',
      fileName: 'reimportado.csv',
      accountId: account.id,
      check: 'per-line',
      status: 'pending',
    })
    expect(mismatches[0]?.computed.toFixed(2)).toBe('-40.00')
    expect(mismatches[0]?.fromFile.toFixed(2)).toBe('-20.00')

    // The human put the file back in the year folder and imported it again.
    const second = await run(buildDrive(tree()).client, parsers)

    // The same file again: every movement is a duplicate the database drops...
    const secondFile = attempted(second)
    expect(secondFile.status).toBe('imported')
    expect(secondFile.imported).toBe(0)
    expect(secondFile.duplicates).toBe(2)
    // ...and the two warnings are the SAME two rows, updated, not two more.
    const [unparsedAgain, mismatchesAgain] = await storedWarningsOf(bank)
    expect(unparsedAgain).toHaveLength(1)
    expect(mismatchesAgain).toHaveLength(1)
    expect(unparsedAgain[0]?.id).toBe(unparsed[0]?.id)
    expect(mismatchesAgain[0]?.id).toBe(mismatches[0]?.id)
    expect(unparsedAgain[0]?.createdAt).toEqual(unparsed[0]?.createdAt)
    expect(mismatchesAgain[0]?.createdAt).toEqual(mismatches[0]?.createdAt)
  })

  // ── T10: a file that did not enter leaves nothing behind (R4) ─────────────

  it('stores no warning of a file that failed whole, which also does not move (R4)', async () => {
    const bank = uniqueBank()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'ilegible.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          movements: [],
          unparsedRows: [
            { row: 1, reason: 'la cabecera no coincide con ninguna conocida' },
            { row: 2, reason: 'la cabecera no coincide con ninguna conocida' },
          ],
        }),
      ),
    ]

    const result = await run(client, parsers)

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('ALL_ROWS_UNPARSED')
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
    // The two rows still travel in the report, and NONE of them is stored: the
    // file will be retried, and a retried file would repeat its own warnings.
    expect(file.unparsedCount).toBe(2)
    expect(await storedWarningsOf(bank)).toEqual([[], []])
  })

  // ── T10: losing a warning in silence is what this feature forbids (R5) ────

  it('reports the file as failed and does not move it when storing its warnings fails (R5)', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'medio-legible.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement()],
          unparsedRows: [{ row: 7, reason: 'la columna del importe viene vacía' }],
        }),
      ),
    ]

    const result = await run(client, parsers, prismaThatCannotStoreWarnings(app.prisma))

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'la escritura del aviso ha fallado',
    })
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
    expect(result.failedCount).toBe(1)
    expect(await storedWarningsOf(bank)).toEqual([[], []])
  })
})

// ── Feature 66 `import-statement-all-or-nothing` ────────────────────────────
//
// 🔒 Every amount, concept and IBAN here is invented (ADR-017). The failures are
// provoked inside the transaction of the statement (`insideStatementTransaction`)
// because that is where the writes of a file go since this feature.

describe('importStatement is all or nothing per file (feature 66)', () => {
  let app: FastifyInstance
  const usedBanks: string[] = []
  let bankCounter = 0

  function uniqueBank(): string {
    bankCounter += 1
    const slug = `zz-f66-${Date.now()}-${bankCounter}`
    usedBanks.push(slug)
    return slug
  }

  function attempted(report: { files: unknown[] }, index = 0): AttemptedFileReport {
    const file = report.files[index] as AttemptedFileReport
    expect(file.status).not.toBe('skipped')
    return file
  }

  /** The `n`-th transaction opened (1-based) gets `breakIt`; every other one, the real `tx`. */
  function onTransaction(
    n: number,
    breakIt: (tx: TransactionClient) => TransactionClient,
  ): (tx: TransactionClient) => TransactionClient {
    let opened = 0
    return (tx) => {
      opened += 1
      return opened === n ? breakIt(tx) : tx
    }
  }

  const cannotStoreWarnings = (tx: TransactionClient) =>
    txWhere(tx, 'importUnparsedRow', 'upsert', 'la escritura del aviso ha fallado')

  const cannotReadMovements = (tx: TransactionClient) =>
    txWhere(tx, 'movement', 'findMany', 'la lectura de movimientos ha fallado')

  function movementsDescribedAs(descriptions: string[]) {
    return app.prisma.movement.count({ where: { description: { in: descriptions } } })
  }

  function storedWarningsOf(bank: string) {
    return Promise.all([
      app.prisma.importUnparsedRow.count({ where: { bank } }),
      app.prisma.importBalanceMismatch.count({ where: { bank } }),
    ])
  }

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (usedBanks.length > 0) {
      const accounts = await app.prisma.account.findMany({
        where: { OR: usedBanks.map((bank) => ({ bank: { equals: bank, mode: 'insensitive' } })) },
      })
      const ids = accounts.map((account) => account.id)
      await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.importUnparsedRow.deleteMany({ where: { bank: { in: usedBanks } } })
      await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
      await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
      usedBanks.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  it('F66 R1 rolls back every movement of a file whose preamble check throws', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    await app.prisma.account.create({
      data: {
        iban,
        bank,
        alias: 'anclada a mano',
        balanceAnchor: 400,
        balanceAnchorDate: new Date('2026-07-01T00:00:00Z'),
        balanceAnchorDaySequence: 1,
      },
    })
    const descriptions = ['RECIBO F66 COMPROBACION UNO', 'RECIBO F66 COMPROBACION DOS']
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'preambulo.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          accountBalance: 365,
          movements: [
            movement({ bookingDate: '2026-07-08', description: descriptions[0], amount: -15 }),
            movement({ bookingDate: '2026-07-12', description: descriptions[1], amount: -20 }),
          ],
        }),
      ),
    ]

    const result = await importPending({
      client,
      prisma: insideStatementTransaction(app.prisma, onTransaction(1, cannotReadMovements)),
      rootFolderId: 'root',
      parsers,
    })

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.message).toBe('la lectura de movimientos ha fallado')
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
    expect(await movementsDescribedAs(descriptions)).toBe(0)
  })

  it('F66 R2 rolls back every movement of a file whose warnings cannot be stored', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const account = await app.prisma.account.create({ data: { iban, bank, alias: 'ya existía' } })
    const { client, update } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'medio-legible.csv' }]))
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [
            movement({ bookingDate: '2026-07-03', description: 'COMPRA F66 AVISOS UNO' }),
            movement({ bookingDate: '2026-07-04', description: 'COMPRA F66 AVISOS DOS' }),
          ],
          unparsedRows: [{ row: 5, reason: 'la columna del importe viene vacía' }],
        }),
      ),
    ]

    const result = await importPending({
      client,
      prisma: insideStatementTransaction(app.prisma, onTransaction(1, cannotStoreWarnings)),
      rootFolderId: 'root',
      parsers,
    })

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.error?.message).toBe('la escritura del aviso ha fallado')
    expect(file.movedToProcessed).toBe(false)
    expect(update).not.toHaveBeenCalled()
    expect(await app.prisma.movement.count({ where: { accountId: account.id } })).toBe(0)
    // R6: no warning of that file either, of either kind.
    expect(await storedWarningsOf(bank)).toEqual([0, 0])
  })

  it('F66 R3 removes the account a failed file had just created', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const adapter = fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: iban,
        movements: [movement({ description: 'COMPRA F66 CUENTA NUEVA' })],
        unparsedRows: [{ row: 3, reason: 'la fecha no se ha podido interpretar' }],
      }),
    )

    const stored = await importStatement({
      prisma: insideStatementTransaction(app.prisma, cannotStoreWarnings),
      content: Buffer.from('raw'),
      adapter,
      bankSlug: bank,
      file: { bank, year: '2026', name: 'cuenta-nueva.csv' },
    })

    expect(stored.status).toBe('failed')
    expect(await app.prisma.account.findUnique({ where: { iban } })).toBeNull()
  })

  it('F66 R4 leaves unanchored the account a failed file had anchored', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const account = await app.prisma.account.create({ data: { iban, bank, alias: 'sin ancla' } })
    const adapter = fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: iban,
        accountBalance: 275,
        movements: [movement({ bookingDate: '2026-07-09', description: 'COMPRA F66 SIN ANCLA' })],
        unparsedRows: [{ row: 4, reason: 'la columna del importe viene vacía' }],
      }),
    )

    const stored = await importStatement({
      prisma: insideStatementTransaction(app.prisma, cannotStoreWarnings),
      content: Buffer.from('raw'),
      adapter,
      bankSlug: bank,
      file: { bank, year: '2026', name: 'ancla.csv' },
    })

    expect(stored.status).toBe('failed')
    const after = await app.prisma.account.findUniqueOrThrow({ where: { id: account.id } })
    expect(after.balanceAnchor).toBeNull()
    expect(after.balanceAnchorDate).toBeNull()
    expect(after.balanceAnchorDaySequence).toBeNull()
  })

  it('F66 R5 leaves empty the balances a failed file had filled', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const description = 'RECIBO F66 SALDO VACIO'
    const line = { bookingDate: '2026-07-14', daySequence: 1, description, amount: -12 }

    // First import, healthy: the row is stored with no balance.
    const first = await importStatement({
      prisma: app.prisma,
      content: Buffer.from('raw'),
      adapter: fakeAdapter(bank, () =>
        statement(bank, { accountIban: iban, movements: [movement({ ...line, balance: null })] }),
      ),
      bankSlug: bank,
      file: { bank, year: '2026', name: 'sin-saldo.csv' },
    })
    expect(first.status).toBe('imported')

    // Second import of the same row, now with its balance, failing at the warnings.
    const second = await importStatement({
      prisma: insideStatementTransaction(app.prisma, cannotStoreWarnings),
      content: Buffer.from('raw'),
      adapter: fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement({ ...line, balance: 88 })],
          unparsedRows: [{ row: 6, reason: 'la fecha no se ha podido interpretar' }],
        }),
      ),
      bankSlug: bank,
      file: { bank, year: '2026', name: 'con-saldo.csv' },
    })

    expect(second.status).toBe('failed')
    const rows = await app.prisma.movement.findMany({ where: { description } })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.balanceAfter).toBeNull()
  })

  it('F66 R7 reports a failed file with no account and zero counters', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const unparsedRows = [{ row: 3, reason: 'la fecha no se ha podido interpretar' }]
    const adapter = fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: iban,
        accountBalance: 190,
        movements: [movement({ description: 'COMPRA F66 INFORME CERO' })],
        unparsedRows,
      }),
    )

    const stored = await importStatement({
      prisma: insideStatementTransaction(app.prisma, cannotStoreWarnings),
      content: Buffer.from('raw'),
      adapter,
      bankSlug: bank,
      file: { bank, year: '2026', name: 'informe.csv' },
    })

    expect(stored).toEqual({
      status: 'failed',
      account: null,
      imported: 0,
      duplicates: 0,
      unparsedCount: 1,
      unparsedRows,
      anchored: false,
      balancesFilled: 0,
      balanceMismatches: [],
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'la escritura del aviso ha fallado' },
    })
  })

  it('F66 R8 keeps the files of the same run that were imported', async () => {
    const bank = uniqueBank()
    const first = syntheticIban()
    const other = syntheticIban()
    const { client, update } = buildDrive(
      treeWith(bank, [
        { id: 'f1', name: 'a-ancla.csv' },
        { id: 'f2', name: 'b-falla.csv' },
        { id: 'f3', name: 'c-otra-cuenta.csv' },
      ]),
    )
    const parsers = [
      fakeAdapter(bank, (content) => {
        const id = content.toString()
        if (id.includes('f1')) {
          return statement(bank, {
            accountIban: first,
            accountBalance: 320,
            movements: [movement({ bookingDate: '2026-07-10', description: 'COMPRA F66 PRIMERO' })],
          })
        }
        if (id.includes('f2')) {
          return statement(bank, {
            accountIban: first,
            accountBalance: 300,
            movements: [
              movement({
                bookingDate: '2026-07-15',
                description: 'COMPRA F66 SEGUNDO',
                amount: -20,
              }),
            ],
          })
        }
        return statement(bank, {
          accountIban: other,
          accountBalance: 145,
          movements: [movement({ bookingDate: '2026-07-16', description: 'COMPRA F66 TERCERO' })],
        })
      }),
    ]

    const result = await importPending({
      client,
      // The second statement is the second transaction of the run, and its
      // preamble check is the only `movement.findMany` that runs inside it: the
      // first file had no anchor before it, so its check reads nothing.
      prisma: insideStatementTransaction(app.prisma, onTransaction(2, cannotReadMovements)),
      rootFolderId: 'root',
      parsers,
    })

    expect(attempted(result, 0).status).toBe('imported')
    expect(attempted(result, 1).status).toBe('failed')
    expect(attempted(result, 1).error?.message).toBe('la lectura de movimientos ha fallado')
    expect(attempted(result, 2).status).toBe('imported')
    expect(update).toHaveBeenCalledTimes(2)
    expect(await movementsDescribedAs(['COMPRA F66 PRIMERO'])).toBe(1)
    expect(await movementsDescribedAs(['COMPRA F66 SEGUNDO'])).toBe(0)
    expect(await movementsDescribedAs(['COMPRA F66 TERCERO'])).toBe(1)
    const anchored = await app.prisma.account.findUniqueOrThrow({ where: { iban: first } })
    expect(anchored.balanceAnchor?.toFixed(2)).toBe('320.00')
    const third = await app.prisma.account.findUniqueOrThrow({ where: { iban: other } })
    expect(third.balanceAnchor?.toFixed(2)).toBe('145.00')
  })

  it('F66 R10 still imports a file whose preamble does not match', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const account = await app.prisma.account.create({
      data: {
        iban,
        bank,
        alias: 'anclada',
        balanceAnchor: 400,
        balanceAnchorDate: new Date('2026-07-01T00:00:00Z'),
        balanceAnchorDaySequence: 1,
      },
    })
    // 400 - 10 = 390 by the stored anchor, while the file says 450: a descuadre.
    const adapter = fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: iban,
        accountBalance: 450,
        movements: [
          movement({ bookingDate: '2026-07-10', description: 'COMPRA F66 DESCUADRE', amount: -10 }),
        ],
      }),
    )

    const stored = await importStatement({
      prisma: app.prisma,
      content: Buffer.from('raw'),
      adapter,
      bankSlug: bank,
      file: { bank, year: '2026', name: 'descuadra.csv' },
    })

    expect(stored.status).toBe('imported')
    expect(stored.balanceMismatches).toHaveLength(1)
    const mismatches = await app.prisma.importBalanceMismatch.findMany({
      where: { accountId: account.id },
    })
    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]?.check).toBe('statement-balance')
    expect(await app.prisma.movement.count({ where: { accountId: account.id } })).toBe(1)
  })

  it('F66 R11 keeps what a statement stored when only its move to procesados fails', async () => {
    const bank = uniqueBank()
    const iban = syntheticIban()
    const update = vi.fn(async () => {
      throw new Error('Drive no ha podido mover el archivo')
    })
    const { client } = buildDrive(treeWith(bank, [{ id: 'f1', name: 'no-se-mueve.csv' }]), {
      update,
    })
    const parsers = [
      fakeAdapter(bank, () =>
        statement(bank, {
          accountIban: iban,
          movements: [movement({ description: 'COMPRA F66 SIN MOVER' })],
        }),
      ),
    ]

    const result = await importPending({
      client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers,
    })

    const file = attempted(result)
    expect(file.status).toBe('failed')
    expect(file.movedToProcessed).toBe(false)
    // What was stored stays, and the report still says so (only the move failed).
    expect(file.imported).toBe(1)
    expect(update).toHaveBeenCalled()
    const account = await app.prisma.account.findUniqueOrThrow({ where: { iban } })
    expect(await app.prisma.movement.count({ where: { accountId: account.id } })).toBe(1)
  })

  it('F66 R12 opens the transaction of a statement with a 60 second timeout', async () => {
    const bank = uniqueBank()
    const options: RecordedTransactionOptions = []
    const adapter = fakeAdapter(bank, () =>
      statement(bank, {
        accountIban: syntheticIban(),
        movements: [movement({ description: 'COMPRA F66 TIEMPO MAXIMO' })],
      }),
    )

    const stored = await importStatement({
      prisma: insideStatementTransaction(app.prisma, (tx) => tx, options),
      content: Buffer.from('raw'),
      adapter,
      bankSlug: bank,
      file: { bank, year: '2026', name: 'tiempo.csv' },
    })

    expect(stored.status).toBe('imported')
    expect(options).toHaveLength(1)
    expect(options[0]).toMatchObject({ timeout: 60_000 })
  })
})
