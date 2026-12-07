// Feature 72 `review-after-import`: the `needsAttention` block of the import
// report says what became pending during THAT import — what is pending when it
// ends and was not when it started —, how many elements that is, and how many
// are pending in total. If computing it fails, the import stands.
//
// Feature 73 `needs-attention-checked`: a checked element stays out of the
// block, and the import deletes the checks whose element is no longer detected.
//
// The statements enter through `importPending`, the Drive double of
// `src/lib/drive.fixture.ts` and the REAL registries of `src/app.ts`, as
// `movements.investment-purchases.test.ts` does.
//
// 🔒 Everything here is invented (ADR-017, lessons 3 and 5): the IBANs, the
// concepts (`FONDO INVENTADO SOSTENIBLE`, `TRANSFERENCIA DE TRADE REPUBLIC`…),
// the amounts, the deposit numbers, the product names and the file names. The fixed concepts
// (`SUSCRIPCION PREMIUM`, `INTERESES DEP.`) are the bank's own labels. It runs
// in the throwaway test database, never in the human's.
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  bankParsers,
  buildApp,
  depositMaturityMatchers,
  investmentPurchaseMatchers,
  productParsers,
} from '../../app.js'
import { driveWithPendingFiles, type PendingFileFixture } from '../../lib/drive.fixture.js'
import { syntheticIban } from '../../lib/iban.fixture.js'
import { importPending } from '../import/import.service.js'
import type { ImportRunResult } from '../import/import.types.js'
import type { DepositMaturityMatcherRegistry } from '../investments/investments.types.js'
import type { MovementListResponse } from '../movements/movements.types.js'
import {
  buildProductFund,
  buildProductJson,
  myinvestorHeaders,
} from '../myinvestor/myinvestor.fixture.js'
import type {
  NeedsAttentionLists,
  NeedsAttentionResponse,
  SerializedNeedsAttentionCheck,
} from './needs-attention.types.js'

/** One line of a MyInvestor statement: `DD/MM/YYYY`, concept and signed amount. */
interface StatementLine {
  date: string
  description: string
  amount: string
}

const emptyLists: NeedsAttentionLists = {
  ownershipDoubtful: [],
  uncertainPurchases: [],
  doubtfulDeposits: [],
  balanceMismatches: [],
  unparsedRows: [],
  ambiguousTransfers: [],
  gaps: [],
}

