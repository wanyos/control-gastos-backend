// Feature 73 `needs-attention-checked`: the human can check an element of
// `GET /api/needs-attention` that has no other way to be resolved (an uncertain
// purchase, a doubtful deposit movement, a gap). The checked element leaves its
// list and `total` and goes to the `checked` block; removing the check puts it
// back. What is detected and every sum stay as they were.
//
// 🔒 Everything here is invented (ADR-017, lessons 3 and 5): `syntheticIban()`
// accounts, made-up concepts (`FONDO FICTICIO MIXTO`, `PAPELERIA INVENTADA`…),
// made-up amounts, deposit numbers, product names and notes. The fixed concepts
// (`INTERESES DEP.`) are the bank's own labels. It runs in the throwaway test
// database, never in the human's.
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { syntheticIban } from '../../lib/iban.fixture.js'
import type { ExpensesByCategoryResponse } from '../expenses-by-category/expenses-by-category.types.js'
import type { MovementListResponse } from '../movements/movements.types.js'
import type { OverviewResponse } from '../overview/overview.types.js'
import type {
  NeedsAttentionResponse,
  SerializedNeedsAttentionCheck,
} from './needs-attention.types.js'

/** A closed month in the past: every movement of the fixtures lives in it. */
const month = '2026-03'

