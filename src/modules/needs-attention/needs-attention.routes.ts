import type { FastifyInstance } from 'fastify'

import { todayInMadridAsDate } from '../../lib/local-date.js'
import type { DepositMaturityMatcherRegistry } from '../investments/investments.types.js'
import type { InvestmentPurchaseMatcherRegistry } from '../movements/movements.types.js'
import { getNeedsAttentionSchema } from './needs-attention.schema.js'
import { needsAttentionDb, readNeedsAttention } from './needs-attention.service.js'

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
 * HTTP layer of feature 72. Registered under the `/api/needs-attention` prefix
 * (see `src/app.ts`), so it resolves to:
 *   GET /api/needs-attention
 *
 * One read-only endpoint, no parameters: it answers for today in Madrid. It
 * writes nothing (R9) and resolves nothing: each element is resolved with the
 * route that already exists for it.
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
}
