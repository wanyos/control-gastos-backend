import type { FastifyInstance } from 'fastify'

import { todayInMadridAsDate } from '../../lib/local-date.js'
import { assertOnlyAllowedBodyProperties } from '../../lib/strict-body.js'
import type { DepositMaturityMatcherRegistry } from '../investments/investments.types.js'
import type { InvestmentPurchaseMatcherRegistry } from '../movements/movements.types.js'
import {
  createNeedsAttentionCheck,
  deleteNeedsAttentionCheck,
} from './needs-attention.checks.service.js'
import {
  createNeedsAttentionCheckBodyProperties,
  createNeedsAttentionCheckSchema,
  deleteNeedsAttentionCheckSchema,
  getNeedsAttentionSchema,
} from './needs-attention.schema.js'
import { needsAttentionDb, readNeedsAttention } from './needs-attention.service.js'
import type { CreateNeedsAttentionCheckBody } from './needs-attention.types.js'

export interface NeedsAttentionRoutesOptions {
  /**
   * Bank → deposit matcher registry, injected from the composition root
   * (`src/app.ts`): the same one `GET /api/movements` gets, so a doubtful
   * deposit movement is the same here and there.
   */
  depositMaturityMatchers?: DepositMaturityMatcherRegistry
  /** Bank → investment purchase matcher registry, same reason. */
  investmentPurchaseMatchers?: InvestmentPurchaseMatcherRegistry
}

/**
 * HTTP layer of features 72 and 73. Registered under the `/api/needs-attention`
 * prefix (see `src/app.ts`), so it resolves to:
 *   GET    /api/needs-attention              (feature 72)
 *   POST   /api/needs-attention/checks       (feature 73: check one element)
 *   DELETE /api/needs-attention/checks/:id   (feature 73: remove a check)
 *
 * The GET takes no parameters and answers for today in Madrid. It writes
 * nothing (F72 R9) and resolves nothing: each element of the four lists with a
 * way to be resolved is resolved with the route that already exists for it. The
 * elements of the other three can be checked with the POST; a checked element
 * leaves its list and goes to `checked`.
 */
export default async function needsAttentionRoutes(
  fastify: FastifyInstance,
  options: NeedsAttentionRoutesOptions = {},
) {
  const db = needsAttentionDb(fastify)
  const matchers = options.depositMaturityMatchers ?? []
  const purchaseMatchers = options.investmentPurchaseMatchers ?? []

  fastify.get('/', { schema: getNeedsAttentionSchema }, async () => {
    return readNeedsAttention(db, { matchers, purchaseMatchers, today: todayInMadridAsDate() })
  })

  fastify.post<{ Body: CreateNeedsAttentionCheckBody }>(
    '/checks',
    {
      schema: createNeedsAttentionCheckSchema,
      // AJV would silently strip an unknown property (see src/lib/strict-body.ts):
      // a POST carrying anything else must be a 400, never a 201 that ignored it.
      preValidation: async (request) => {
        assertOnlyAllowedBodyProperties(request.body, createNeedsAttentionCheckBodyProperties)
      },
    },
    async (request, reply) => {
      const check = await createNeedsAttentionCheck(
        db,
        { matchers, purchaseMatchers, today: todayInMadridAsDate() },
        request.body,
      )
      return reply.status(201).send(check)
    },
  )

  fastify.delete<{ Params: { id: number } }>(
    '/checks/:id',
    { schema: deleteNeedsAttentionCheckSchema },
    async (request, reply) => {
      await deleteNeedsAttentionCheck(db, request.params.id)
      return reply.status(204).send()
    },
  )
}
