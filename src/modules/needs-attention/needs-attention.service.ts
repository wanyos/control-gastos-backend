import type { FastifyInstance } from 'fastify'

import type { AppPrismaClient } from '../../lib/prisma.js'
import { listPendingWarningsOnly } from '../import/import.warnings.service.js'
import { readDepositMovements } from '../investments/investments.service.js'
import { getLastImports } from '../last-imports/last-imports.service.js'
import { readInvestmentPurchases } from '../movements/movements.investment-purchases.js'
import { movementListOrder, toListedMovement } from '../movements/movements.service.js'
import { readOwnership } from '../own-accounts/own-accounts.service.js'
import { listAmbiguousTransfers } from '../transfers/transfers.service.js'
import {
  checkInfo,
  gapCheckKey,
  movementCheckKey,
  readNeedsAttentionChecks,
  storedCheckKey,
} from './needs-attention.checks.service.js'
import type { NeedsAttentionCheckRow } from './needs-attention.checks.service.js'
import type {
  ImportNeedsAttention,
  NeedsAttentionCheckInfo,
  NeedsAttentionChecked,
  NeedsAttentionDeps,
  NeedsAttentionGap,
  NeedsAttentionLists,
  NeedsAttentionResponse,
} from './needs-attention.types.js'

/**
 * Single point where the module obtains its data client. Keeps the routes
 * layer free of any data-access reference, like the other modules do.
 */
export function needsAttentionDb(app: FastifyInstance): AppPrismaClient {
  return app.prisma
}

/** Number of elements of the seven lists: a transfer group counts 1, a gap counts 1 (R1). */
export function countNeedsAttention(lists: NeedsAttentionLists): number {
  return (
    lists.ownershipDoubtful.length +
    lists.uncertainPurchases.length +
    lists.doubtfulDeposits.length +
    lists.balanceMismatches.length +
    lists.unparsedRows.length +
    lists.ambiguousTransfers.length +
    lists.gaps.length
  )
}

/**
 * Everything the app already detects and the human has not resolved, in one
 * answer (feature 72). It detects nothing of its own: each list comes from the
 * reader that already decides it, with the same rules as the route that shows it
 * today (R2–R5), so this answer and those routes can never disagree.
 *
 * Only `find*` and `count`: it writes nothing (R9), and it touches none of the
 * functions that sum, so no total changes (R10).
 *
 * A movement doubtful for two reasons appears in both lists and counts twice:
 * they are two different things to look at.
 *
 * Feature 73: it also reads the checks, and at the end splits the three
 * checkable lists (`uncertainPurchases`, `doubtfulDeposits`, `gaps`) into what
 * has no check (the list, counted in `total`) and what has one (`checked`). What
 * is detected does not change. A check whose element is not detected shows up
 * nowhere. It still writes nothing: the checks are deleted by the import.
 */
export async function readNeedsAttention(
  prisma: AppPrismaClient,
  deps: NeedsAttentionDeps,
): Promise<NeedsAttentionResponse> {
  const [ownership, deposits, purchases, warnings, transfers, lastImports, checks] =
    await Promise.all([
      readOwnership(prisma),
      readDepositMovements(prisma, deps.matchers),
      readInvestmentPurchases(prisma, deps.purchaseMatchers),
      listPendingWarningsOnly(prisma),
      listAmbiguousTransfers(prisma),
      getLastImports(prisma, deps.today),
      readNeedsAttentionChecks(prisma),
    ])

  const ownershipIds = new Set(
    [...ownership].filter(([, reading]) => reading.status === 'doubtful').map(([id]) => id),
  )
  const purchaseIds = new Set(
    [...purchases].filter(([, reading]) => !reading.certain).map(([id]) => id),
  )
  const depositIds = new Set(
    [...deposits].filter(([, reading]) => reading.ambiguous).map(([id]) => id),
  )

  // One read for the three lists, in the order of GET /api/movements.
  const ids = [...new Set([...ownershipIds, ...purchaseIds, ...depositIds])]
  const rows =
    ids.length === 0
      ? []
      : await prisma.movement.findMany({
          where: { id: { in: ids } },
          orderBy: movementListOrder,
          include: { account: true, category: true },
        })
  const listed = rows.map((row) => toListedMovement(row, deposits, ownership, purchases))

  const gaps: NeedsAttentionGap[] = [
    ...lastImports.accounts.flatMap((account) =>
      account.gaps.map((gap) => ({
        accountId: account.accountId,
        productId: null,
        bank: account.bank,
        name: account.alias,
        from: gap.from,
        to: gap.to,
      })),
    ),
    ...lastImports.products.flatMap((product) =>
      product.gaps.map((gap) => ({
        accountId: null,
        productId: product.productId,
        bank: product.bank,
        name: product.name,
        from: gap.from,
        to: gap.to,
      })),
    ),
  ]

  const checksByKey = new Map<string, NeedsAttentionCheckRow>()
  for (const check of checks) {
    const key = storedCheckKey(check)
    if (key !== null) checksByKey.set(key, check)
  }

  const purchaseSplit = splitChecked(
    listed.filter((movement) => purchaseIds.has(movement.id)),
    (movement) => movementCheckKey('uncertainPurchases', movement.id),
    checksByKey,
  )
  const depositSplit = splitChecked(
    listed.filter((movement) => depositIds.has(movement.id)),
    (movement) => movementCheckKey('doubtfulDeposits', movement.id),
    checksByKey,
  )
  const gapSplit = splitChecked(gaps, gapCheckKey, checksByKey)

  const lists: NeedsAttentionLists = {
    ownershipDoubtful: listed.filter((movement) => ownershipIds.has(movement.id)),
    uncertainPurchases: purchaseSplit.pending,
    doubtfulDeposits: depositSplit.pending,
    balanceMismatches: warnings.balanceMismatches,
    unparsedRows: warnings.unparsedRows,
    ambiguousTransfers: transfers.ambiguous,
    gaps: gapSplit.pending,
  }

  const checked: NeedsAttentionChecked = {
    uncertainPurchases: purchaseSplit.checked,
    doubtfulDeposits: depositSplit.checked,
    gaps: gapSplit.checked,
    total: purchaseSplit.checked.length + depositSplit.checked.length + gapSplit.checked.length,
  }

  return { ...lists, total: countNeedsAttention(lists), checked }
}

