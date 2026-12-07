/**
 * Types of `GET /api/needs-attention` and of the `needsAttention` block of the
 * import report (feature 72), and of the checks of feature 73.
 *
 * Nothing new is detected here: every list is what an existing reader already
 * says, gathered in one answer. The lists are computed on every read; the only
 * thing stored is the human's check of an element (table `NeedsAttentionCheck`,
 * feature 73).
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

/**
 * Feature 73: the three lists whose elements the human can check, because they
 * have no other way to be resolved. The other four are resolved with the route
 * that already exists for each of them.
 */
export type CheckableList = 'uncertainPurchases' | 'doubtfulDeposits' | 'gaps'

/** The check of an element of the `checked` block (F73 R4). */
export interface NeedsAttentionCheckInfo {
  id: number
  note: string | null
  /** ISO instant. */
  checkedAt: string
}

/**
 * Feature 73: the detected elements of the three checkable lists that have a
 * check, with the same shape as in their pending list plus `check` (R4). A
 * check whose element is no longer detected is not here.
 */
export interface NeedsAttentionChecked {
  uncertainPurchases: (ListedMovement & { check: NeedsAttentionCheckInfo })[]
  doubtfulDeposits: (ListedMovement & { check: NeedsAttentionCheckInfo })[]
  gaps: (NeedsAttentionGap & { check: NeedsAttentionCheckInfo })[]
  /** How many elements the three lists above hold. */
  total: number
}

/**
 * `GET /api/needs-attention` (F72 R1): the seven lists and how many elements they
 * hold. Since feature 73 the three checkable lists leave out what is checked,
 * `total` counts only what is pending, and `checked` holds the rest (R2, R4).
 */
export interface NeedsAttentionResponse extends NeedsAttentionLists {
  total: number
  checked: NeedsAttentionChecked
}

/** Body of `POST /api/needs-attention/checks` (F73 R1, R7, R10). */
export interface CreateNeedsAttentionCheckBody {
  list: CheckableList
  movementId?: number
  accountId?: number
  productId?: number
  /** `YYYY-MM-DD`; only for `gaps`. */
  from?: string
  to?: string
  note?: string | null
}

/** Answer of `POST /api/needs-attention/checks` (F73 R1). */
export interface SerializedNeedsAttentionCheck {
  id: number
  list: CheckableList
  movementId: number | null
  accountId: number | null
  productId: number | null
  /** `YYYY-MM-DD`; only for `gaps`, `null` otherwise. */
  from: string | null
  to: string | null
  note: string | null
  /** ISO instant. */
  checkedAt: string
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
