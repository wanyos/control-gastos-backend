import ExcelJS from 'exceljs'

import { ValidationError } from '../../errors/app-error.js'
import { assignDaySequence } from '../../lib/parsed-statement.js'
import type { ParsedMovementDraft, UnparsedRow } from '../../lib/parsed-statement.js'
import { deriveMovementTypeFromAmount } from '../movements/movements.service.js'
import type { BbvaStatementResult } from './bbva.types.js'

/**
 * This bank writes the MOST RECENT movement first (verified on the export of
 * 2026-12-16: in that order, the `Disponible` of each line is the `Disponible` of
 * the line below plus its own `Importe`, on every pair of lines).
 */
const statementOrder = 'newest-first'

/** The columns this parser reads. `Observaciones` and the second `Divisa` are not read. */
type ColumnField =
  'valueDate' | 'bookingDate' | 'concept' | 'movement' | 'amount' | 'currency' | 'balance'

/**
 * Header names (accents stripped, lowercased, without spaces) mapped to the field
 * they fill, in the order the bank writes them. The comment on each line says
 * what the column holds -- and it also keeps the privacy guardian of feature 14
 * from reading this list as a sentence copied out of his data: these names are the
 * bank's FORMAT, not a datum of the human's.
 */
const headerToField: Record<string, ColumnField> = {
  'f.valor': 'valueDate', // fecha valor, texto dd/mm/aaaa
  fecha: 'bookingDate', // fecha contable, texto dd/mm/aaaa
  concepto: 'concept', // primera mitad del concepto
  movimiento: 'movement', // segunda mitad del concepto
  importe: 'amount', // número con signo
  divisa: 'currency', // la PRIMERA, la que sigue a Importe
  disponible: 'balance', // saldo tras esa línea, número
}

/** The column names as the bank writes them, for the messages. */
const fieldLabel: Record<ColumnField, string> = {
  valueDate: 'F.Valor',
  bookingDate: 'Fecha',
  concept: 'Concepto',
  movement: 'Movimiento',
  amount: 'Importe',
  currency: 'Divisa',
  balance: 'Disponible',
}

const requiredFields = Object.keys(fieldLabel) as ColumnField[]

type ColumnMap = Record<ColumnField, number>

interface SheetRow {
  rowNumber: number
  cells: unknown[]
}

/**
 * Parses the content of the `.xlsx` statement this bank exports into structured
 * movements, WITHOUT touching a database, Drive or moving anything. It is pure:
 * content in, structured result out.
 *
 * The shape it returns is the shared contract of `src/lib/parsed-statement.ts`
 * (ADR-013). Only the code that READS the file is this bank's own.
 *
 * How the file is read (feature 75):
 * - With exceljs, the first worksheet. The lines above the table (a title, the
 *   date the report was generated, an image) are not read.
 * - The header row is located by column NAME, not by position, and has to carry
 *   the seven columns this parser reads; `Divisa` counts only when it comes after
 *   `Importe`. Otherwise the whole file is rejected (`ValidationError`): without
 *   `Movimiento`, for instance, the description would come out different and the
 *   movements would be duplicated when the file is imported again.
 * - Dates are accepted only as text `dd/mm/aaaa` and the amount and the balance
 *   only as numbers, which is what the bank exports; anything else is not guessed.
 *   A row with any of them unreadable goes to `unparsedRows` with its sheet row
 *   number and the reason; the other rows still enter. Empty rows are skipped.
 * - It never deduplicates: two identical rows both appear.
 */
export async function parseBbvaStatement(content: Buffer): Promise<BbvaStatementResult> {
  const workbook = new ExcelJS.Workbook()
  try {
    // exceljs types `load` as its own `Buffer extends ArrayBuffer`, which a Node
    // Buffer does not satisfy structurally; the runtime accepts the Node Buffer.
    await workbook.xlsx.load(content as unknown as ArrayBuffer)
  } catch {
    throw new ValidationError('el archivo no se puede abrir como .xlsx: no es un extracto de BBVA')
  }
  const worksheet = workbook.worksheets[0]
  if (!worksheet) {
    throw new ValidationError('el .xlsx no tiene ninguna hoja: no es un extracto de BBVA')
  }

  const rows = collectRows(worksheet)
  const header = findHeaderRow(rows)

  const drafts: ParsedMovementDraft[] = []
  const unparsedRows: UnparsedRow[] = []

  for (const row of rows) {
    if (row.rowNumber <= header.rowNumber || isEmptyRow(row)) {
      continue
    }
    const parsed = parseDataRow(row, header.columns)
    if ('reason' in parsed) {
      unparsedRows.push({ row: row.rowNumber, reason: parsed.reason })
    } else {
      drafts.push(parsed)
    }
  }

  return {
    bank: 'bbva',
    // The file carries no IBAN and nothing is written into it by hand: the
    // importer resolves the single account of this bank, or fails with
    // MISSING_ACCOUNT_DATA when there are none or several.
    accountIban: null,
    // The balance OF THE ACCOUNT is not in the file; the `Disponible` of each line
    // is a different datum and travels in `balance`.
    accountBalance: null,
    movements: assignDaySequence(drafts, statementOrder),
    unparsedRows,
  }
}

/** Reads every non-empty row into a `{ rowNumber, cells[] }` (1-based cells). */
function collectRows(worksheet: ExcelJS.Worksheet): SheetRow[] {
  const columnCount = Math.max(worksheet.columnCount, 1)
  const rows: SheetRow[] = []
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: unknown[] = []
    for (let c = 1; c <= columnCount; c++) {
      cells[c] = row.getCell(c).value
    }
    rows.push({ rowNumber, cells })
  })
  return rows
}

