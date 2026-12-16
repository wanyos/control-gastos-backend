// End-to-end of feature 75: the `.xlsx` of this bank stops being reported as
// «skipped» and its movements reach the single account of the bank through the
// REAL registry of `src/app.ts` and the shared importer -- not through a double.
//
// 🔒 Nothing here is real (ADR-017): the rows come from the synthetic fixture and
// the IBANs from `syntheticIban()`. The files reach the importer from a Drive
// double held in memory, and the suite runs against a throwaway database
// (ADR-027), never the owner's.
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { bankParsers, buildApp, productParsers } from '../../app.js'
import { driveWithPendingFiles } from '../../lib/drive.fixture.js'
import { syntheticIban } from '../../lib/iban.fixture.js'
import { importPending } from '../import/import.service.js'
import type { AttemptedFileReport, ImportRunResult } from '../import/import.types.js'
import { buildBbvaXlsx } from './bbva.fixture.js'

const bank = 'bbva'

let app: FastifyInstance

/** Imports ONE pending file of this bank's 2026 folder, as `POST /api/import` does. */
function run(name: string, content: Buffer): Promise<ImportRunResult> {
  return importPending({
    client: driveWithPendingFiles(bank, '2026', [{ name, content }]).client,
    prisma: app.prisma,
    rootFolderId: 'root',
    parsers: bankParsers,
    productParsers,
  })
}

function onlyFile(result: ImportRunResult): AttemptedFileReport {
  expect(result.files).toHaveLength(1)
  const file = result.files[0]
  expect(file.status).not.toBe('skipped')
  return file as AttemptedFileReport
}

/** The account of BBVA that already exists before the first import. */
function createAccount(alias = 'BBVA de prueba') {
  return app.prisma.account.create({ data: { iban: syntheticIban(), bank, alias } })
}

function storedOf(accountId: number) {
  return app.prisma.movement.findMany({
    where: { accountId },
    orderBy: [{ bookingDate: 'asc' }, { daySequence: 'asc' }],
  })
}

beforeAll(async () => {
  app = buildApp()
  await app.ready()
})

afterEach(async () => {
  const accounts = await app.prisma.account.findMany({
    where: { bank: { equals: bank, mode: 'insensitive' } },
  })
  const ids = accounts.map((account) => account.id)
  // The warnings an import stores are deleted FIRST: a descuadre holds a foreign
  // key to the account, and a leftover row would turn up in another test.
  await app.prisma.importBalanceMismatch.deleteMany({ where: { accountId: { in: ids } } })
  await app.prisma.importUnparsedRow.deleteMany({
    where: { bank: { equals: bank, mode: 'insensitive' } },
  })
  await app.prisma.movement.deleteMany({ where: { accountId: { in: ids } } })
  await app.prisma.account.deleteMany({ where: { id: { in: ids } } })
})

afterAll(async () => {
  await app.close()
})

describe('the statement of BBVA entering the database (feature 75)', () => {
  it('imports the movements into the single bbva account with their dates, description and amount', async () => {
    const account = await createAccount()

    const file = onlyFile(await run('bbva.xlsx', await buildBbvaXlsx()))

    expect(file).toMatchObject({
      status: 'imported',
      imported: 4,
      duplicates: 0,
      unparsedCount: 0,
      balanceMismatches: [],
    })
    expect(file.account).toMatchObject({ id: account.id, created: false })
    expect(await app.prisma.account.count({ where: { bank } })).toBe(1)
    expect(
      (await storedOf(account.id)).map((movement) => [
        movement.bookingDate.toISOString().slice(0, 10),
        movement.valueDate.toISOString().slice(0, 10),
        movement.daySequence,
        movement.description,
        // The database keeps the amount WITHOUT sign and the direction in `type`
        // (docs/data-model.md): the sign of the file is what decided the type.
        movement.amount.toFixed(2),
        movement.type,
      ]),
    ).toEqual([
      ['2026-11-12', '2026-11-11', 1, 'Libreria Inventada Pago con tarjeta', '23.90', 'expense'],
      [
        '2026-11-13',
        '2026-11-13',
        1,
        'Nomina Empresa Ficticia Transferencia recibida',
        '1450.18',
        'income',
      ],
      ['2026-11-13', '2026-11-13', 2, 'Cafeteria Inventada Pago con tarjeta', '4.35', 'expense'],
      [
        '2026-11-14',
        '2026-11-14',
        1,
        'Recibo Telefonia Ficticia Adeudo domiciliado',
        '37.61',
        'expense',
      ],
    ])
  })

  it('stores the Disponible of each line as its balance', async () => {
    const account = await createAccount()

    const file = onlyFile(await run('bbva.xlsx', await buildBbvaXlsx()))

    expect(
      (await storedOf(account.id)).map((movement) => movement.balanceAfter?.toFixed(2) ?? null),
    ).toEqual(['288.74', '1738.92', '1734.57', '1696.96'])
    // The balances of the sample add up with the amounts: no warning is stored.
    expect(file.balanceMismatches).toEqual([])
  })

  it('importing the same file twice adds no movement', async () => {
    const account = await createAccount()
    const content = await buildBbvaXlsx()

    await run('bbva.xlsx', content)
    const second = onlyFile(await run('bbva.xlsx', content))

    expect(second).toMatchObject({ status: 'imported', imported: 0, duplicates: 4 })
    expect(await app.prisma.movement.count({ where: { accountId: account.id } })).toBe(4)
  })

  it('fails with MISSING_ACCOUNT_DATA and imports nothing when the bank has two accounts', async () => {
    const first = await createAccount('BBVA uno')
    const second = await createAccount('BBVA dos')

    const file = onlyFile(await run('bbva.xlsx', await buildBbvaXlsx()))

    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('MISSING_ACCOUNT_DATA')
    expect(file.imported).toBe(0)
    expect(file.movedToProcessed).toBe(false)
    expect(
      await app.prisma.movement.count({ where: { accountId: { in: [first.id, second.id] } } }),
    ).toBe(0)
  })

  it('fails with MISSING_ACCOUNT_DATA and creates no account when the bank has none', async () => {
    const file = onlyFile(await run('bbva.xlsx', await buildBbvaXlsx()))

    expect(file.status).toBe('failed')
    expect(file.error?.code).toBe('MISSING_ACCOUNT_DATA')
    expect(await app.prisma.account.count({ where: { bank } })).toBe(0)
  })
})
