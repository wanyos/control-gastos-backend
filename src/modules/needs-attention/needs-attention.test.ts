// Feature 72 `review-after-import`: `GET /api/needs-attention` gathers in one
// answer the seven kinds of thing the app already detects and the human has
// not resolved, with the same rules and the same shape as the routes that show
// each of them today. It detects nothing new, resolves nothing and writes
// nothing.
//
// 🔒 Everything here is invented (ADR-017, lessons 3 and 5): `syntheticIban()`
// accounts, made-up concepts (`FONDO INVENTADO SOSTENIBLE`, `LIBRERIA
// FICTICIA`…), made-up amounts, deposit numbers and file names. The fixed
// concepts (`INTERESES DEP.`) are the bank's own labels. It runs in the
// throwaway test database, never in the human's.
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import {
  bankParsers,
  buildApp,
  depositMaturityMatchers,
  investmentPurchaseMatchers,
  productParsers,
} from '../../app.js'
import { driveWithPendingFiles } from '../../lib/drive.fixture.js'
import { syntheticIban } from '../../lib/iban.fixture.js'
import { todayInMadridAsDate } from '../../lib/local-date.js'
import type { ExpensesByCategoryResponse } from '../expenses-by-category/expenses-by-category.types.js'
import { importPending } from '../import/import.service.js'
import type { ImportWarningsReport } from '../import/import.warnings.types.js'
import type { LastImportsResponse } from '../last-imports/last-imports.types.js'
import type { MovementListResponse } from '../movements/movements.types.js'
import { myinvestorHeaders } from '../myinvestor/myinvestor.fixture.js'
import type { OverviewResponse } from '../overview/overview.types.js'
import type { AmbiguousTransfersResponse } from '../transfers/transfers.types.js'
import { readNeedsAttention } from './needs-attention.service.js'
import type { NeedsAttentionResponse } from './needs-attention.types.js'

/** A closed month in the past: every movement of the fixtures lives in it. */
const month = '2026-03'