/**
 * Pure. Splits a checkable list into what has no check and what has one (F73
 * design §5), both in the order of the list, so an element does not change
 * place when it is checked.
 */
function splitChecked<T>(
  items: T[],
  keyOf: (item: T) => string,
  checksByKey: ReadonlyMap<string, NeedsAttentionCheckRow>,
): { pending: T[]; checked: (T & { check: NeedsAttentionCheckInfo })[] } {
  const pending: T[] = []
  const checked: (T & { check: NeedsAttentionCheckInfo })[] = []
  for (const item of items) {
    const check = checksByKey.get(keyOf(item))
    if (check === undefined) pending.push(item)
    else checked.push({ ...item, check: checkInfo(check) })
  }
  return { pending, checked }
}

/** The seven lists, all empty. */
export function emptyNeedsAttentionLists(): NeedsAttentionLists {
  return {
    ownershipDoubtful: [],
    uncertainPurchases: [],
    doubtfulDeposits: [],
    balanceMismatches: [],
    unparsedRows: [],
    ambiguousTransfers: [],
    gaps: [],
  }
}

/** Key of a transfer group: the ids of its movements, sorted and joined (design §5). */
function transferGroupKey(group: { movements: { id: number }[] }): string {
  return group.movements
    .map((movement) => movement.id)
    .sort((a, b) => a - b)
    .join(',')
}

/** Key of a gap: whose it is plus both ends (design §5). */
function gapKey(gap: NeedsAttentionGap): string {
  const owner = gap.accountId === null ? `product:${gap.productId}` : `account:${gap.accountId}`
  return `${owner}:${gap.from}:${gap.to}`
}

/** What is in `after` and whose key is not in `before`, keeping the order of `after`. */
function onlyNew<T>(before: T[], after: T[], keyOf: (item: T) => string | number): T[] {
  const seen = new Set(before.map(keyOf))
  return after.filter((item) => !seen.has(keyOf(item)))
}

/**
 * Pure. What is pending in `after` and was not in `before` (R11), list by list,
 * by the keys of design §5: the movement id, the warning id, the sorted ids of a
 * transfer group, and the owner and ends of a gap. So an old movement that turns
 * doubtful because of what just came in is new, and a transfer group that grows
 * or a gap that shrinks is new too.
 */
export function diffNeedsAttention(
  before: NeedsAttentionLists,
  after: NeedsAttentionLists,
): NeedsAttentionLists {
  const byId = (item: { id: number }) => item.id
  return {
    ownershipDoubtful: onlyNew(before.ownershipDoubtful, after.ownershipDoubtful, byId),
    uncertainPurchases: onlyNew(before.uncertainPurchases, after.uncertainPurchases, byId),
    doubtfulDeposits: onlyNew(before.doubtfulDeposits, after.doubtfulDeposits, byId),
    balanceMismatches: onlyNew(before.balanceMismatches, after.balanceMismatches, byId),
    unparsedRows: onlyNew(before.unparsedRows, after.unparsedRows, byId),
    ambiguousTransfers: onlyNew(
      before.ambiguousTransfers,
      after.ambiguousTransfers,
      transferGroupKey,
    ),
    gaps: onlyNew(before.gaps, after.gaps, gapKey),
  }
}

/**
 * The `needsAttention` block of an import report (R11–R13): what became
 * pending during the import, how many elements that is, and the `total` of
 * `GET /api/needs-attention` when the import ended.
 */
export function importNeedsAttention(
  before: NeedsAttentionLists,
  after: NeedsAttentionResponse,
): ImportNeedsAttention {
  const lists = diffNeedsAttention(before, after)
  return { ...lists, newCount: countNeedsAttention(lists), pendingTotal: after.total }
}

/** The block when computing it failed (R14): nothing to show, and why. */
export function failedImportNeedsAttention(error: {
  code: string
  message: string
}): ImportNeedsAttention {
  return { ...emptyNeedsAttentionLists(), newCount: 0, pendingTotal: null, error }
}