describe('the needsAttention block of POST /api/import (F72)', () => {
  let app: FastifyInstance
  let fileCounter = 0

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  // The worker database is a throwaway one and starts empty for this file
  // (ADR-027): every row a test leaves, of any table it can touch, goes.
  afterEach(async () => {
    const prisma = app.prisma
    await prisma.needsAttentionCheck.deleteMany()
    await prisma.importBalanceMismatch.deleteMany()
    await prisma.importUnparsedRow.deleteMany()
    await prisma.movement.deleteMany()
    await prisma.ownAccount.deleteMany()
    await prisma.accountHolderName.deleteMany()
    await prisma.valuation.deleteMany()
    await prisma.savingsSnapshot.deleteMany()
    await prisma.investmentProduct.deleteMany()
    await prisma.account.deleteMany()
    await prisma.categoryRule.deleteMany()
    await prisma.category.deleteMany()
  })

  afterAll(async () => {
    await app.close()
  })

  /**
   * A synthetic MyInvestor statement with these lines, most recent first as
   * the bank exports them, and `extraLines` written verbatim after them (an
   * unreadable line, for instance).
   */
  function myinvestorFile(
    iban: string,
    lines: StatementLine[],
    extraLines: string[] = [],
  ): PendingFileFixture {
    fileCounter += 1
    const rows = lines.map((line) =>
      [line.date, line.date, line.description, line.amount, 'EUR'].join(';'),
    )
    const content = Buffer.from(
      [`iban;${iban};;;`, myinvestorHeaders.join(';'), ...rows, ...extraLines].join('\n') + '\n',
      'utf8',
    )
    return { name: `extracto-inventado-${Date.now()}-${fileCounter}.csv`, content }
  }

  /** A synthetic MyInvestor fund file: the photo of `name` on `date`. */
  function fundPhotoFile(name: string, date: string): PendingFileFixture {
    fileCounter += 1
    return {
      name: `fondo-inventado-${Date.now()}-${fileCounter}.json`,
      content: Buffer.from(buildProductJson(buildProductFund({ name, date })), 'utf8'),
    }
  }

  async function check(payload: object): Promise<SerializedNeedsAttentionCheck> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/needs-attention/checks',
      payload,
    })
    expect(response.statusCode, response.body).toBe(201)
    return response.json()
  }

  function runImport(
    files: PendingFileFixture[],
    matchers: DepositMaturityMatcherRegistry = depositMaturityMatchers,
  ): Promise<ImportRunResult> {
    return importPending({
      client: driveWithPendingFiles('myinvestor', '2026', files).client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers: bankParsers,
      productParsers,
      depositMaturityMatchers: matchers,
      investmentPurchaseMatchers,
    })
  }

  async function movementNamed(description: string) {
    return app.prisma.movement.findFirstOrThrow({ where: { description } })
  }

  async function needsAttention(): Promise<NeedsAttentionResponse> {
    const response = await app.inject({ method: 'GET', url: '/api/needs-attention' })
    expect(response.statusCode).toBe(200)
    return response.json()
  }

  async function listedMovements(): Promise<MovementListResponse['movements']> {
    const response = await app.inject({ method: 'GET', url: '/api/movements?pageSize=200' })
    expect(response.statusCode).toBe(200)
    return response.json<MovementListResponse>().movements
  }

  /** The own accounts table recognizes `Trade Republic` only as a bank name: doubtful. */
  async function ownAccountWithBankText() {
    const response = await app.inject({
      method: 'POST',
      url: '/api/own-accounts',
      payload: {
        name: 'Cuenta inventada de corretaje',
        bank: 'Trade Republic',
        type: 'checking',
        texts: ['Trade Republic'],
      },
    })
    expect(response.statusCode).toBe(201)
  }

  /** Something pending from before the import: an unreadable row of an older file. */
  function olderUnreadableRow() {
    return app.prisma.importUnparsedRow.create({
      data: {
        bank: 'myinvestor',
        year: '2025',
        fileName: 'extracto-inventado-antiguo.csv',
        rowNumber: 9,
        reason: 'fecha no interpretable',
      },
    })
  }

  it('an import that brings a doubtful own-account movement reports it in needsAttention with newCount 1', async () => {
    await ownAccountWithBankText()

    const result = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '18/03/2026', description: 'TRANSFERENCIA DE TRADE REPUBLIC', amount: '145,62' },
        { date: '11/03/2026', description: 'SUSCRIPCION PREMIUM', amount: '-8,27' },
      ]),
    ])
    expect(result.importedCount, JSON.stringify(result.files)).toBe(2)

    const doubtful = await movementNamed('TRANSFERENCIA DE TRADE REPUBLIC')
    const listed = (await listedMovements()).find((movement) => movement.id === doubtful.id)
    expect(result.needsAttention).toEqual({
      ...emptyLists,
      ownershipDoubtful: [listed],
      newCount: 1,
      pendingTotal: 1,
    })
    expect(result.needsAttention.ownershipDoubtful[0]?.ownership?.status).toBe('doubtful')
    expect(result.needsAttention.ownershipDoubtful[0]?.description).toBe(
      'TRANSFERENCIA DE TRADE REPUBLIC',
    )
  })

  it('an import that brings an uncertain MyInvestor purchase and a maturity without principal reports both as new', async () => {
    const result = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '24/03/2026', description: 'INTERESES DEP.: 480317', amount: '2214,09' },
        { date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
      ]),
    ])
    expect(result.importedCount, JSON.stringify(result.files)).toBe(2)

    const purchase = await movementNamed('FONDO INVENTADO SOSTENIBLE')
    const maturity = await movementNamed('INTERESES DEP.: 480317')
    const listed = new Map((await listedMovements()).map((movement) => [movement.id, movement]))

    expect(result.needsAttention).toEqual({
      ...emptyLists,
      uncertainPurchases: [listed.get(purchase.id)],
      doubtfulDeposits: [listed.get(maturity.id)],
      newCount: 2,
      pendingTotal: 2,
    })
    expect(result.needsAttention.uncertainPurchases[0]?.investmentPurchase).toEqual({
      certain: false,
    })
    expect(result.needsAttention.doubtfulDeposits[0]?.deposit).toMatchObject({
      kind: 'maturity',
      ambiguous: true,
      reason: 'principal_not_found',
    })
  })

  it('an item already pending before the import is not reported as new', async () => {
    const older = await olderUnreadableRow()
    // A file with an uncertain purchase and a line the parser cannot read.
    const file = myinvestorFile(
      syntheticIban(),
      [{ date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' }],
      ['07/03/2026;linea inventada sin columnas'],
    )

    const first = await runImport([file])
    expect(first.importedCount, JSON.stringify(first.files)).toBe(1)
    expect(first.unparsedCount).toBe(1)
    const purchase = await movementNamed('FONDO INVENTADO SOSTENIBLE')
    // New: the purchase and the unreadable row of this file. Not the older row.
    expect(first.needsAttention.uncertainPurchases.map((movement) => movement.id)).toEqual([
      purchase.id,
    ])
    expect(first.needsAttention.unparsedRows).toHaveLength(1)
    expect(first.needsAttention.unparsedRows[0]?.id).not.toBe(older.id)
    expect(first.needsAttention.newCount).toBe(2)
    expect(first.needsAttention.pendingTotal).toBe(3)

    // The same file again (the human put it back): the purchase is a duplicate
    // and the unreadable row is stored again with its id; nothing is new.
    const second = await runImport([file])
    expect(second.duplicateCount).toBe(1)
    expect(second.needsAttention).toEqual({ ...emptyLists, newCount: 0, pendingTotal: 3 })
    expect((await needsAttention()).total).toBe(3)
  })

  it('an import that brings nothing doubtful reports newCount 0 and empty lists even with older items pending', async () => {
    await olderUnreadableRow()
    const result = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '05/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
      ]),
    ])
    // The purchase is new; the older row was already there.
    expect(result.needsAttention.newCount).toBe(1)
    expect(result.needsAttention.pendingTotal).toBe(2)

    const next = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '11/03/2026', description: 'SUSCRIPCION PREMIUM', amount: '-8,27' },
        { date: '12/03/2026', description: 'IVA SUSCRIPCION PREMIUM', amount: '-1,74' },
      ]),
    ])
    expect(next.importedCount, JSON.stringify(next.files)).toBe(2)

    expect(next.needsAttention).toEqual({ ...emptyLists, newCount: 0, pendingTotal: 2 })
    // What was pending from before is still pending: it is just not new.
    const pending = await needsAttention()
    expect(pending.total).toBe(2)
    expect(pending.unparsedRows).toHaveLength(1)
    expect(pending.uncertainPurchases).toHaveLength(1)
  })

  it('pendingTotal counts the new items plus the ones already pending', async () => {
    await olderUnreadableRow()
    await ownAccountWithBankText()
    const account = await app.prisma.account.create({
      data: { iban: syntheticIban(), bank: 'bankinter', alias: 'Cuenta inventada de nomina' },
    })
    await app.prisma.movement.create({
      data: {
        accountId: account.id,
        type: 'expense',
        amount: '183.46',
        description: 'TRASPASO A TRADE REPUBLIC',
        bookingDate: new Date('2026-02-17T00:00:00.000Z'),
        valueDate: new Date('2026-02-17T00:00:00.000Z'),
        daySequence: 1,
      },
    })
    expect((await needsAttention()).total).toBe(2)

    const result = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '24/03/2026', description: 'INTERESES DEP.: 480317', amount: '2214,09' },
        { date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
      ]),
    ])

    expect(result.needsAttention.newCount).toBe(2)
    expect(result.needsAttention.pendingTotal).toBe(4)
    expect((await needsAttention()).total).toBe(result.needsAttention.pendingTotal)
  })

  it('if computing needsAttention fails the import stands and the block carries the error', async () => {
    // A deposit matcher that breaks on the first MyInvestor movement it reads:
    // the importer does not use it, only the block does.
    const broken: DepositMaturityMatcherRegistry = [
      {
        bank: 'myinvestor',
        isDepositMaturity: () => false,
        classifyDepositMovement: () => {
          throw new Error('matcher inventado roto')
        },
      },
    ]
    const failedBlock = {
      ...emptyLists,
      newCount: 0,
      pendingTotal: null,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'matcher inventado roto' },
    }

    // 1. It fails at the end: there was no MyInvestor movement before.
    const firstIban = syntheticIban()
    const firstFile = myinvestorFile(firstIban, [
      { date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
    ])
    const drive = driveWithPendingFiles('myinvestor', '2026', [firstFile])
    const first = await importPending({
      client: drive.client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers: bankParsers,
      productParsers,
      depositMaturityMatchers: broken,
      investmentPurchaseMatchers,
    })
    expect(first.importedCount, JSON.stringify(first.files)).toBe(1)
    expect(first.files[0]).toMatchObject({ status: 'imported', movedToProcessed: true })
    expect(drive.moved()).toEqual([firstFile.name])
    expect(first.needsAttention).toEqual(failedBlock)
    expect(await app.prisma.movement.count({ where: { account: { iban: firstIban } } })).toBe(1)

    // 2. It fails at the start too: now there is one before the file loop.
    const secondIban = syntheticIban()
    const second = await runImport(
      [
        myinvestorFile(secondIban, [
          { date: '11/03/2026', description: 'SUSCRIPCION PREMIUM', amount: '-8,27' },
        ]),
      ],
      broken,
    )
    expect(second.importedCount, JSON.stringify(second.files)).toBe(1)
    expect(second.needsAttention).toEqual(failedBlock)
    expect(await app.prisma.movement.count({ where: { account: { iban: secondIban } } })).toBe(1)

    // The rest of the report is as without the block.
    expect(second.transfers.error).toBeUndefined()
    expect(second.closingError).toBeUndefined()
  })

  it('a checked element stays out after another import and is not reported as new', async () => {
    const first = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
      ]),
    ])
    expect(first.importedCount, JSON.stringify(first.files)).toBe(1)
    const checkedPurchase = await movementNamed('FONDO INVENTADO SOSTENIBLE')
    const stored = await check({
      list: 'uncertainPurchases',
      movementId: checkedPurchase.id,
      note: 'nota inventada: compra revisada a mano',
    })
    expect((await needsAttention()).total).toBe(0)

    // Another statement, with a new uncertain purchase of its own.
    const second = await runImport([
      myinvestorFile(syntheticIban(), [
        { date: '19/03/2026', description: 'FONDO INVENTADO RENTA FIJA', amount: '-367,48' },
        { date: '11/03/2026', description: 'SUSCRIPCION PREMIUM', amount: '-8,27' },
      ]),
    ])
    expect(second.importedCount, JSON.stringify(second.files)).toBe(2)

    // Only the new purchase: the checked one is neither in the lists nor counted.
    const newPurchase = await movementNamed('FONDO INVENTADO RENTA FIJA')
    const listed = (await listedMovements()).find((movement) => movement.id === newPurchase.id)
    expect(second.needsAttention).toEqual({
      ...emptyLists,
      uncertainPurchases: [listed],
      newCount: 1,
      pendingTotal: 1,
    })

    // The check is still stored, untouched, and still applies.
    const row = await app.prisma.needsAttentionCheck.findUniqueOrThrow({ where: { id: stored.id } })
    expect(row).toMatchObject({
      list: 'uncertainPurchases',
      movementId: checkedPurchase.id,
      note: 'nota inventada: compra revisada a mano',
    })
    expect(row.checkedAt.toISOString()).toBe(stored.checkedAt)
    const after = await needsAttention()
    expect(after.total).toBe(1)
    expect(after.uncertainPurchases.map((movement) => movement.id)).toEqual([newPurchase.id])
    expect(after.checked.uncertainPurchases.map((movement) => movement.id)).toEqual([
      checkedPurchase.id,
    ])
  })

  it('a check whose element is no longer detected after an import is deleted', async () => {
    const name = `Fondo inventado de cobertura ${Date.now()}`
    // Photos at the end of January and of March: February has none.
    const photos = await runImport([
      fundPhotoFile(name, '2026-01-31'),
      fundPhotoFile(name, '2026-03-31'),
    ])
    expect(photos.files.map((file) => file.status)).toEqual(['imported', 'imported'])
    const fund = await app.prisma.investmentProduct.findFirstOrThrow({ where: { name } })
    const februaryGap = { from: '2026-02-01', to: '2026-02-28' }
    expect((await needsAttention()).gaps.filter((gap) => gap.productId === fund.id)).toMatchObject([
      februaryGap,
    ])

    const stored = await check({ list: 'gaps', productId: fund.id, ...februaryGap })
    expect(await app.prisma.needsAttentionCheck.count()).toBe(1)

    // The file with the February photo arrives: the gap is gone, and so is the check.
    const february = await runImport([fundPhotoFile(name, '2026-02-28')])
    expect(february.files.map((file) => file.status)).toEqual(['imported'])
    expect(february.needsAttention.error).toBeUndefined()

    expect(await app.prisma.needsAttentionCheck.findUnique({ where: { id: stored.id } })).toBeNull()
    expect(await app.prisma.needsAttentionCheck.count()).toBe(0)
    const after = await needsAttention()
    expect(after.gaps.filter((gap) => gap.productId === fund.id)).toEqual([])
    expect(after.checked.gaps).toEqual([])
  })

  /**
   * A fund with photos at the end of January and of March, and the check of
   * its February gap. Returns what the next import needs to fill that gap.
   */
  async function fundWithCheckedFebruaryGap(label: string) {
    const name = `Fondo inventado ${label} ${Date.now()}`
    const photos = await runImport([
      fundPhotoFile(name, '2026-01-31'),
      fundPhotoFile(name, '2026-03-31'),
    ])
    expect(photos.files.map((file) => file.status)).toEqual(['imported', 'imported'])
    const fund = await app.prisma.investmentProduct.findFirstOrThrow({ where: { name } })
    const stored = await check({
      list: 'gaps',
      productId: fund.id,
      from: '2026-02-01',
      to: '2026-02-28',
      note: 'nota inventada: el banco no mando la foto',
    })
    return { name, fund, stored }
  }

  async function storedChecks() {
    const rows = await app.prisma.needsAttentionCheck.findMany({ orderBy: { id: 'asc' } })
    return rows.map((row) => ({ ...row, checkedAt: row.checkedAt.toISOString() }))
  }

  it('if one of the two reads of needsAttention fails, the import deletes no check', async () => {
    const { name, stored } = await fundWithCheckedFebruaryGap('de lectura rota')
    const checksBefore = await storedChecks()
    expect(checksBefore.map((row) => row.id)).toEqual([stored.id])

    // The same broken matcher as above: it breaks on the first MyInvestor
    // movement it reads, and only the block uses it.
    const broken: DepositMaturityMatcherRegistry = [
      {
        bank: 'myinvestor',
        isDepositMaturity: () => false,
        classifyDepositMovement: () => {
          throw new Error('matcher inventado roto')
        },
      },
    ]

    // 1. The read at the end fails. The February photo arrives in the same
    // import, so the checked gap is no longer detected: with a good read the
    // check would be deleted; with a failed one it must stay.
    const first = await runImport(
      [
        fundPhotoFile(name, '2026-02-27'),
        myinvestorFile(syntheticIban(), [
          { date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
        ]),
      ],
      broken,
    )
    expect(first.files.map((file) => file.status)).toEqual(['imported', 'imported'])
    expect(first.needsAttention.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'matcher inventado roto',
    })
    expect(await storedChecks()).toEqual(checksBefore)

    // 2. The read at the start fails too: there is a MyInvestor movement now.
    const second = await runImport(
      [
        myinvestorFile(syntheticIban(), [
          { date: '11/03/2026', description: 'SUSCRIPCION PREMIUM', amount: '-8,27' },
        ]),
      ],
      broken,
    )
    expect(second.importedCount, JSON.stringify(second.files)).toBe(1)
    expect(second.needsAttention.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'matcher inventado roto',
    })
    expect(await storedChecks()).toEqual(checksBefore)

    // With the real matchers the gap is gone and the check, still stored,
    // counts nowhere until an import with a good read removes it.
    const after = await needsAttention()
    expect(after.checked.gaps).toEqual([])
  })

  it('if deleting the checks fails, the needsAttention block and the rest of the report come out the same', async () => {
    const { name, stored } = await fundWithCheckedFebruaryGap('de borrado roto')

    const deleteMany = vi
      .spyOn(app.prisma.needsAttentionCheck, 'deleteMany')
      .mockRejectedValue(new Error('borrado inventado roto'))
    let result: ImportRunResult
    try {
      // The February photo fills the checked gap (its check is left without
      // element) and the statement brings a new uncertain purchase.
      result = await runImport([
        fundPhotoFile(name, '2026-02-27'),
        myinvestorFile(syntheticIban(), [
          { date: '06/03/2026', description: 'FONDO INVENTADO SOSTENIBLE', amount: '-512,73' },
          { date: '04/03/2026', description: 'SUSCRIPCION PREMIUM', amount: '-8,27' },
        ]),
      ])
      expect(deleteMany).toHaveBeenCalledTimes(1)
    } finally {
      deleteMany.mockRestore()
    }

    // The import and its report stand as if the deletion had worked.
    expect(result.files.map((file) => file.status)).toEqual(['imported', 'imported'])
    expect(result.importedCount, JSON.stringify(result.files)).toBe(2)
    expect(result.transfers.error).toBeUndefined()
    expect(result.categorization.error).toBeUndefined()
    expect(result.closingError).toBeUndefined()
    const purchase = await movementNamed('FONDO INVENTADO SOSTENIBLE')
    const listed = (await listedMovements()).find((movement) => movement.id === purchase.id)
    expect(result.needsAttention).toEqual({
      ...emptyLists,
      uncertainPurchases: [listed],
      newCount: 1,
      pendingTotal: 1,
    })

    // The check survived the failure: it has no element and counts nowhere.
    const row = await app.prisma.needsAttentionCheck.findUniqueOrThrow({ where: { id: stored.id } })
    expect(row.checkedAt.toISOString()).toBe(stored.checkedAt)
    const after = await needsAttention()
    expect(after.total).toBe(1)
    expect(after.checked.total).toBe(0)
  })
})
