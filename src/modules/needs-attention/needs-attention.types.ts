/**
 * Types of `GET /api/needs-attention` and of the `needsAttention` block of the
 * import report (feature 72).
 *
 * Nothing new is detected here: every list is what an existing reader already
 * says, gathered in one answer. Nothing is stored either: the lists are
 * computed on every read.
 */
import type {
  SerializedBalanceMismatch,
  SerializedUnparsedRow,
} from '../import/import.warnings.types.js'
import type { DepositMaturityMatcherRegistry } from '../investments/investments.types.js'
import type {
  InvestmentPurchaseMatcherRegistry,
  ListedMovement,
} from '../movements/movements.types.js'
import type { AmbiguousTransferGroup } from '../transfers/transfers.types.js'

/** One stretch with no data of `GET /api/last-imports`, saying whose it is (R5). */
export interface NeedsAttentionGap {
  /** Exactly one of `accountId` and `productId` is set; the other is `null`. */
  accountId: number | null
  productId: number | null
  bank: string
  /** Alias of the account, or name of the product. */
  name: string
  /** `YYYY-MM-DD`, as `GET /api/last-imports` gives it. */
  from: string
  to: string
}

/** The seven lists (R1–R5). */
export interface NeedsAttentionLists {
  ownershipDoubtful: ListedMovement[]
  uncertainPurchases: ListedMovement[]
  doubtfulDeposits: ListedMovement[]
  balanceMismatches: SerializedBalanceMismatch[]
  unparsedRows: SerializedUnparsedRow[]
  ambiguousTransfers: AmbiguousTransferGroup[]
  gaps: NeedsAttentionGap[]
}

/** `GET /api/needs-attention` (R1): the seven lists and how many elements they hold. */
export interface NeedsAttentionResponse extends NeedsAttentionLists {
  total: number
}

/** `ImportRunResult.needsAttention` (R11–R14). */
export interface ImportNeedsAttention extends NeedsAttentionLists {
  /** Elements of the seven lists of this block: what became pending during the import. */
  newCount: number
  /** `total` of `GET /api/needs-attention` when the import ended; `null` if it failed. */
  pendingTotal: number | null
  /** Present only when computing the block failed; the import itself stands (R14). */
  error?: { code: string; message: string }
}

/** What `readNeedsAttention` needs besides the database. */
export interface NeedsAttentionDeps {
  /** The deposit registry of `src/app.ts`, the same `GET /api/movements` uses. */
  matchers: DepositMaturityMatcherRegistry
  /** The investment purchase registry of `src/app.ts`, the same `GET /api/movements` uses. */
  purchaseMatchers: InvestmentPurchaseMatcherRegistry
  /** Midnight UTC of today in Madrid, for the gaps of `GET /api/last-imports`. */
  today: Date
}
