// Feature 74 `categorize-similar`: `GET /api/movements/:id/similar` says which
// other movements contain the text of one, and asking writes nothing. The last
// two tests chain the query to the `PATCH /api/movements` that already exists,
// so the whole flow (ask, choose some, change them) is covered.
//
// Every description, account and amount here is invented. Each test builds its
// descriptions around a fresh random word of letters only, so its rows are the
// only ones in the database that contain its text: the lists are compared
// exactly, without depending on what other test files leave behind.
import { randomUUID } from 'node:crypto'

import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { syntheticIban } from '../../lib/iban.fixture.js'
import type { RuleSuggestion } from '../category-rules/category-rules.types.js'
import type { ExpensesByCategoryResponse } from '../expenses-by-category/expenses-by-category.types.js'
import type { OverviewResponse } from '../overview/overview.types.js'
import type { MovementListResponse, SimilarMovements } from './movements.types.js'

describe('GET /api/movements/:id/similar — the other movements of the same text (feature 74)', () => {
  let app: FastifyInstance
  const createdAccountIds: number[] = []
  const createdCategoryIds: number[] = []

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })

  afterEach(async () => {
    if (createdAccountIds.length > 0) {
      await app.prisma.movement.deleteMany({ where: { accountId: { in: createdAccountIds } } })
      await app.prisma.account.deleteMany({ where: { id: { in: createdAccountIds } } })
      createdAccountIds.length = 0
    }
    if (createdCategoryIds.length > 0) {
      await app.prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } })
      createdCategoryIds.length = 0
    }
  })

  afterAll(async () => {
    await app.close()
  })

  /** Eight random lowercase letters: no digit, so `proposedMatchText` keeps it. */
  function randomWord(): string {
    return Array.from({ length: 8 }, () =>
      String.fromCharCode(97 + Math.floor(Math.random() * 26)),
    ).join('')
  }

  async function createAccount(alias = 'Test account') {
    const account = await app.prisma.account.create({
      data: { iban: syntheticIban(), bank: 'bankinter', alias },
    })
    createdAccountIds.push(account.id)
    return account
  }

  async function createCategory(name: string, kind: 'expense' | 'income' = 'expense') {
    const category = await app.prisma.category.create({
      data: { name: `${name}-${randomWord()}`, kind },
    })
    createdCategoryIds.push(category.id)
    return category
  }

  async function seedMovement(
    accountId: number,
    description: string,
    overrides: {
      type?: 'expense' | 'income' | 'neutral'
      amount?: string
      bookingDate?: string
      daySequence?: number | null
      categoryId?: number
      categorySource?: 'manual' | 'rule' | 'closing'
      status?: 'confirmed' | 'pending_review'
      excludedFromTotals?: boolean
      transferId?: string
    } = {},
  ) {
    const bookingDate = new Date(`${overrides.bookingDate ?? '2026-07-14'}T00:00:00.000Z`)
    return app.prisma.movement.create({
      data: {
        accountId,
        type: overrides.type ?? 'expense',
        amount: overrides.amount ?? '7.45',
        description,
        bookingDate,
        valueDate: bookingDate,
        daySequence: overrides.daySequence === undefined ? 1 : overrides.daySequence,
        categoryId: overrides.categoryId ?? null,
        categorySource: overrides.categorySource ?? null,
        status: overrides.status ?? 'pending_review',
        excludedFromTotals: overrides.excludedFromTotals ?? false,
        transferId: overrides.transferId ?? null,
      },
    })
  }

  function askSimilar(id: number | string) {
    return app.inject({ method: 'GET', url: `/api/movements/${id}/similar` })
  }

  it('lists the other movements of the same type that contain the text of the movement', async () => {
    const word = randomWord().toUpperCase()
    const first = await createAccount('First account')
    const second = await createAccount('Second account')
    const generic = await createCategory('Generic')
    const stationery = await createCategory('Stationery')

    const asked = await seedMovement(first.id, `RECIBO /${word} PAPELERIA TDA 0417`, {
      daySequence: 1,
    })
    const manual = await seedMovement(first.id, `${word} PAPELERIA TDA 2291 MADRID`, {
      daySequence: 2,
      categoryId: stationery.id,
      categorySource: 'manual',
    })
    const byRule = await seedMovement(second.id, `Compra ${word} Papelería Tda 0388`, {
      daySequence: 1,
      categoryId: stationery.id,
      categorySource: 'rule',
    })
    const closing = await seedMovement(second.id, `${word} PAPELERIA TDA 0417`, {
      daySequence: 2,
      categoryId: generic.id,
      categorySource: 'closing',
    })
    const uncategorized = await seedMovement(first.id, `${word} PAPELERIA TDA 0902`, {
      daySequence: 3,
    })
    const confirmed = await seedMovement(second.id, `${word} PAPELERIA TDA 0417`, {
      daySequence: 3,
      categoryId: stationery.id,
      categorySource: 'manual',
      status: 'confirmed',
    })
    const notCounted = await seedMovement(first.id, `${word} PAPELERIA TDA 1150`, {
      daySequence: 4,
      excludedFromTotals: true,
    })
    // A transfer between both accounts: its two legs share a `transferId`, as
    // the transfer detection writes it. The expense leg has the text and is
    // listed; the income leg is of another type. `afterEach` deletes both with
    // their accounts.
    const transferId = randomUUID()
    const transferLeg = await seedMovement(first.id, `${word} PAPELERIA TDA 0631`, {
      amount: '38.20',
      daySequence: 6,
      transferId,
    })
    await seedMovement(second.id, `${word} PAPELERIA TDA 0631`, {
      type: 'income',
      amount: '38.20',
      daySequence: 5,
      transferId,
    })
    // Out: an income with the same text, and one that only shares a word.
    await seedMovement(first.id, `${word} PAPELERIA TDA 0417 DEVOLUCION`, {
      type: 'income',
      daySequence: 5,
    })
    await seedMovement(second.id, `${word} LIBRERIA TDA 0417`, { daySequence: 4 })

    const response = await askSimilar(asked.id)

    expect(response.statusCode).toBe(200)
    const body = response.json<SimilarMovements>()
    expect(body.movementId).toBe(asked.id)
    expect(body.matchText).toBe(`${word.toLowerCase()} papeleria tda`)
    const listedIds = body.movements.map((movement) => movement.movementId).sort((a, b) => a - b)
    expect(listedIds).toEqual(
      [
        manual.id,
        byRule.id,
        closing.id,
        uncategorized.id,
        confirmed.id,
        notCounted.id,
        transferLeg.id,
      ].sort((a, b) => a - b),
    )
    expect(listedIds).not.toContain(asked.id)
    // Of both accounts.
    expect(new Set(body.movements.map((movement) => movement.accountId))).toEqual(
      new Set([first.id, second.id]),
    )
  })

  it('each listed movement says its category and where it came from', async () => {
    const word = randomWord().toUpperCase()
    const account = await createAccount()
    const stationery = await createCategory('Stationery')

    const asked = await seedMovement(account.id, `${word} PAPELERIA TDA 0417`, {
      bookingDate: '2026-07-14',
      daySequence: 1,
    })
    const manual = await seedMovement(account.id, `${word} Papelería Tda 0388`, {
      amount: '12.9',
      bookingDate: '2026-06-03',
      daySequence: 2,
      categoryId: stationery.id,
      categorySource: 'manual',
    })
    const uncategorized = await seedMovement(account.id, `${word} PAPELERIA TDA 0902`, {
      amount: '4',
      bookingDate: '2026-05-21',
      daySequence: 1,
    })

    const response = await askSimilar(asked.id)

    expect(response.statusCode).toBe(200)
    expect(response.json<SimilarMovements>().movements).toEqual([
      {
        movementId: manual.id,
        accountId: account.id,
        description: `${word} Papelería Tda 0388`,
        bookingDate: '2026-06-03',
        amount: '12.90',
        categoryId: stationery.id,
        categoryName: stationery.name,
        categorySource: 'manual',
      },
      {
        movementId: uncategorized.id,
        accountId: account.id,
        description: `${word} PAPELERIA TDA 0902`,
        bookingDate: '2026-05-21',
        amount: '4.00',
        categoryId: null,
        categoryName: null,
        categorySource: null,
      },
    ])
  })

  it('lists every match in the order of GET /api/movements', async () => {
    const word = randomWord().toUpperCase()
    const account = await createAccount()
    const asked = await seedMovement(account.id, `${word} PAPELERIA TDA 0417`, {
      bookingDate: '2026-07-31',
      daySequence: 1,
    })
    // 205 matches over ten days; every fifth one without a position in its day,
    // and the positions repeat inside a day so the id has to break the ties.
    const days = Array.from({ length: 10 }, (_, index) => `2026-07-${String(index + 10)}`)
    await app.prisma.movement.createMany({
      data: Array.from({ length: 205 }, (_, index) => {
        const bookingDate = new Date(`${days[index % days.length]}T00:00:00.000Z`)
        return {
          accountId: account.id,
          type: 'expense' as const,
          amount: '3.15',
          description: `${word} PAPELERIA TDA ${String(1000 + index)}`,
          bookingDate,
          valueDate: bookingDate,
          daySequence: index % 5 === 0 ? null : index % 3,
        }
      }),
    })

    const response = await askSimilar(asked.id)

    expect(response.statusCode).toBe(200)
    const listed = response
      .json<SimilarMovements>()
      .movements.map((movement) => movement.movementId)
    expect(listed).toHaveLength(205)

    const pages = await Promise.all(
      [1, 2].map((page) =>
        app.inject({
          method: 'GET',
          url: `/api/movements?accountId=${account.id}&pageSize=200&page=${page}`,
        }),
      ),
    )
    const listingOrder = pages
      .flatMap((page) => page.json<MovementListResponse>().movements.map((movement) => movement.id))
      .filter((id) => id !== asked.id)
    expect(listingOrder).toHaveLength(205)
    expect(listed).toEqual(listingOrder)
  })

  it('answers an empty list when no other movement contains the text', async () => {
    const word = randomWord().toUpperCase()
    const account = await createAccount()
    const asked = await seedMovement(account.id, `${word} PAPELERIA TDA 0417`)
    // Shares the first word only, and an income with the whole text.
    await seedMovement(account.id, `${word} LIBRERIA TDA 0417`, { daySequence: 2 })
    await seedMovement(account.id, `${word} PAPELERIA TDA 0417`, {
      type: 'income',
      daySequence: 3,
    })

    const response = await askSimilar(asked.id)

    expect(response.statusCode).toBe(200)
    expect(response.json<SimilarMovements>()).toEqual({
      movementId: asked.id,
      matchText: `${word.toLowerCase()} papeleria tda`,
      movements: [],
    })
  })

  it('answers no text and an empty list for a neutral movement or one without text', async () => {
    const word = randomWord().toUpperCase()
    const account = await createAccount()
    // A neutral one whose description would give a text, with another neutral
    // and an expense that contain it.
    const neutral = await seedMovement(account.id, `TRASPASO ${word} AHORRO`, {
      type: 'neutral',
      daySequence: 1,
    })
    await seedMovement(account.id, `TRASPASO ${word} AHORRO`, { type: 'neutral', daySequence: 2 })
    await seedMovement(account.id, `TRASPASO ${word} AHORRO`, { daySequence: 3 })
    // Every word carries a digit.
    const onlyNumbers = await seedMovement(account.id, 'PAGO0917 REF4471X 0042', {
      daySequence: 4,
    })
    // The text is `bar`, under five characters; other movements contain it.
    const tooShort = await seedMovement(account.id, `BAR 0815 ${word}`, { daySequence: 5 })
    await seedMovement(account.id, `BAR 0815 ${word}`, { daySequence: 6 })

    for (const movement of [neutral, onlyNumbers, tooShort]) {
      const response = await askSimilar(movement.id)

      expect(response.statusCode).toBe(200)
      expect(response.json<SimilarMovements>()).toEqual({
        movementId: movement.id,
        matchText: null,
        movements: [],
      })
    }
  })

  it('answers 404 NOT_FOUND for a movement that does not exist', async () => {
    const response = await askSimilar(99999999)

    expect(response.statusCode).toBe(404)
    expect(response.json<{ code: string }>().code).toBe('NOT_FOUND')
  })

  it('answers 400 VALIDATION_ERROR for an id that is not a positive integer', async () => {
    for (const id of ['0', '-1', 'abc']) {
      const response = await askSimilar(id)

      expect(response.statusCode, `id ${id}`).toBe(400)
      expect(response.json<{ code: string }>().code, `id ${id}`).toBe('VALIDATION_ERROR')
    }
  })

  it('asking writes nothing', async () => {
    const word = randomWord().toUpperCase()
    const account = await createAccount()
    const generic = await createCategory('Generic')
    const stationery = await createCategory('Stationery')
    const asked = await seedMovement(account.id, `${word} PAPELERIA TDA 0417`, { daySequence: 1 })
    await seedMovement(account.id, `${word} PAPELERIA TDA 2291`, {
      daySequence: 2,
      categoryId: stationery.id,
      categorySource: 'manual',
    })
    await seedMovement(account.id, `${word} PAPELERIA TDA 0388`, {
      daySequence: 3,
      categoryId: generic.id,
      categorySource: 'closing',
    })
    await seedMovement(account.id, `${word} PAPELERIA TDA 0902`, { daySequence: 4 })

    const snapshot = async () => ({
      movements: await app.prisma.movement.findMany({
        where: { accountId: account.id },
        select: { id: true, updatedAt: true, categoryId: true, categorySource: true },
        orderBy: { id: 'asc' },
      }),
      rules: await app.prisma.categoryRule.count(),
      categories: await app.prisma.category.count(),
    })
    const before = await snapshot()

    const response = await askSimilar(asked.id)

    expect(response.statusCode).toBe(200)
    expect(response.json<SimilarMovements>().movements).toHaveLength(3)
    expect(await snapshot()).toEqual(before)
  })

  it('gives the same text and movements as the rule suggestion it belongs to', async () => {
    const word = randomWord().toUpperCase()
    const account = await createAccount()
    const generic = await createCategory('Generic')
    const closing = []
    for (const [index, shop] of ['1123', '5590', '0071'].entries()) {
      closing.push(
        await seedMovement(account.id, `${word} DROGUERIA ${shop}`, {
          daySequence: index + 1,
          categoryId: generic.id,
          categorySource: 'closing',
          status: 'confirmed',
        }),
      )
    }
    const [asked, ...others] = closing
    if (asked === undefined) throw new Error('fixture without movements')

    const suggestionsResponse = await app.inject({
      method: 'GET',
      url: '/api/category-rules/suggestions',
    })
    expect(suggestionsResponse.statusCode).toBe(200)
    const suggestion = suggestionsResponse
      .json<RuleSuggestion[]>()
      .find((candidate) => candidate.movements.some((movement) => movement.movementId === asked.id))
    expect(suggestion, 'no rule suggestion takes the fixture').toBeDefined()

    const response = await askSimilar(asked.id)

    expect(response.statusCode).toBe(200)
    const body = response.json<SimilarMovements>()
    expect(body.matchText).toBe(suggestion?.matchText)
    const sortIds = (ids: number[]) => [...ids].sort((a, b) => a - b)
    const suggestedOthers = (suggestion?.movements ?? [])
      .map((movement) => movement.movementId)
      .filter((id) => id !== asked.id)
    expect(sortIds(suggestedOthers)).toEqual(sortIds(others.map((movement) => movement.id)))
    const listed = body.movements.map((movement) => movement.movementId)
    for (const id of suggestedOthers) expect(listed).toContain(id)
  })

  describe('then changing the chosen ones with PATCH /api/movements', () => {
    async function seedFlow() {
      const word = randomWord().toUpperCase()
      const account = await createAccount()
      const generic = await createCategory('Generic')
      const stationery = await createCategory('Stationery')
      const office = await createCategory('Office')
      const asked = await seedMovement(account.id, `${word} PAPELERIA TDA 0417`, {
        amount: '7.45',
        daySequence: 1,
      })
      const listed = [
        await seedMovement(account.id, `${word} PAPELERIA TDA 2291`, {
          amount: '12.9',
          daySequence: 2,
          categoryId: stationery.id,
          categorySource: 'manual',
        }),
        await seedMovement(account.id, `${word} PAPELERIA TDA 0388`, {
          amount: '4.35',
          daySequence: 3,
          categoryId: generic.id,
          categorySource: 'closing',
        }),
        await seedMovement(account.id, `${word} PAPELERIA TDA 0902`, {
          amount: '9.80',
          daySequence: 4,
        }),
        await seedMovement(account.id, `${word} PAPELERIA TDA 1150`, {
          amount: '2.65',
          daySequence: 5,
          categoryId: stationery.id,
          categorySource: 'rule',
        }),
      ]
      return { account, office, asked, listed }
    }

    function bulkPatch(ids: number[], categoryId: number) {
      return app.inject({
        method: 'PATCH',
        url: '/api/movements',
        payload: { ids, categoryId },
      })
    }

    it('categorizing the chosen ones leaves them manual and the others untouched', async () => {
      const { office, asked, listed } = await seedFlow()

      const similar = await askSimilar(asked.id)
      expect(similar.statusCode).toBe(200)
      const listedIds = similar.json<SimilarMovements>().movements.map((m) => m.movementId)
      expect(listedIds.sort((a, b) => a - b)).toEqual(listed.map((m) => m.id))

      // Two of the four: the uncategorized one and the closing one.
      const chosen = [listed[2]?.id ?? 0, listed[1]?.id ?? 0]
      const notChosen = [listed[0]?.id ?? 0, listed[3]?.id ?? 0]
      const notChosenBefore = await app.prisma.movement.findMany({
        where: { id: { in: notChosen } },
        select: { id: true, categoryId: true, categorySource: true, updatedAt: true },
        orderBy: { id: 'asc' },
      })

      const response = await bulkPatch([asked.id, ...chosen], office.id)

      expect(response.statusCode).toBe(200)
      const changed = await app.prisma.movement.findMany({
        where: { id: { in: [asked.id, ...chosen] } },
        select: { categoryId: true, categorySource: true },
      })
      expect(changed).toHaveLength(3)
      for (const movement of changed) {
        expect(movement).toEqual({ categoryId: office.id, categorySource: 'manual' })
      }
      const notChosenAfter = await app.prisma.movement.findMany({
        where: { id: { in: notChosen } },
        select: { id: true, categoryId: true, categorySource: true, updatedAt: true },
        orderBy: { id: 'asc' },
      })
      expect(notChosenAfter).toEqual(notChosenBefore)
    })

    it('categorizing the chosen ones changes none of the three sums', async () => {
      const { account, office, asked, listed } = await seedFlow()

      const sums = async () => {
        const movements = await app.inject({
          method: 'GET',
          url: `/api/movements?accountId=${account.id}`,
        })
        const overview = await app.inject({ method: 'GET', url: '/api/overview?month=2026-07' })
        const byCategory = await app.inject({
          method: 'GET',
          url: '/api/expenses-by-category?month=2026-07',
        })
        expect(movements.statusCode).toBe(200)
        expect(overview.statusCode).toBe(200)
        expect(byCategory.statusCode).toBe(200)
        const lines = byCategory.json<ExpensesByCategoryResponse>()
        return {
          totals: movements.json<MovementListResponse>().totals,
          overview: overview.json<OverviewResponse>().period.totals,
          byCategory: lines.amount,
          officeLine: [...lines.fixed.lines, ...lines.variable.lines].find(
            (line) => line.category?.id === office.id,
          ),
        }
      }

      const similar = await askSimilar(asked.id)
      expect(similar.statusCode).toBe(200)
      const before = await sums()
      expect(before.officeLine).toBeUndefined()

      const response = await bulkPatch(
        [asked.id, listed[1]?.id ?? 0, listed[2]?.id ?? 0],
        office.id,
      )
      expect(response.statusCode).toBe(200)

      const after = await sums()
      expect(after.totals).toEqual(before.totals)
      expect(after.overview).toEqual(before.overview)
      expect(after.byCategory).toBe(before.byCategory)
      // Only the split by category moved: 7.45 + 4.35 + 9.80.
      expect(after.officeLine?.amount).toBe('21.60')
    })
  })
})
