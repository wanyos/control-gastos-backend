import type { Prisma } from '../../generated/prisma/client.js'
import type {
  Account,
  AccountType,
  Category,
  CategoryKind,
  CategorySource,
  Movement,
  MovementOrigin,
  MovementStatus,
  MovementType,
  OwnershipDecision,
  PaymentMethod,
} from '../../generated/prisma/client.js'

import type {
  DepositAmbiguityReason,
  DepositMovementKind,
} from '../investments/investments.types.js'
import type { OwnershipStatus } from '../own-accounts/own-accounts.recognition.js'

/** Anything the domain helpers accept as a decimal amount. */
export type DecimalLike = Prisma.Decimal | number | string

/** Minimum shape needed to resolve the balance of an account (R9). */
export interface BalanceMovement extends RecencyPoint {
  type: MovementType
  amount: DecimalLike
  balanceAfter: DecimalLike | null
}

/**
 * A point in the history of an account: `bookingDate` plus the position within
 * that day. Everything that asks "which one is more recent" takes this shape.
 *
 * `id` is the last tie-breaker (roadmap item 25, 2026-10-16): two movements of
 * one account may share `bookingDate` and `daySequence`, and the row with the
 * higher id is read as the more recent one, the same order the SQL of
 * `listAccounts` applies. It is optional because the anchor stored on an
 * account has no row id: a point without it ties with any id.
 */
export interface RecencyPoint {
  bookingDate: Date
  daySequence: number | null
  id?: number
}

/** An amount together with the point in history it belongs to (feature 31, R6). */
export interface BalanceAnchor extends RecencyPoint {
  amount: DecimalLike
}

/** The three anchor columns of an account, as they come out of the database. */
export interface AnchorColumns {
  balanceAnchor: DecimalLike | null
  balanceAnchorDate: Date | null
  balanceAnchorDaySequence: number | null
}

/** Minimum shape needed to aggregate totals (R20 and feature 36). */
export interface TotalsMovement {
  /** Feature 57: looks the movement up in the map of deposit movements. */
  id: number
  type: MovementType
  amount: DecimalLike
  transferId: string | null
  productId: number | null
  /**
   * Feature 49: marked by the human as not counting in the totals (R5, R6).
   * Since feature 57 it is not looked at on a deposit movement: the deposit
   * rule decides what that one counts.
   */
  excludedFromTotals: boolean
}

export interface MovementTotals {
  income: Prisma.Decimal
  expense: Prisma.Decimal
}

/** Values of the `transfer` and `excluded` filters of the listing (feature 49). */
export type MovementPresenceFilter = 'only' | 'none'

/**
 * The querystring of `GET /api/movements`, after schema validation: every
 * filter optional and combinable, pagination always present because the schema
 * fills its defaults (feature 36).
 */
export interface MovementListQuery {
  accountId?: number
  from?: string
  to?: string
  type?: MovementType
  status?: MovementStatus
  /** Feature 47: movements of one category (R1). */
  categoryId?: number
  /** Feature 47: movements with no category at all (R2). Excludes `categoryId`. */
  uncategorized?: boolean
  /** Feature 47: free text of the description, case- and accent-insensitive (R5). */
  q?: string
  /** Feature 49: only linked transfer legs (`only`) or only unlinked movements (`none`) (R10). */
  transfer?: MovementPresenceFilter
  /** Feature 49: only marked movements (`only`) or only unmarked ones (`none`) (R16). */
  excluded?: MovementPresenceFilter
  /**
   * Feature 62: only the movements whose `ownership.status` is `doubtful` right
   * now (R12). One value for now; the schema enum can grow.
   */
  ownership?: 'doubtful'
  /**
   * Feature 68: leave out marked and paired movements, except the deposit
   * movements whose counted amount is not zero (R1–R4).
   */
  hideNotCounted?: boolean
  page: number
  pageSize: number
}

/**
 * The body of `PATCH /api/movements/:id` (feature 37): the ONLY writable
 * fields of a movement (two in feature 37, the mark since feature 49, the
 * ownership decision since feature 62). `categoryId: null` removes the category; every other
 * column belongs to the bank fact and cannot travel through this type.
 */
export interface UpdateMovementBody {
  categoryId?: number | null
  status?: MovementStatus
  /** Feature 49: in or out of the income/expense totals; never the amount (R1). */
  excludedFromTotals?: boolean
  /**
   * Feature 62 (R10): the human's answer on a movement the own accounts table
   * recognizes or leaves doubtful; `null` hands it back to the recognition.
   * Only here: `PATCH /api/movements` does not take it.
   */
  ownershipDecision?: OwnershipDecision | null
}

/**
 * What the two PATCH endpoints write on a movement (feature 60): the body's
 * fields plus `categorySource`, which the server sets alongside `categoryId`
 * and the client never sends. No column of the bank fact fits here either.
 */
export interface MovementWritableFields {
  categoryId?: number | null
  categorySource?: CategorySource | null
  status?: MovementStatus
  excludedFromTotals?: boolean
  /** Feature 62: written only by `PATCH /api/movements/:id`. */
  ownershipDecision?: OwnershipDecision | null
}

export interface MovementIdParams {
  id: number
}

/**
 * The body of `PATCH /api/movements` (feature 47): the same two writable fields
 * as the single-movement endpoint, plus the explicit list of movements they
 * apply to. No filter travels here — the server changes exactly what the user
 * saw and ticked (decisions.md #1).
 */
export interface BulkUpdateMovementsBody {
  ids: number[]
  categoryId?: number | null
  status?: MovementStatus
  /** Feature 49: the same mark as the single-movement endpoint (R2). */
  excludedFromTotals?: boolean
}

