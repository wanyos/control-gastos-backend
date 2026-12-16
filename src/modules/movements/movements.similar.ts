/**
 * Feature 74 `categorize-similar`: for one movement, the other movements that
 * contain the same text a rule suggestion would propose for it. Read only: it
 * writes nothing and stores nothing, it is computed on every request (R9).
 *
 * "The same" is decided with the two functions of the rules, unchanged:
 * `proposedMatchText` gives the text (feature 61) and `normalizeForMatch`
 * plus `includes` is the comparison a rule uses to match a movement (ADR-039).
 * So the list is exactly what a rule with that text would contain (R2, R10).
 * Changing the category of the chosen ones is `PATCH /api/movements`, which
 * this module does not touch.
 */
import { NotFoundError } from '../../errors/app-error.js'
import type { AppPrismaClient } from '../../lib/prisma.js'
import { normalizeForMatch, toDateOnly } from '../category-rules/category-rules.service.js'
import { proposedMatchText } from '../category-rules/category-rules.suggestions.js'
import { movementListOrder } from './movements.service.js'
import type { SimilarMovements } from './movements.types.js'

/**
 * R1–R7, R9. Reads the asked movement (404 if missing), its text, and every
 * other movement of its `type` whatever its account, status, category, origin
 * of the category, mark or transfer; keeps the ones whose normalized
 * description contains the text, whole and in the order of `GET /api/movements`.
 */
export async function readSimilarMovements(
  prisma: AppPrismaClient,
  movementId: number,
): Promise<SimilarMovements> {
  const movement = await prisma.movement.findUnique({
    where: { id: movementId },
    select: { id: true, type: true, description: true },
  })
  if (movement === null) throw new NotFoundError('Movement not found')

  // R6: a neutral movement cannot take a category, and without a text there
  // is nothing to compare with.
  const matchText = movement.type === 'neutral' ? null : proposedMatchText(movement.description)
  if (matchText === null) return { movementId, matchText: null, movements: [] }

  const candidates = await prisma.movement.findMany({
    where: { type: movement.type, id: { not: movementId } },
    select: {
      id: true,
      accountId: true,
      description: true,
      bookingDate: true,
      amount: true,
      categoryId: true,
      categorySource: true,
      category: { select: { name: true } },
    },
    orderBy: movementListOrder,
  })

  const movements = candidates
    .filter((candidate) => normalizeForMatch(candidate.description).includes(matchText))
    .map((candidate) => ({
      movementId: candidate.id,
      accountId: candidate.accountId,
      description: candidate.description,
      bookingDate: toDateOnly(candidate.bookingDate),
      amount: candidate.amount.toFixed(2),
      categoryId: candidate.categoryId,
      categoryName: candidate.category?.name ?? null,
      categorySource: candidate.categorySource,
    }))

  return { movementId, matchText, movements }
}
