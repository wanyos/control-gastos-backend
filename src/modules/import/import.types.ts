import type { AccountType } from '../../generated/prisma/client.js'

import type { ParsedStatement, UnparsedRow } from '../../lib/parsed-statement.js'
import type { CategorizationResult } from '../category-rules/category-rules.types.js'
import type { ProductImportResult } from '../investments/investments.types.js'
import type { ConfirmAllMovementsResult } from '../movements/movements.types.js'
import type { ImportNeedsAttention } from '../needs-attention/needs-attention.types.js'
import type { TransferDetectionResult } from '../transfers/transfers.types.js'
import type { BalanceMismatch } from './import.balance.service.js'

/**
 * What the importer needs to know about a bank to read one of its files. The
 * importer knows NO bank: the registry is injected from `src/app.ts` (the
 * composition root), so adding a bank is adding one line there.
 */
export interface BankParserAdapter {
  /** Slug of the bank: the same normalized name as its Drive folder. */
  bank: string
  /** Extensions this parser reads, lowercase and with the dot. */
  extensions: string[]
  parse(content: Buffer): ParsedStatement | Promise<ParsedStatement>
}

export type BankParserRegistry = BankParserAdapter[]

/** The account the movements of a file went to, and how it was obtained. */
export interface AccountReport {
  id: number
  iban: string
  bank: string
  alias: string
  type: AccountType
  /** `true` when this run created it from the IBAN carried by the file. */
  created: boolean
  /** Which values were defaulted, so the report says with what data it was created. */
  appliedDefaults: { alias: boolean; type: boolean }
  /**
   * The anchor the account holds AFTER this file (feature 31, R1..R3), as a
   * decimal string, or `null` when the account is still unanchored. It is not
   * necessarily the anchor this file offered: a file that arrives at an already
   * anchored account reports the anchor that was already there, because R3
   * forbids overwriting it.
   */
  balanceAnchor: string | null
}

/** The stable error code plus a sanitized message (never a token or a secret). */
export interface FileErrorReport {
  code: string
  message: string
}

interface FileReportBase {
  bank: string
  year: string
  fileId: string
  name: string
  /** A file only ever moves to `procesados/` after its movements are stored. */
  movedToProcessed: boolean
}

/** No parser for the bank, or an extension that parser does not read (R14). */
export interface SkippedFileReport extends FileReportBase {
  status: 'skipped'
  reason: string
}

/** A file the importer did try to import, whether it succeeded or not. */
export interface AttemptedFileReport extends FileReportBase {
  status: 'imported' | 'failed'
  account: AccountReport | null
  imported: number
  duplicates: number
  /** `true` when THIS file anchored the account (feature 31, R1, R2). */
  anchored: boolean
  /** Rows already stored whose missing per-line balance this file filled (R12). */
  balancesFilled: number
  /** How many rows the parser could not interpret, and which ones (R2, R11). */
  unparsedCount: number
  unparsedRows: UnparsedRow[]
  /** What the two checks of feature 32 found in THIS file; `[]` when nothing. */
  balanceMismatches: BalanceMismatch[]
  error?: FileErrorReport
}

/**
 * What a PRODUCT file left in the database (feature 26). Its own shape, not a
 * nullable branch of the statement one: a product file brings no movement, no
 * account and no unread row, so every counter of a statement would be a zero
 * that means nothing. `created` is what tells "it has been stored" apart from
 * "the same thing has been stored again" (R13).
 */
export interface ProductResult {
  status: 'imported' | 'failed'
  product: ProductImportResult['product'] | null
  snapshot: ProductImportResult['snapshot'] | null
  error?: FileErrorReport
}

/** A product file the importer did try to import, whether it succeeded or not. */
export interface AttemptedProductFileReport extends FileReportBase, ProductResult {}

/** Which file of THIS run stored each (bank, name, date). In memory, one per run. */
export interface StoredProductFileRef {
  year: string
  name: string
}

export type ProductFilesStoredInRun = Map<string, StoredProductFileRef>

export type ImportedFileReport =
  SkippedFileReport | AttemptedFileReport | AttemptedProductFileReport