/**
 * What `PATCH /api/movements` answers: how many rows changed and the movements
 * as they look now, so the screen that just changed them does not have to
 * reload the list (decisions.md ⚙️ #4).
 */
export interface BulkUpdateMovementsResult {
  updated: number
  movements: SerializedMovement[]
}

/**
 * Body of `POST /api/movements/confirm-all` (2026-10-16): the two categories
 * that every movement still without one receives, by its type. Both are
 * required so that no movement is left out by accident.
 */
export interface ConfirmAllMovementsBody {
  expenseCategoryId: number
  incomeCategoryId: number
}

/** What `POST /api/movements/confirm-all` answers: how many rows each step changed. */
export interface ConfirmAllMovementsResult {
  categorized: { expense: number; income: number }
  confirmed: number
}

export interface MovementListPagination {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

/** Totals of THE FILTER asked for, as the contract ships them (decimal strings). */
export interface SerializedMovementTotals {
  income: string
  expense: string
  net: string
}

/**
 * How a deposit movement counts in the totals (feature 57, R10), as the
 * contract ships it: decimals as strings. `null` on any other movement.
 */
export interface SerializedDeposit {
  kind: DepositMovementKind
  /** The principal, or `null` when it is not certain. */
  principal: string | null
  /** What it adds to `income` (a maturity) or `0.00`. */
  countedAmount: string
  ambiguous: boolean
  reason: DepositAmbiguityReason | null
  /** Ascending ids of the candidate openings; `[]` unless `several_principals` by openings. */
  candidateMovementIds: number[]
}

/**
 * Whether a movement is the human's own money moving (feature 62, R11), as the
 * contract ships it: the reading of `readOwnership` without `leavesTotals`
 * (the `status` says it). `null` on a movement that matches nothing and has no
 * decision.
 */
export interface SerializedOwnership {
  status: OwnershipStatus
  /** `null` when it matched a holder name form, or matched nothing. */
  ownAccountId: number | null
  ownAccountName: string | null
  /** The text or form that matched, as the human typed it. */
  matchedText: string | null
}

/**
 * Bank → investment purchase matcher (feature 71). Which statement description
 * is an investment purchase is knowledge of each bank: it reaches this module
 * through the registry of `src/app.ts` (ADR-015), the fourth one.
 */
export interface InvestmentPurchaseMatcher {
  bank: string
  /** `null` when the description is not a purchase. The `type` is checked by the caller. */
  classifyInvestmentPurchase(description: string): { certain: boolean } | null
}

export type InvestmentPurchaseMatcherRegistry = InvestmentPurchaseMatcher[]

/**
 * How a movement recognized as an investment purchase is read (feature 71):
 * it adds nothing to the totals, and `certain` says whether its description
 * carries a number of shares (R10). Nothing of it is stored.
 */
export interface InvestmentPurchaseReading {
  certain: boolean
}

/** `investmentPurchase` of a listed movement (feature 71, R9); `null` on any other. */
export interface SerializedInvestmentPurchase {
  certain: boolean
}

/**
 * A movement of `GET /api/movements`: the shared shape plus `deposit`
 * (feature 57), `ownership` (feature 62) and `investmentPurchase` (feature 71).
 */
export type ListedMovement = SerializedMovement & {
  deposit: SerializedDeposit | null
  ownership: SerializedOwnership | null
  investmentPurchase: SerializedInvestmentPurchase | null
}

/** Shape of the `GET /api/movements` response since feature 36. */
export interface MovementListResponse {
  movements: ListedMovement[]
  pagination: MovementListPagination
  totals: SerializedMovementTotals
}

/** What `GET /api/movements` reads: the movement plus its embedded relations. */
export type MovementWithRelations = Movement & {
  account: Account
  category: Category | null
}

export interface EmbeddedAccount {
  id: number
  iban: string
  bank: string
  alias: string
  type: AccountType
}

export interface EmbeddedCategory {
  id: number
  name: string
  kind: CategoryKind
  parentId: number | null
}

/** Shape of the API contract: decimals as strings, dates as `YYYY-MM-DD`/ISO. */
export interface SerializedMovement {
  id: number
  type: MovementType
  bookingDate: string
  valueDate: string
  amount: string
  description: string
  balanceAfter: string | null
  currency: string
  note: string | null
  accountId: number
  categoryId: number | null
  /** Feature 60: who wrote `categoryId`; `null` exactly when it is `null` (R1). */
  categorySource: CategorySource | null
  paymentMethod: PaymentMethod | null
  origin: MovementOrigin
  status: MovementStatus
  transferId: string | null
  daySequence: number | null
  excludedFromTotals: boolean
  /** Feature 62: the human's decision on whether it is his own money moving (R10). */
  ownershipDecision: OwnershipDecision | null
  createdAt: string
  updatedAt: string
  account: EmbeddedAccount
  category: EmbeddedCategory | null
}

/**
 * Feature 74: one of the other movements that contain the text of the asked
 * one, as `GET /api/movements/:id/similar` lists it (R4). `categorySource`
 * says whether its category was set by hand, so the client can show it before
 * changing it.
 */
export interface SimilarMovement {
  movementId: number
  accountId: number
  /** As stored. */
  description: string
  /** `YYYY-MM-DD`. */
  bookingDate: string
  /** Positive decimal string with two decimals, as in `GET /api/movements`. */
  amount: string
  categoryId: number | null
  categoryName: string | null
  categorySource: CategorySource | null
}

/**
 * Feature 74: the answer of `GET /api/movements/:id/similar` (R1). `matchText`
 * is `null`, and `movements` empty, for a neutral movement or one whose
 * description gives no text (R6).
 */
export interface SimilarMovements {
  movementId: number
  matchText: string | null
  movements: SimilarMovement[]
}