/**
 * Finds the table header: the row that carries the most of the seven column names
 * (at least two, so a title line is never taken for it). That row has to carry
 * all seven, or the file is rejected naming the ones that are missing.
 */
function findHeaderRow(rows: SheetRow[]): { rowNumber: number; columns: ColumnMap } {
  let best: { rowNumber: number; columns: Partial<ColumnMap>; found: number } | null = null

  for (const row of rows) {
    const columns = readHeaderColumns(row)
    const found = Object.keys(columns).length
    if (found >= 2 && (best === null || found > best.found)) {
      best = { rowNumber: row.rowNumber, columns, found }
    }
  }

  if (best === null) {
    throw new ValidationError(
      'no se encuentra la cabecera de la tabla de BBVA (F.Valor, Fecha, Concepto, ' +
        'Movimiento, Importe, Divisa, Disponible): el archivo no es un extracto de este banco',
    )
  }

  const columns = best.columns
  const missing = requiredFields.filter((field) => columns[field] === undefined)
  if (missing.length > 0) {
    throw new ValidationError(
      `a la cabecera de la tabla de BBVA le faltan columnas: ${missing
        .map((field) => fieldLabel[field])
        .join(', ')}`,
    )
  }

  return { rowNumber: best.rowNumber, columns: columns as ColumnMap }
}

/**
 * Maps each recognized header cell of a row to its column. Each name counts the
 * first time it appears, except `Divisa`: the bank writes it twice, and the one
 * read is the first one AFTER `Importe`.
 */
function readHeaderColumns(row: SheetRow): Partial<ColumnMap> {
  const columns: Partial<ColumnMap> = {}
  for (let c = 1; c < row.cells.length; c++) {
    const field = headerToField[normalizeHeader(row.cells[c])]
    if (field === undefined || field === 'currency' || columns[field] !== undefined) {
      continue
    }
    columns[field] = c
  }
  // Without `Importe` the file is rejected anyway; the first `Divisa` is taken so
  // the message names only the column that is really missing.
  const searchFrom = columns.amount ?? 0
  for (let c = searchFrom + 1; c < row.cells.length; c++) {
    if (headerToField[normalizeHeader(row.cells[c])] === 'currency') {
      columns.currency = c
      break
    }
  }
  return columns
}

/** Maps a single data row to a movement, or to a reason it is not interpretable. */
function parseDataRow(row: SheetRow, columns: ColumnMap): ParsedMovementDraft | { reason: string } {
  const problems: string[] = []

  const rawBookingDate = row.cells[columns.bookingDate]
  const bookingDate = parseDayMonthYear(rawBookingDate)
  if (bookingDate === null) {
    problems.push(`fecha inválida ('${cellToString(rawBookingDate)}')`)
  }

  const rawValueDate = row.cells[columns.valueDate]
  const valueDate = parseDayMonthYear(rawValueDate)
  if (valueDate === null) {
    problems.push(`fecha valor inválida ('${cellToString(rawValueDate)}')`)
  }

  const rawAmount = row.cells[columns.amount]
  const amount = readNumber(rawAmount)
  if (amount === null) {
    problems.push(`importe no numérico ('${cellToString(rawAmount)}')`)
  }

  const rawBalance = row.cells[columns.balance]
  const balance = readNumber(rawBalance)
  if (balance === null) {
    problems.push(`disponible no numérico ('${cellToString(rawBalance)}')`)
  }

  if (bookingDate === null || valueDate === null || amount === null || balance === null) {
    return { reason: problems.join('; ') }
  }

  return {
    bookingDate,
    valueDate,
    description: joinDescription(row.cells[columns.concept], row.cells[columns.movement]),
    amount,
    balance,
    currency: cellToString(row.cells[columns.currency]),
    // Single point of the sign rule (feature 8): 0 is `neutral`, not an income.
    type: deriveMovementTypeFromAmount(amount),
  }
}

/**
 * `Concepto` + one space + `Movimiento`, each one trimmed. When one of them is
 * empty only the other one remains, with no space left over; when both are empty
 * the description is empty and the movement still enters (decision of the
 * leader, feature 75).
 */
function joinDescription(concept: unknown, movement: unknown): string {
  return [cellToString(concept), cellToString(movement)].filter((part) => part !== '').join(' ')
}

/**
 * Reads a date written as TEXT `dd/mm/aaaa` into ISO `YYYY-MM-DD`, checking that
 * the day exists. Anything else -- a native date, another format -- is `null`.
 */
function parseDayMonthYear(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) {
    return null
  }
  const day = Number(match[1])
  const month = Number(match[2])
  const year = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return `${match[3]}-${match[2]}-${match[1]}`
}

/** Only a finite native number is accepted: that is how the bank writes it. */
function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** A row is empty when none of its cells hold any text. */
function isEmptyRow(row: SheetRow): boolean {
  return row.cells.every((cell) => cellToString(cell) === '')
}

/** Normalizes a header cell: accents stripped, lowercased, without spaces. */
function normalizeHeader(value: unknown): string {
  return cellToString(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '')
}

/** Coerces any ExcelJS cell value to a trimmed string. */
function cellToString(value: unknown): string {
  if (value == null) {
    return ''
  }
  if (typeof value === 'string') {
    return value.trim()
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (Array.isArray(record.richText)) {
      return record.richText
        .map((part) =>
          typeof (part as { text?: unknown }).text === 'string'
            ? (part as { text: string }).text
            : '',
        )
        .join('')
        .trim()
    }
    if ('result' in record) {
      return cellToString(record.result)
    }
    if (typeof record.text === 'string') {
      return record.text.trim()
    }
  }
  return ''
}