/** Outcome of one import run: the totals plus the report of every file seen. */
export interface ImportRunResult {
  importedCount: number
  duplicateCount: number
  unparsedCount: number
  failedCount: number
  skippedCount: number
  /** Descuadres found in the WHOLE run, so a zero closes the matter at a glance. */
  balanceMismatchCount: number
  /**
   * Product files stored in the WHOLE run (feature 45): every product file with
   * `status: 'imported'`, whether it created the product or wrote it again.
   * `importedCount` keeps counting movements only, so a month with nothing but
   * product files no longer reads as "0 imported".
   */
  importedProductCount: number
  /** Files of the WHOLE run that anchored their account (`anchored: true`). */
  anchoredCount: number
  /** Sum of `balancesFilled` over the WHOLE run. */
  balanceFilledCount: number
  files: ImportedFileReport[]
  /**
   * What the transfer detection did after the file loop (feature 40). Always
   * present, with zeros and `[]` when there was nothing: "nothing was found"
   * and "nothing was looked at" must not read the same (like `balanceMismatches`).
   */
  transfers: TransferDetectionResult
  /**
   * What the categorization run did after the transfer detection (feature 43,
   * R12). Same rule as `transfers`: always present, with zeros and `[]` when
   * nothing was eligible or nothing matched.
   */
  categorization: CategorizationResult
  /**
   * What the closing step did after the categorization run (2026-10-16): it
   * calls `confirmAllMovements` with the two seed categories `Otros gastos`
   * (expense) and `Otros ingresos` (income), looked up by name among the root
   * categories. The rules run first so they keep priority; whatever no rule
   * recognized gets the generic category, and everything pending is confirmed.
   * Always present: `null` when one of the two categories is missing (nothing
   * is written then) or when the step failed (see `closingError`).
   */
  closing: ConfirmAllMovementsResult | null
  /** Present only when the closing step failed; the import itself stands. */
  closingError?: { code: string; message: string }
  /**
   * What became pending during this import (feature 72, R11–R14): the seven
   * lists of `GET /api/needs-attention` read before the file loop and after the
   * closing step, keeping only what is in the second read and not in the first.
   * Always present. If either read fails, the import stands and the block comes
   * with `newCount: 0`, `pendingTotal: null`, empty lists and `error`.
   */
  needsAttention: ImportNeedsAttention
}

/**
 * The minimum a file report needs for the totals of a run to be computed
 * (feature 25). It is structural so the three kinds of report share the
 * arithmetic without sharing the shape: a skipped one carries no counters at all.
 */
export interface FileCounts {
  status: 'imported' | 'failed' | 'skipped'
  imported?: number
  duplicates?: number
  unparsedCount?: number
  /**
   * Optional on purpose (feature 32): a skipped file and a product file carry
   * none, and `totals()` must count them as zero without them pretending to be
   * statements.
   */
  balanceMismatches?: BalanceMismatch[]
  /**
   * Optional for the same reason (feature 45): only a statement report carries
   * them, and a `failed` one carries `false` and `0` because a file that fails
   * anchors and fills nothing.
   */
  anchored?: boolean
  balancesFilled?: number
  /**
   * Only a product report carries it (feature 45). `null` when the product file
   * failed, so "there is a product" is what tells a stored product file apart.
   */
  product?: ProductImportResult['product'] | null
}

/**
 * What happened to ONE file once parsed, mapped and stored, with Drive left
 * out (feature 25). The Drive half adds the file id and whether it moved.
 */
export interface StatementResult {
  status: 'imported' | 'failed'
  account: AccountReport | null
  imported: number
  duplicates: number
  /**
   * `true` when THIS file is the one that anchored the account (feature 31).
   * `false` covers the two cases that must not be told apart here: the file
   * brought no balance, or the account was already anchored and R3 kept it.
   */
  anchored: boolean
  /**
   * How many rows already in the database got their missing per-line balance
   * filled by this file (feature 31, R12). Never counts a row whose balance was
   * already stored: those are left alone (R13).
   */
  balancesFilled: number
  unparsedCount: number
  unparsedRows: UnparsedRow[]
  /**
   * The descuadres the two checks of feature 32 found in THIS file (R6). ALWAYS
   * an array, `[]` when there was none: an `undefined` would make "nothing was
   * found" and "nothing was checked" look the same to whoever reads the report,
   * and they are not the same thing.
   */
  balanceMismatches: BalanceMismatch[]
  error?: FileErrorReport
}