function day(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`)
}

/** Ids of every movement of a response of the seven lists, list by list. */
function idsOf(body: NeedsAttentionResponse) {
  return {
    ownershipDoubtful: body.ownershipDoubtful.map((movement) => movement.id),
    uncertainPurchases: body.uncertainPurchases.map((movement) => movement.id),
    doubtfulDeposits: body.doubtfulDeposits.map((movement) => movement.id),
    balanceMismatches: body.balanceMismatches.map((warning) => warning.id),
    unparsedRows: body.unparsedRows.map((warning) => warning.id),
    ambiguousTransfers: body.ambiguousTransfers.map((group) =>
      group.movements.map((movement) => movement.id),
    ),
  }
}

describe('GET /api/needs-attention (F72)', () => {
  let app: FastifyInstance
  let daySequence = 1
  let fileCounter = 0

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  // The worker database is a throwaway one and starts empty for this file
  // (ADR-027): every row a test leaves, of any table it can touch, goes.
  afterEach(async () => {
    const prisma = app.prisma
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

  async function createAccount(bank: string, alias: string) {
    return app.prisma.account.create({ data: { iban: syntheticIban(), bank, alias } })
  }

  function seed(
    accountId: number,
    movement: {
      type: 'expense' | 'income'
      amount: string
      description: string
      date: string
      createdAt?: Date
    },
  ) {
    return app.prisma.movement.create({
      data: {
        accountId,
        type: movement.type,
        amount: movement.amount,
        description: movement.description,
        bookingDate: day(movement.date),
        valueDate: day(movement.date),
        daySequence: daySequence++,
        ...(movement.createdAt === undefined ? {} : { createdAt: movement.createdAt }),
      },
    })
  }

  async function addOwnAccount(payload: object): Promise<{ id: number }> {
    const response = await app.inject({ method: 'POST', url: '/api/own-accounts', payload })
    expect(response.statusCode).toBe(201)
    return response.json()
  }

  async function needsAttention(): Promise<NeedsAttentionResponse> {
    const response = await app.inject({ method: 'GET', url: '/api/needs-attention' })
    expect(response.statusCode).toBe(200)
    return response.json()
  }

  async function allMovements(query = ''): Promise<MovementListResponse> {
    const response = await app.inject({
      method: 'GET',
      url: `/api/movements?pageSize=200${query}`,
    })
    expect(response.statusCode).toBe(200)
    return response.json()
  }

  /**
   * One pending element of each of the seven kinds, and the ids that name them.
   * Every amount is different, so no two movements can be paired as a transfer
   * except the two seeded for that on purpose.
   */
  async function seedOneOfEachKind() {
    const payroll = await createAccount('bankinter', 'Cuenta inventada de nomina')
    const savings = await createAccount('bankinter', 'Cuenta inventada de ahorro')
    const broker = await createAccount('myinvestor', 'Cuenta inventada de inversion')

    // 1. Doubtful own-account movement: it matches only a bank name of the table.
    const ownAccount = await addOwnAccount({
      name: 'Cuenta inventada de corretaje',
      bank: 'Trade Republic',
      type: 'checking',
      texts: ['Trade Republic'],
    })
    const doubtfulOwn = await seed(payroll.id, {
      type: 'expense',
      amount: '183.46',
      description: 'TRASPASO A TRADE REPUBLIC',
      date: `${month}-04`,
    })

    // 2. Uncertain purchase: a MyInvestor expense with no shares at the end.
    const uncertainPurchase = await seed(broker.id, {
      type: 'expense',
      amount: '512.73',
      description: 'FONDO INVENTADO SOSTENIBLE',
      date: `${month}-06`,
    })

    // 3. Doubtful deposit movement: a maturity with no opening and no product file.
    const doubtfulDeposit = await seed(broker.id, {
      type: 'income',
      amount: '2214.09',
      description: 'INTERESES DEP.: 480317',
      date: `${month}-09`,
    })

    // 4 and 5. A pending descuadre and a pending unreadable row.
    const mismatch = await app.prisma.importBalanceMismatch.create({
      data: {
        bank: 'bankinter',
        year: '2026',
        fileName: 'extracto-inventado-nomina.xlsx',
        accountId: payroll.id,
        bookingDate: day(`${month}-12`),
        check: 'per-line',
        computed: '1204.57',
        fromFile: '1198.31',
      },
    })
    const unparsed = await app.prisma.importUnparsedRow.create({
      data: {
        bank: 'bankinter',
        year: '2026',
        fileName: 'extracto-inventado-nomina.xlsx',
        rowNumber: 14,
        reason: 'fecha no interpretable',
      },
    })

    // 6. A transfer group: unique by amount and dates, but nothing the bank
    // wrote says it is a transfer, so it is shown and not linked.
    const pairExpense = await seed(payroll.id, {
      type: 'expense',
      amount: '47.31',
      description: 'LIBRERIA FICTICIA',
      date: `${month}-10`,
    })
    const pairIncome = await seed(savings.id, {
      type: 'income',
      amount: '47.31',
      description: 'ABONO FICTICIO',
      date: `${month}-11`,
    })

    // 7. A gap: two imports of the savings account more than 31 days apart.
    await seed(savings.id, {
      type: 'income',
      amount: '61.82',
      description: 'INTERES FICTICIO',
      date: '2025-12-30',
      createdAt: new Date('2026-01-02T09:15:00.000Z'),
    })

    return {
      accounts: { payroll, savings, broker },
      ownAccountId: ownAccount.id,
      doubtfulOwn,
      uncertainPurchase,
      doubtfulDeposit,
      mismatch,
      unparsed,
      pair: [pairExpense, pairIncome] as const,
    }
  }

  it('answers 200 with the seven lists and a total that counts every element', async () => {
    await seedOneOfEachKind()

    const body = await needsAttention()

    expect(Object.keys(body).sort()).toEqual(
      [
        'ambiguousTransfers',
        'balanceMismatches',
        // Feature 73: the block of the checked elements, empty here.
        'checked',
        'doubtfulDeposits',
        'gaps',
        'ownershipDoubtful',
        'total',
        'uncertainPurchases',
        'unparsedRows',
      ].sort(),
    )
    expect(body.ownershipDoubtful).toHaveLength(1)
    expect(body.uncertainPurchases).toHaveLength(1)
    expect(body.doubtfulDeposits).toHaveLength(1)
    expect(body.balanceMismatches).toHaveLength(1)
    expect(body.unparsedRows).toHaveLength(1)
    // A group of two movements counts 1, a gap counts 1.
    expect(body.ambiguousTransfers).toHaveLength(1)
    expect(body.ambiguousTransfers[0]?.movements).toHaveLength(2)
    expect(body.gaps).toHaveLength(1)
    expect(body.total).toBe(7)

    // An unknown parameter is discarded, not a 400 (same as GET /api/last-imports).
    const withParameter = await app.inject({
      method: 'GET',
      url: '/api/needs-attention?month=2026-03',
    })
    expect(withParameter.statusCode).toBe(200)
    expect(withParameter.json<NeedsAttentionResponse>().total).toBe(7)
  })

  it('lists doubtful own-account movements, uncertain purchases and doubtful deposit movements with the shape of GET /api/movements', async () => {
    const seeded = await seedOneOfEachKind()
    const { payroll, broker } = seeded.accounts
    // Look-alikes that must NOT come out: a certain purchase, a deposit
    // maturity whose opening is there, a movement of the own account decided
    // by the human, and one that matches nothing.
    const certainPurchase = await seed(broker.id, {
      type: 'expense',
      amount: '326.18',
      description: 'ETC INVENTADO METAL @ 4',
      date: `${month}-13`,
    })
    const opening = await seed(broker.id, {
      type: 'expense',
      amount: '1650.00',
      description: 'APERTURA DEP.: 731905',
      date: `${month}-14`,
    })
    const settledMaturity = await seed(broker.id, {
      type: 'income',
      amount: '1661.27',
      description: 'INTERESES DEP.: 731905',
      date: `${month}-27`,
    })
    const decided = await seed(payroll.id, {
      type: 'expense',
      amount: '92.64',
      description: 'TRANSF A TRADE REPUBLIC',
      date: `${month}-15`,
    })
    await app.prisma.movement.update({
      where: { id: decided.id },
      data: { ownershipDecision: 'mine' },
    })
    const plain = await seed(payroll.id, {
      type: 'expense',
      amount: '27.38',
      description: 'FARMACIA FICTICIA',
      date: `${month}-16`,
    })

    const body = await needsAttention()
    const listing = await allMovements()
    const listed = new Map(listing.movements.map((movement) => [movement.id, movement]))

    expect(body.ownershipDoubtful.map((movement) => movement.id)).toEqual([seeded.doubtfulOwn.id])
    expect(body.uncertainPurchases.map((movement) => movement.id)).toEqual([
      seeded.uncertainPurchase.id,
    ])
    expect(body.doubtfulDeposits.map((movement) => movement.id)).toEqual([
      seeded.doubtfulDeposit.id,
    ])

    // Element by element, exactly what GET /api/movements says of it.
    for (const movement of [
      ...body.ownershipDoubtful,
      ...body.uncertainPurchases,
      ...body.doubtfulDeposits,
    ]) {
      expect(movement).toEqual(listed.get(movement.id))
    }
    expect(body.ownershipDoubtful[0]?.ownership?.status).toBe('doubtful')
    expect(body.uncertainPurchases[0]?.investmentPurchase).toEqual({ certain: false })
    expect(body.doubtfulDeposits[0]?.deposit?.ambiguous).toBe(true)

    // The same set GET /api/movements?ownership=doubtful gives.
    const doubtful = await allMovements('&ownership=doubtful')
    expect(doubtful.movements.map((movement) => movement.id)).toEqual([seeded.doubtfulOwn.id])

    // And the look-alikes are in GET /api/movements with their readings, but not here.
    expect(listed.get(certainPurchase.id)?.investmentPurchase).toEqual({ certain: true })
    expect(listed.get(settledMaturity.id)?.deposit?.ambiguous).toBe(false)
    expect(listed.get(opening.id)?.deposit?.kind).toBe('opening')
    expect(listed.get(decided.id)?.ownership?.status).toBe('mine')
    const inTheThreeLists = new Set([
      ...body.ownershipDoubtful.map((movement) => movement.id),
      ...body.uncertainPurchases.map((movement) => movement.id),
      ...body.doubtfulDeposits.map((movement) => movement.id),
    ])
    for (const id of [certainPurchase.id, opening.id, settledMaturity.id, decided.id, plain.id]) {
      expect(inTheThreeLists.has(id), `movement ${id}`).toBe(false)
    }
  })

  it('lists only the pending balance mismatches and unparsed rows', async () => {
    const seeded = await seedOneOfEachKind()
    const reviewedMismatch = await app.prisma.importBalanceMismatch.create({
      data: {
        bank: 'bankinter',
        year: '2026',
        fileName: 'extracto-inventado-nomina.xlsx',
        accountId: seeded.accounts.payroll.id,
        bookingDate: day(`${month}-19`),
        check: 'statement-balance',
        computed: '873.42',
        fromFile: '869.05',
        status: 'reviewed',
        reviewedAt: new Date('2026-04-02T10:00:00.000Z'),
      },
    })
    const reviewedRow = await app.prisma.importUnparsedRow.create({
      data: {
        bank: 'bankinter',
        year: '2026',
        fileName: 'extracto-inventado-nomina.xlsx',
        rowNumber: 21,
        reason: 'importe no interpretable',
        status: 'reviewed',
        reviewedAt: new Date('2026-04-02T10:00:00.000Z'),
      },
    })

    const body = await needsAttention()
    const warnings = await app.inject({ method: 'GET', url: '/api/import/warnings' })
    expect(warnings.statusCode).toBe(200)
    const report = warnings.json<ImportWarningsReport>()

    expect(body.balanceMismatches.map((warning) => warning.id)).toEqual([seeded.mismatch.id])
    expect(body.unparsedRows.map((warning) => warning.id)).toEqual([seeded.unparsed.id])
    // Same shape as GET /api/import/warnings.
    expect(body.balanceMismatches[0]).toEqual(
      report.balanceMismatches.find((warning) => warning.id === seeded.mismatch.id),
    )
    expect(body.unparsedRows[0]).toEqual(
      report.unparsedRows.find((warning) => warning.id === seeded.unparsed.id),
    )
    // The reviewed unreadable row is still listed there, marked; not here.
    expect(report.unparsedRows.map((warning) => warning.id)).toContain(reviewedRow.id)
    expect(body.unparsedRows.map((warning) => warning.id)).not.toContain(reviewedRow.id)
    expect(body.balanceMismatches.map((warning) => warning.id)).not.toContain(reviewedMismatch.id)
  })

  it('lists the same groups as GET /api/transfers/ambiguous', async () => {
    const seeded = await seedOneOfEachKind()
    // A second group: one expense and two possible incomes in two accounts.
    const third = await createAccount('bankinter', 'Cuenta inventada compartida')
    await seed(seeded.accounts.payroll.id, {
      type: 'expense',
      amount: '275.40',
      description: 'TRANSFERENCIA INVENTADA',
      date: `${month}-20`,
    })
    await seed(seeded.accounts.savings.id, {
      type: 'income',
      amount: '275.40',
      description: 'TRANSFERENCIA RECIBIDA INVENTADA',
      date: `${month}-21`,
    })
    await seed(third.id, {
      type: 'income',
      amount: '275.40',
      description: 'TRANSFERENCIA RECIBIDA INVENTADA',
      date: `${month}-21`,
    })

    const body = await needsAttention()
    const response = await app.inject({ method: 'GET', url: '/api/transfers/ambiguous' })
    expect(response.statusCode).toBe(200)
    const ambiguous = response.json<AmbiguousTransfersResponse>()

    expect(ambiguous.ambiguousCount).toBe(2)
    expect(body.ambiguousTransfers).toEqual(ambiguous.ambiguous)
    expect(idsOf(body).ambiguousTransfers).toContainEqual(
      [seeded.pair[0].id, seeded.pair[1].id].sort((a, b) => a - b),
    )
  })

  it('lists every gap of GET /api/last-imports naming its account or product', async () => {
    const seeded = await seedOneOfEachKind()
    // A product with a month without photo between two photos.
    const fund = await app.prisma.investmentProduct.create({
      data: { bank: 'trade-republic', name: 'Fondo inventado de prueba', type: 'fund' },
    })
    for (const [date, marketValue] of [
      ['2025-11-28', '1043.26'],
      ['2026-01-30', '1078.91'],
    ] as const) {
      await app.prisma.valuation.create({
        data: { productId: fund.id, date: day(date), invested: '1000.00', marketValue },
      })
    }

    const body = await needsAttention()
    const response = await app.inject({ method: 'GET', url: '/api/last-imports' })
    expect(response.statusCode).toBe(200)
    const lastImports = response.json<LastImportsResponse>()

    const expected = [
      ...lastImports.accounts.flatMap((account) =>
        account.gaps.map((gap) => ({
          accountId: account.accountId,
          productId: null,
          bank: account.bank,
          name: account.alias,
          ...gap,
        })),
      ),
      ...lastImports.products.flatMap((product) =>
        product.gaps.map((gap) => ({
          accountId: null,
          productId: product.productId,
          bank: product.bank,
          name: product.name,
          ...gap,
        })),
      ),
    ]
    expect(expected).toHaveLength(2)
    expect(body.gaps).toEqual(expected)
    expect(body.gaps).toEqual([
      {
        accountId: seeded.accounts.savings.id,
        productId: null,
        bank: 'bankinter',
        name: 'Cuenta inventada de ahorro',
        from: '2025-12-31',
        to: `${month}-10`,
      },
      {
        accountId: null,
        productId: fund.id,
        bank: 'trade-republic',
        name: 'Fondo inventado de prueba',
        from: '2025-12-01',
        to: '2025-12-31',
      },
    ])
    expect(body.total).toBe(8)
  })

  it('answers total 0 and seven empty lists when nothing is pending', async () => {
    // Data that is all resolved or never doubtful: nothing to look at.
    const account = await createAccount('bankinter', 'Cuenta inventada sin dudas')
    await seed(account.id, {
      type: 'expense',
      amount: '38.72',
      description: 'SUPERMERCADO FICTICIO',
      date: `${month}-05`,
    })
    await app.prisma.importUnparsedRow.create({
      data: {
        bank: 'bankinter',
        year: '2026',
        fileName: 'extracto-inventado-revisado.xlsx',
        rowNumber: 8,
        reason: 'fecha no interpretable',
        status: 'reviewed',
        reviewedAt: new Date('2026-04-02T10:00:00.000Z'),
      },
    })

    expect(await needsAttention()).toEqual({
      ownershipDoubtful: [],
      uncertainPurchases: [],
      doubtfulDeposits: [],
      balanceMismatches: [],
      unparsedRows: [],
      ambiguousTransfers: [],
      gaps: [],
      total: 0,
      // Feature 73: nothing is checked.
      checked: { uncertainPurchases: [], doubtfulDeposits: [], gaps: [], total: 0 },
    })
  })

  it('an item resolved with ownershipDecision, a reviewed warning or a manual transfer link no longer appears', async () => {
    const seeded = await seedOneOfEachKind()
    expect((await needsAttention()).total).toBe(7)

    const decision = await app.inject({
      method: 'PATCH',
      url: `/api/movements/${seeded.doubtfulOwn.id}`,
      payload: { ownershipDecision: 'not_mine' },
    })
    expect(decision.statusCode).toBe(200)
    const afterDecision = await needsAttention()
    expect(afterDecision.ownershipDoubtful).toEqual([])
    expect(afterDecision.total).toBe(6)

    const mismatch = await app.inject({
      method: 'PATCH',
      url: `/api/import/warnings/balance-mismatches/${seeded.mismatch.id}`,
      payload: { status: 'reviewed' },
    })
    expect(mismatch.statusCode).toBe(200)
    const row = await app.inject({
      method: 'PATCH',
      url: `/api/import/warnings/unparsed-rows/${seeded.unparsed.id}`,
      payload: { status: 'reviewed' },
    })
    expect(row.statusCode).toBe(200)
    const afterReview = await needsAttention()
    expect(afterReview.balanceMismatches).toEqual([])
    expect(afterReview.unparsedRows).toEqual([])
    expect(afterReview.total).toBe(4)

    const link = await app.inject({
      method: 'POST',
      url: '/api/transfers',
      payload: { movementIds: [seeded.pair[0].id, seeded.pair[1].id] },
    })
    expect(link.statusCode).toBe(201)
    const afterLink = await needsAttention()
    expect(afterLink.ambiguousTransfers).toEqual([])
    expect(afterLink.total).toBe(3)

    // What has no way to be resolved today is still there.
    expect(idsOf(afterLink).uncertainPurchases).toEqual([seeded.uncertainPurchase.id])
    expect(idsOf(afterLink).doubtfulDeposits).toEqual([seeded.doubtfulDeposit.id])
    expect(afterLink.gaps).toHaveLength(1)
  })

  it('an unresolved item still appears days later and after another import', async () => {
    const seeded = await seedOneOfEachKind()
    const first = await needsAttention()
    expect(first.total).toBe(7)

    // Days later: the same read with a calendar eighteen days ahead.
    const later = await readNeedsAttention(app.prisma, {
      matchers: depositMaturityMatchers,
      purchaseMatchers: investmentPurchaseMatchers,
      today: todayInMadridAsDate(new Date(Date.now() + 18 * 86_400_000)),
    })
    expect(idsOf(later)).toEqual(idsOf(first))
    expect(later.gaps).toEqual(first.gaps)
    expect(later.total).toBe(7)

    // Another import in between, with nothing doubtful in it.
    fileCounter += 1
    const iban = syntheticIban()
    const content = Buffer.from(
      [
        `iban;${iban};;;`,
        myinvestorHeaders.join(';'),
        ['22/03/2026', '22/03/2026', 'SUSCRIPCION PREMIUM', '-8,27', 'EUR'].join(';'),
      ].join('\n') + '\n',
      'utf8',
    )
    const result = await importPending({
      client: driveWithPendingFiles('myinvestor', '2026', [
        { name: `extracto-inventado-${Date.now()}-${fileCounter}.csv`, content },
      ]).client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers: bankParsers,
      productParsers,
      depositMaturityMatchers,
      investmentPurchaseMatchers,
    })
    expect(result.importedCount, JSON.stringify(result.files)).toBe(1)

    const afterImport = await needsAttention()
    expect(idsOf(afterImport)).toEqual(idsOf(first))
    expect(afterImport.gaps).toEqual(first.gaps)
    expect(afterImport.total).toBe(7)
    expect(seeded.ownAccountId).toBeGreaterThan(0)
  })

  it('asking for needs-attention writes nothing in the database', async () => {
    await seedOneOfEachKind()

    async function snapshot() {
      const prisma = app.prisma
      return Promise.all([
        prisma.movement.findMany({ orderBy: { id: 'asc' } }),
        prisma.account.findMany({ orderBy: { id: 'asc' } }),
        prisma.importBalanceMismatch.findMany({ orderBy: { id: 'asc' } }),
        prisma.importUnparsedRow.findMany({ orderBy: { id: 'asc' } }),
        prisma.ownAccount.findMany({ orderBy: { id: 'asc' }, include: { texts: true } }),
        prisma.accountHolderName.findMany({ orderBy: { id: 'asc' } }),
        prisma.investmentProduct.findMany({ orderBy: { id: 'asc' } }),
        prisma.valuation.findMany({ orderBy: { id: 'asc' } }),
        prisma.savingsSnapshot.findMany({ orderBy: { id: 'asc' } }),
        prisma.category.findMany({ orderBy: { id: 'asc' } }),
        prisma.categoryRule.findMany({ orderBy: { id: 'asc' } }),
      ])
    }

    const before = await snapshot()
    expect((await needsAttention()).total).toBe(7)
    await needsAttention()
    const after = await snapshot()

    expect(after).toEqual(before)
  })

  it('asking for needs-attention changes none of the three sums', async () => {
    await seedOneOfEachKind()

    async function threeSums() {
      const overview = await app.inject({ method: 'GET', url: `/api/overview?month=${month}` })
      expect(overview.statusCode).toBe(200)
      const byCategory = await app.inject({
        method: 'GET',
        url: `/api/expenses-by-category?month=${month}`,
      })
      expect(byCategory.statusCode).toBe(200)
      const expenses = byCategory.json<ExpensesByCategoryResponse>()
      return {
        movements: (await allMovements()).totals,
        overview: overview.json<OverviewResponse>().period.totals,
        byCategory: {
          amount: expenses.amount,
          ids: [...expenses.fixed.lines, ...expenses.variable.lines]
            .flatMap((line) => line.movements.map((movement) => movement.id))
            .sort((a, b) => a - b),
        },
      }
    }

    const before = await threeSums()
    // One element of each kind is there, so each kind had its chance to touch a sum.
    expect((await needsAttention()).total).toBe(7)
    const afterAsking = await threeSums()
    expect(afterAsking).toEqual(before)

    // An import computes the block twice; with no file, nothing else changes.
    const result = await importPending({
      client: driveWithPendingFiles('myinvestor', '2026', []).client,
      prisma: app.prisma,
      rootFolderId: 'root',
      parsers: bankParsers,
      productParsers,
      depositMaturityMatchers,
      investmentPurchaseMatchers,
    })
    expect(result.needsAttention.pendingTotal).toBe(7)
    expect(result.needsAttention.newCount).toBe(0)
    expect(await threeSums()).toEqual(before)
  })
})
