import type { FastifyInstance } from 'fastify'

import { ValidationError } from '../../errors/app-error.js'
import { assertOnlyAllowedBodyProperties } from '../../lib/strict-body.js'
import type { DepositMaturityMatcherRegistry } from '../investments/investments.types.js'
import {
  bulkUpdateMovementsBodyProperties,
  bulkUpdateMovementsSchema,
  bulkUpdateMovementsWritableProperties,
  confirmAllMovementsBodyProperties,
  confirmAllMovementsSchema,
  listMovementsSchema,
  similarMovementsSchema,
  updateMovementBodyProperties,
  updateMovementSchema,
} from './movements.schema.js'
import {
  bulkUpdateMovements,
  confirmAllMovements,
  listMovements,
  movementsDb,
  updateMovement,
} from './movements.service.js'
import { readSimilarMovements } from './movements.similar.js'
import type {
  BulkUpdateMovementsBody,
  ConfirmAllMovementsBody,
  InvestmentPurchaseMatcherRegistry,
  MovementIdParams,
  MovementListQuery,
  UpdateMovementBody,
} from './movements.types.js'

export interface MovementsRoutesOptions {
  /**
   * Bank → deposit matcher registry (feature 57), injected from the
   * composition root (`src/app.ts`) so this module knows no bank. Empty means
   * no movement is a deposit one: the totals count every movement as before.
   */
  depositMaturityMatchers?: DepositMaturityMatcherRegistry
  /**
   * Bank → investment purchase matcher registry (feature 71), from the same
   * composition root. Empty means no movement is a purchase: the totals count
   * every movement as before.
   */
  investmentPurchaseMatchers?: InvestmentPurchaseMatcherRegistry
}

/**
 * `ids` alone is a request that asks for nothing: `minProperties` cannot say it
 * because `ids` is always there, so the rule lives here (R12).
 */
function assertSomethingToWrite(body: unknown): void {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return

  const keys = Object.keys(body)
  if (!bulkUpdateMovementsWritableProperties.some((property) => keys.includes(property))) {
    throw new ValidationError(
      `Nothing to update: send at least one of ${bulkUpdateMovementsWritableProperties.join(', ')}`,
    )
  }
}

/**
 * `excludedFromTotals` must be literally `true` or `false` (feature 49, R3).
 * This runs in `preValidation`, on the RAW body: AJV coerces types by default,
 * so after the schema a `"true"` or a `null` could already look like a boolean,
 * and a malformed request could unmark a movement silently.
 */
function assertStrictBoolean(body: unknown, property: string): void {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return
  if (!Object.hasOwn(body, property)) return

  const value: unknown = (body as Record<string, unknown>)[property]
  if (typeof value !== 'boolean') {
    throw new ValidationError(`'${property}' must be true or false`)
  }
}

/**
 * HTTP layer for movements. Registered under the `/api/movements` prefix
 * (see `src/app.ts`), so the routes resolve to:
 *   GET   /api/movements
 *   PATCH /api/movements
 *   POST  /api/movements/confirm-all
 *   PATCH /api/movements/:id
 *   GET   /api/movements/:id/similar
 *
 * The bank fact is read-only: a movement that does not come from the bank must
 * not exist, so there is still no create nor delete endpoint — both legs of a
 * transfer already arrive in their statements; what F44 added under
 * `/api/transfers` writes only the LINK between two existing movements, never
 * a movement. The importer writes the table (see specs/08-data-model/design.md
 * §5 and §2.1).
 * What CAN be edited (feature 37) are the two annotation fields of an existing
 * movement — `categoryId` and `status` — and, since feature 49, the mark
 * `excludedFromTotals`, and since feature 62, on `PATCH /api/movements/:id`
 * only, the human's `ownershipDecision`; nothing else: the PATCH schema rejects
 * any other property.
 *
 * Since feature 36 the listing takes combinable filters (account, date range,
 * type, status), is always paginated, and ships the totals of the filter.
 * Since feature 57 a deposit movement counts in those totals only by its
 * interest, and each listed movement says how it counts (`deposit`).
 * Since feature 62 the totals leave out what the own accounts table recognizes
 * as the human's own money moving; each listed movement says it (`ownership`)
 * and `ownership=doubtful` lists only the doubtful ones.
 * Since feature 71 the totals leave out the investment purchases of the banks
 * of the registry, and each listed movement says it (`investmentPurchase`).
 * Since feature 74 `GET /:id/similar` lists, read only, the other movements
 * that contain the text of one (see `movements.similar.ts`).
 */
export default async function movementsRoutes(
  fastify: FastifyInstance,
  options: MovementsRoutesOptions = {},
) {
  const db = movementsDb(fastify)
  const depositMaturityMatchers = options.depositMaturityMatchers ?? []
  const investmentPurchaseMatchers = options.investmentPurchaseMatchers ?? []

  fastify.get<{ Querystring: MovementListQuery }>(
    '/',
    { schema: listMovementsSchema },
    async (request) => {
      return listMovements(db, request.query, depositMaturityMatchers, investmentPurchaseMatchers)
    },
  )

  // Feature 47: the same two fields over a list of movements, all or nothing.
  // Registered before `/:id` only for readability — Fastify tells the two apart
  // by their path, not by their order.
  fastify.patch<{ Body: BulkUpdateMovementsBody }>(
    '/',
    {
      schema: bulkUpdateMovementsSchema,
      preValidation: async (request) => {
        assertOnlyAllowedBodyProperties(request.body, bulkUpdateMovementsBodyProperties)
        assertSomethingToWrite(request.body)
        assertStrictBoolean(request.body, 'excludedFromTotals')
      },
    },
    async (request) => {
      return bulkUpdateMovements(db, request.body)
    },
  )

  // 2026-10-16: close everything still open in one request — a category for
  // every movement without one, by its type, and `confirmed` for every pending.
  fastify.post<{ Body: ConfirmAllMovementsBody }>(
    '/confirm-all',
    {
      schema: confirmAllMovementsSchema,
      preValidation: async (request) => {
        assertOnlyAllowedBodyProperties(request.body, confirmAllMovementsBodyProperties)
      },
    },
    async (request) => {
      return confirmAllMovements(db, request.body)
    },
  )

  fastify.patch<{ Params: MovementIdParams; Body: UpdateMovementBody }>(
    '/:id',
    {
      schema: updateMovementSchema,
      // AJV would silently strip an unknown property (see src/lib/strict-body.ts):
      // a PATCH carrying `amount` must be a 400, never a 200 that ignored it.
      preValidation: async (request) => {
        assertOnlyAllowedBodyProperties(request.body, updateMovementBodyProperties)
        assertStrictBoolean(request.body, 'excludedFromTotals')
      },
    },
    async (request) => {
      return updateMovement(db, request.params.id, request.body)
    },
  )

  // Feature 74: read only. Changing the chosen ones is `PATCH /` above.
  fastify.get<{ Params: MovementIdParams }>(
    '/:id/similar',
    { schema: similarMovementsSchema },
    async (request) => {
      return readSimilarMovements(db, request.params.id)
    },
  )
}