function day(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`)
}

describe('checks of GET /api/needs-attention (F73)', () => {
  let app: FastifyInstance
  let daySequence = 1

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  // The worker database is a throwaway one and starts empty for this file
  // (ADR-027): every row a test leaves, of any table it can touch, goes.
  afterEach(async () => {
    const prisma = app.prisma
    await prisma.needsAttentionCheck.deleteMany()
    await prisma.movement.deleteMany()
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
    movement: { type: 'expense' | 'income'; amount: string; description: string; date: string },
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
      },
    })
  }

  /** A live fund with a photo on each date: a gap for every whole month without one. */
  async function createFund(name: string, photos: [string, string][]) {
    const fund = await app.prisma.investmentProduct.create({
      data: { bank: 'trade-republic', name, type: 'fund' },
    })
    for (const [date, marketValue] of photos) {
      await app.prisma.valuation.create({
        data: { productId: fund.id, date: day(date), invested: '1500.00', marketValue },
      })
    }
    return fund
  }

  /**
   * One uncertain purchase, one doubtful deposit movement and a fund with two
   * gaps (February, and April to May of 2026).
   */
  async function seedCheckable() {
    const broker = await createAccount('myinvestor', 'Cuenta inventada de inversion')
    const uncertainPurchase = await seed(broker.id, {
      type: 'expense',
      amount: '418.36',
      description: 'FONDO FICTICIO MIXTO',
      date: `${month}-05`,
    })
    const doubtfulDeposit = await seed(broker.id, {
      type: 'income',
      amount: '3127.64',
      description: 'INTERESES DEP.: 586201',
      date: `${month}-08`,
    })
    const fund = await createFund('Fondo inventado de comprobacion', [
      ['2026-01-30', '1531.48'],
      ['2026-03-31', '1546.92'],
      ['2026-06-30', '1559.17'],
    ])
    return { broker, uncertainPurchase, doubtfulDeposit, fund }
  }

  const februaryGap = { from: '2026-02-01', to: '2026-02-28' }
  const aprilToMayGap = { from: '2026-04-01', to: '2026-05-31' }

  async function needsAttention(): Promise<NeedsAttentionResponse> {
    const response = await app.inject({ method: 'GET', url: '/api/needs-attention' })
    expect(response.statusCode).toBe(200)
    return response.json()
  }

  function postCheck(payload: object) {
    return app.inject({ method: 'POST', url: '/api/needs-attention/checks', payload })
  }

  async function check(payload: object): Promise<SerializedNeedsAttentionCheck> {
    const response = await postCheck(payload)
    expect(response.statusCode, response.body).toBe(201)
    return response.json()
  }

  it('checking an uncertain purchase takes it out of the lists and lowers total by one', async () => {
    const seeded = await seedCheckable()
    const before = await needsAttention()
    expect(before.uncertainPurchases.map((movement) => movement.id)).toEqual([
      seeded.uncertainPurchase.id,
    ])
    expect(before.checked.total).toBe(0)

    const response = await postCheck({
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
    })

    expect(response.statusCode).toBe(201)
    const created = response.json<SerializedNeedsAttentionCheck>()
    expect(created).toEqual({
      id: expect.any(Number),
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
      accountId: null,
      productId: null,
      from: null,
      to: null,
      note: null,
      checkedAt: expect.any(String),
    })
    expect(new Date(created.checkedAt).toISOString()).toBe(created.checkedAt)

    const after = await needsAttention()
    expect(after.uncertainPurchases).toEqual([])
    expect(after.total).toBe(before.total - 1)
    // Same shape as in the pending list, plus `check`.
    expect(after.checked.uncertainPurchases).toEqual([
      {
        ...before.uncertainPurchases[0],
        check: { id: created.id, note: null, checkedAt: created.checkedAt },
      },
    ])
    expect(after.checked.total).toBe(1)
    // The other lists do not move.
    expect(after.doubtfulDeposits).toEqual(before.doubtfulDeposits)
    expect(after.gaps).toEqual(before.gaps)
  })

  it('checking a doubtful deposit movement takes it out of the lists and lowers total by one', async () => {
    const seeded = await seedCheckable()
    const before = await needsAttention()
    expect(before.doubtfulDeposits.map((movement) => movement.id)).toEqual([
      seeded.doubtfulDeposit.id,
    ])

    const created = await check({
      list: 'doubtfulDeposits',
      movementId: seeded.doubtfulDeposit.id,
    })
    expect(created.list).toBe('doubtfulDeposits')
    expect(created.movementId).toBe(seeded.doubtfulDeposit.id)

    const after = await needsAttention()
    expect(after.doubtfulDeposits).toEqual([])
    expect(after.total).toBe(before.total - 1)
    expect(after.checked.doubtfulDeposits).toEqual([
      {
        ...before.doubtfulDeposits[0],
        check: { id: created.id, note: null, checkedAt: created.checkedAt },
      },
    ])
    expect(after.checked.total).toBe(1)
    expect(after.uncertainPurchases).toEqual(before.uncertainPurchases)
  })

  it('checking a month without data of a product takes it out of gaps and lowers total by one', async () => {
    const seeded = await seedCheckable()
    const before = await needsAttention()
    const fundGaps = before.gaps.filter((gap) => gap.productId === seeded.fund.id)
    expect(fundGaps.map(({ from, to }) => ({ from, to }))).toEqual([februaryGap, aprilToMayGap])

    const created = await check({ list: 'gaps', productId: seeded.fund.id, ...februaryGap })
    expect(created).toEqual({
      id: expect.any(Number),
      list: 'gaps',
      movementId: null,
      accountId: null,
      productId: seeded.fund.id,
      from: februaryGap.from,
      to: februaryGap.to,
      note: null,
      checkedAt: expect.any(String),
    })

    const after = await needsAttention()
    expect(after.total).toBe(before.total - 1)
    expect(after.gaps).toEqual(before.gaps.filter((gap) => gap.from !== februaryGap.from))
    expect(after.checked.gaps).toEqual([
      {
        ...fundGaps[0],
        check: { id: created.id, note: null, checkedAt: created.checkedAt },
      },
    ])
    expect(after.checked.total).toBe(1)
  })

  it('checking a gap between two imports of an account takes it out of gaps and lowers total by one', async () => {
    const seeded = await seedCheckable()
    // Two imports of a savings account more than 31 days apart: the account gap
    // goes from the day after the first movement to the day before the second.
    const savings = await createAccount('bankinter', 'Cuenta inventada de ahorro')
    for (const [date, amount, description, createdAt] of [
      ['2025-12-29', '57.13', 'INTERES FICTICIO DICIEMBRE', '2026-01-03T10:42:00.000Z'],
      [`${month}-09`, '64.28', 'INTERES FICTICIO MARZO', '2026-03-12T18:07:00.000Z'],
    ] as const) {
      await app.prisma.movement.create({
        data: {
          accountId: savings.id,
          type: 'income',
          amount,
          description,
          bookingDate: day(date),
          valueDate: day(date),
          daySequence: daySequence++,
          createdAt: new Date(createdAt),
        },
      })
    }
    const accountGap = { from: '2025-12-30', to: `${month}-08` }

    const before = await needsAttention()
    const savingsGaps = before.gaps.filter((gap) => gap.accountId === savings.id)
    expect(savingsGaps).toEqual([
      {
        accountId: savings.id,
        productId: null,
        bank: 'bankinter',
        name: 'Cuenta inventada de ahorro',
        ...accountGap,
      },
    ])

    const response = await postCheck({ list: 'gaps', accountId: savings.id, ...accountGap })
    expect(response.statusCode, response.body).toBe(201)
    const created = response.json<SerializedNeedsAttentionCheck>()
    expect(created).toEqual({
      id: expect.any(Number),
      list: 'gaps',
      movementId: null,
      accountId: savings.id,
      productId: null,
      from: accountGap.from,
      to: accountGap.to,
      note: null,
      checkedAt: expect.any(String),
    })
    const stored = await app.prisma.needsAttentionCheck.findUniqueOrThrow({
      where: { id: created.id },
    })
    expect(stored).toMatchObject({ accountId: savings.id, productId: null, movementId: null })

    const after = await needsAttention()
    expect(after.total).toBe(before.total - 1)
    expect(after.gaps).toEqual(before.gaps.filter((gap) => gap.accountId !== savings.id))
    // The two gaps of the fund are still pending.
    expect(
      after.gaps
        .filter((gap) => gap.productId === seeded.fund.id)
        .map(({ from, to }) => ({ from, to })),
    ).toEqual([februaryGap, aprilToMayGap])
    expect(after.checked.gaps).toEqual([
      {
        ...savingsGaps[0],
        check: { id: created.id, note: null, checkedAt: created.checkedAt },
      },
    ])
    expect(after.checked.total).toBe(1)

    // The same gap again is a conflict: the unique key of an account gap holds.
    const again = await postCheck({ list: 'gaps', accountId: savings.id, ...accountGap })
    expect(again.statusCode).toBe(409)
    expect(again.json()).toMatchObject({ code: 'CONFLICT' })
    expect(await app.prisma.needsAttentionCheck.count()).toBe(1)
  })

  it('a check of a gap does not cover a gap of the same product with other ends', async () => {
    const seeded = await seedCheckable()
    await check({ list: 'gaps', productId: seeded.fund.id, ...februaryGap })

    // The other gap of the same product is still pending.
    const afterCheck = await needsAttention()
    expect(
      afterCheck.gaps
        .filter((gap) => gap.productId === seeded.fund.id)
        .map(({ from, to }) => ({ from, to })),
    ).toEqual([aprilToMayGap])

    // A photo in the middle of April to May splits nothing checked: the gap that
    // is left (May) has other ends than any check, so it is pending.
    await check({ list: 'gaps', productId: seeded.fund.id, ...aprilToMayGap })
    expect((await needsAttention()).gaps.filter((gap) => gap.productId === seeded.fund.id)).toEqual(
      [],
    )
    await app.prisma.valuation.create({
      data: {
        productId: seeded.fund.id,
        date: day('2026-04-30'),
        invested: '1500.00',
        marketValue: '1552.06',
      },
    })

    const afterPhoto = await needsAttention()
    expect(
      afterPhoto.gaps
        .filter((gap) => gap.productId === seeded.fund.id)
        .map(({ from, to }) => ({ from, to })),
    ).toEqual([{ from: '2026-05-01', to: '2026-05-31' }])
    expect(afterPhoto.checked.gaps.map(({ from, to }) => ({ from, to }))).toEqual([februaryGap])
    expect(afterPhoto.checked.total).toBe(1)
  })

  it('removing the check puts the element back as pending', async () => {
    const seeded = await seedCheckable()
    const before = await needsAttention()
    const purchase = await check({
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
    })
    const gap = await check({ list: 'gaps', productId: seeded.fund.id, ...februaryGap })
    expect((await needsAttention()).total).toBe(before.total - 2)

    for (const id of [purchase.id, gap.id]) {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/needs-attention/checks/${id}`,
      })
      expect(response.statusCode).toBe(204)
      expect(response.body).toBe('')
    }

    const after = await needsAttention()
    expect(after.uncertainPurchases).toEqual(before.uncertainPurchases)
    expect(after.gaps).toEqual(before.gaps)
    expect(after.total).toBe(before.total)
    expect(after.checked).toEqual({
      uncertainPurchases: [],
      doubtfulDeposits: [],
      gaps: [],
      total: 0,
    })
    expect(await app.prisma.needsAttentionCheck.count()).toBe(0)
  })

  it('answers 404 NOT_FOUND when removing a check that does not exist', async () => {
    const seeded = await seedCheckable()
    const created = await check({
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
    })
    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/needs-attention/checks/${created.id}`,
    })
    expect(removed.statusCode).toBe(204)

    for (const id of [created.id, created.id + 7341]) {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/needs-attention/checks/${id}`,
      })
      expect(response.statusCode).toBe(404)
      expect(response.json()).toMatchObject({ code: 'NOT_FOUND' })
    }
  })

  it('answers 400 VALIDATION_ERROR for a list that has its own way to be resolved', async () => {
    const seeded = await seedCheckable()
    const before = await needsAttention()

    const bodies: object[] = [
      // The four lists with their own way to be resolved, and an invented one.
      { list: 'ownershipDoubtful', movementId: seeded.uncertainPurchase.id },
      { list: 'balanceMismatches', movementId: seeded.uncertainPurchase.id },
      { list: 'unparsedRows', movementId: seeded.uncertainPurchase.id },
      { list: 'ambiguousTransfers', movementId: seeded.uncertainPurchase.id },
      { list: 'inventedList', movementId: seeded.uncertainPurchase.id },
      // A gap with a movementId, and one with both owners.
      {
        list: 'gaps',
        productId: seeded.fund.id,
        movementId: seeded.uncertainPurchase.id,
        ...februaryGap,
      },
      { list: 'gaps', accountId: seeded.broker.id, productId: seeded.fund.id, ...februaryGap },
      // Missing what identifies the element, or carrying what does not belong.
      { list: 'gaps', productId: seeded.fund.id, from: februaryGap.from },
      { list: 'gaps', ...februaryGap },
      { list: 'uncertainPurchases' },
      { list: 'doubtfulDeposits', movementId: seeded.doubtfulDeposit.id, ...februaryGap },
      { list: 'uncertainPurchases', movementId: seeded.uncertainPurchase.id, reason: 'otra' },
      { list: 'gaps', productId: seeded.fund.id, from: '2026-02-31', to: februaryGap.to },
      { movementId: seeded.uncertainPurchase.id },
    ]

    for (const body of bodies) {
      const response = await postCheck(body)
      expect(response.statusCode, JSON.stringify(body)).toBe(400)
      expect(response.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
    }

    expect(await app.prisma.needsAttentionCheck.count()).toBe(0)
    expect(await needsAttention()).toEqual(before)
  })

  it('answers 404 NOT_FOUND when the element is not pending now', async () => {
    const seeded = await seedCheckable()
    const plain = await seed(seeded.broker.id, {
      type: 'expense',
      amount: '36.74',
      description: 'PAPELERIA INVENTADA',
      date: `${month}-17`,
    })
    const certainPurchase = await seed(seeded.broker.id, {
      type: 'expense',
      amount: '274.19',
      description: 'ETC FICTICIO PLATA @ 3',
      date: `${month}-18`,
    })

    const bodies: object[] = [
      // Movements that are not uncertain purchases.
      { list: 'uncertainPurchases', movementId: certainPurchase.id },
      { list: 'uncertainPurchases', movementId: seeded.doubtfulDeposit.id },
      { list: 'uncertainPurchases', movementId: certainPurchase.id + 9182 },
      // A movement that is not a doubtful deposit movement.
      { list: 'doubtfulDeposits', movementId: plain.id },
      // Gaps with ends that do not exist, or of another owner.
      { list: 'gaps', productId: seeded.fund.id, from: '2026-04-01', to: '2026-04-30' },
      { list: 'gaps', productId: seeded.fund.id, from: '2026-02-01', to: '2026-05-31' },
      { list: 'gaps', accountId: seeded.broker.id, ...februaryGap },
    ]

    for (const body of bodies) {
      const response = await postCheck(body)
      expect(response.statusCode, JSON.stringify(body)).toBe(404)
      expect(response.json()).toMatchObject({ code: 'NOT_FOUND' })
    }
    expect(await app.prisma.needsAttentionCheck.count()).toBe(0)
  })

  it('answers 409 CONFLICT when the element is already checked and keeps the first check', async () => {
    const seeded = await seedCheckable()
    const first = await check({
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
      note: 'Mirada con el contrato del fondo',
    })
    const firstGap = await check({
      list: 'gaps',
      productId: seeded.fund.id,
      ...februaryGap,
      note: 'El banco no mando la foto de ese mes',
    })

    for (const body of [
      {
        list: 'uncertainPurchases',
        movementId: seeded.uncertainPurchase.id,
        note: 'Otra nota distinta',
      },
      { list: 'gaps', productId: seeded.fund.id, ...februaryGap, note: null },
    ]) {
      const response = await postCheck(body)
      expect(response.statusCode, JSON.stringify(body)).toBe(409)
      expect(response.json()).toMatchObject({ code: 'CONFLICT' })
    }

    const stored = await app.prisma.needsAttentionCheck.findMany({ orderBy: { id: 'asc' } })
    expect(stored.map((row) => [row.id, row.note, row.checkedAt.toISOString()])).toEqual([
      [first.id, first.note, first.checkedAt],
      [firstGap.id, firstGap.note, firstGap.checkedAt],
    ])
    const after = await needsAttention()
    expect(after.checked.uncertainPurchases[0]?.check).toEqual({
      id: first.id,
      note: 'Mirada con el contrato del fondo',
      checkedAt: first.checkedAt,
    })
  })

  it('keeps an optional note and rejects one longer than 500 characters', async () => {
    const seeded = await seedCheckable()

    const tooLong = await postCheck({
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
      note: 'n'.repeat(501),
    })
    expect(tooLong.statusCode).toBe(400)
    expect(tooLong.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await app.prisma.needsAttentionCheck.count()).toBe(0)

    const longest = `Comprobado a mano. ${'x'.repeat(481)}`
    expect(longest).toHaveLength(500)
    const withNote = await check({
      list: 'uncertainPurchases',
      movementId: seeded.uncertainPurchase.id,
      note: longest,
    })
    expect(withNote.note).toBe(longest)

    const withNull = await check({
      list: 'doubtfulDeposits',
      movementId: seeded.doubtfulDeposit.id,
      note: null,
    })
    expect(withNull.note).toBeNull()

    const withoutNote = await check({ list: 'gaps', productId: seeded.fund.id, ...februaryGap })
    expect(withoutNote.note).toBeNull()

    const body = await needsAttention()
    expect(body.checked.uncertainPurchases[0]?.check.note).toBe(longest)
    expect(body.checked.doubtfulDeposits[0]?.check.note).toBeNull()
    expect(body.checked.gaps[0]?.check.note).toBeNull()
    expect(body.checked.total).toBe(3)
  })

  it('a check whose element stops being detected shows up nowhere and counts in no total', async () => {
    const seeded = await seedCheckable()
    const savings = await createAccount('bankinter', 'Cuenta inventada de destino')
    const incoming = await seed(savings.id, {
      type: 'income',
      amount: '418.36',
      description: 'ABONO FICTICIO DESDE INVERSION',
      date: `${month}-06`,
    })
    await check({ list: 'uncertainPurchases', movementId: seeded.uncertainPurchase.id })
    expect((await needsAttention()).checked.total).toBe(1)

    // Linked as a transfer, the movement is no longer a purchase at all.
    const link = await app.inject({
      method: 'POST',
      url: '/api/transfers',
      payload: { movementIds: [seeded.uncertainPurchase.id, incoming.id] },
    })
    expect(link.statusCode).toBe(201)

    const after = await needsAttention()
    expect(after.uncertainPurchases).toEqual([])
    expect(after.checked).toEqual({
      uncertainPurchases: [],
      doubtfulDeposits: [],
      gaps: [],
      total: 0,
    })
    // Pending: the doubtful deposit movement and the two gaps. The linked pair
    // left ambiguousTransfers too, and the check counts nowhere.
    expect(after.ambiguousTransfers).toEqual([])
    expect(after.doubtfulDeposits.map((movement) => movement.id)).toEqual([
      seeded.doubtfulDeposit.id,
    ])
    expect(after.gaps).toHaveLength(2)
    expect(after.total).toBe(3)
    // The read deletes nothing: the import is what removes it (R12).
    expect(await app.prisma.needsAttentionCheck.count()).toBe(1)
  })

  it('checking and unchecking changes none of the three sums', async () => {
    await seedCheckable()
    // Something counted in every sum, next to what gets checked.
    const payroll = await createAccount('bankinter', 'Cuenta inventada de nomina')
    await seed(payroll.id, {
      type: 'expense',
      amount: '63.48',
      description: 'FERRETERIA FICTICIA',
      date: `${month}-12`,
    })
    await seed(payroll.id, {
      type: 'income',
      amount: '1847.29',
      description: 'NOMINA EMPRESA INVENTADA',
      date: `${month}-01`,
    })

    async function threeSums() {
      const movements = await app.inject({ method: 'GET', url: '/api/movements?pageSize=200' })
      expect(movements.statusCode).toBe(200)
      const overview = await app.inject({ method: 'GET', url: `/api/overview?month=${month}` })
      expect(overview.statusCode).toBe(200)
      const byCategory = await app.inject({
        method: 'GET',
        url: `/api/expenses-by-category?month=${month}`,
      })
      expect(byCategory.statusCode).toBe(200)
      const expenses = byCategory.json<ExpensesByCategoryResponse>()
      return {
        movements: movements.json<MovementListResponse>().totals,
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
    const pending = await needsAttention()
    const created = [
      await check({ list: 'uncertainPurchases', movementId: pending.uncertainPurchases[0]?.id }),
      await check({ list: 'doubtfulDeposits', movementId: pending.doubtfulDeposits[0]?.id }),
      await check({ list: 'gaps', productId: pending.gaps[0]?.productId, ...februaryGap }),
    ]
    expect((await needsAttention()).checked.total).toBe(3)
    expect(await threeSums()).toEqual(before)

    for (const { id } of created) {
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/needs-attention/checks/${id}`,
      })
      expect(response.statusCode).toBe(204)
    }
    expect((await needsAttention()).checked.total).toBe(0)
    expect(await threeSums()).toEqual(before)
  })
})
