import ExcelJS from 'exceljs'

/**
 * Test helper (not a test): builds a synthetic statement `.xlsx` with the layout
 * of this bank's export, in memory, with exceljs. Every figure, description and
 * date here is INVENTED: nothing is copied from the real export (feature 75). No
 * test touches the network.
 *
 * The layout mirrors the real export (verified on 2026-12-16): one worksheet named
 * `Informe BBVA` with an embedded image, a title merged over D2:G2, the date the
 * report was generated in D3, row 4 empty, the header in row 5 starting at column
 * B, and the data rows below it, the most recent first. Dates are TEXT
 * `dd/mm/aaaa`; the amount and the balance are NUMBERS with their sign.
 */

/**
 * The nine columns of the real export, in the order the bank writes them, from
 * column B. The comment on each line is what it holds -- and it also keeps the
 * privacy guardian of feature 14 from reading this list as a sentence copied out
 * of his data: the column NAMES are the bank's format, not a datum of the human's.
 */
export const bbvaHeaders = [
  'F.Valor', // B · fecha valor
  'Fecha', // C · fecha contable
  'Concepto', // D
  'Movimiento', // E
  'Importe', // F · con signo
  'Divisa', // G · la del importe, la que se lee
  'Disponible', // H · saldo tras la línea
  'Divisa', // I · la del saldo, no se lee
  'Observaciones', // J · no se lee
]

/** A cell of a data row; `null` leaves it empty. */
export type BbvaCell = string | number | null

/** A data row, or `null` for a fully empty row. */
export type BbvaRow = BbvaCell[] | null

export interface BbvaRowInput {
  valueDate: BbvaCell
  bookingDate: BbvaCell
  concept: BbvaCell
  movement: BbvaCell
  amount: BbvaCell
  balance: BbvaCell
  currency?: BbvaCell
  notes?: BbvaCell
}

/** One data row in the column order of `bbvaHeaders`. */
export function bbvaRow(input: BbvaRowInput): BbvaCell[] {
  const currency = input.currency === undefined ? 'EUR' : input.currency
  return [
    input.valueDate,
    input.bookingDate,
    input.concept,
    input.movement,
    input.amount,
    currency,
    input.balance,
    currency,
    input.notes === undefined ? input.movement : input.notes,
  ]
}

/**
 * The sample, most recent first. Read from the bottom up, each `Disponible` is the
 * one below plus its own `Importe`, as in the real export. 13/11/2026 has two
 * movements, so the order inside a day is exercised; the oldest line has a value
 * date different from its booking date.
 */
export function bbvaSampleRows(): BbvaRow[] {
  return [
    bbvaRow({
      valueDate: '14/11/2026',
      bookingDate: '14/11/2026',
      concept: 'Recibo Telefonia Ficticia',
      movement: 'Adeudo domiciliado',
      amount: -37.61,
      balance: 1696.96,
    }),
    bbvaRow({
      valueDate: '13/11/2026',
      bookingDate: '13/11/2026',
      concept: 'Cafeteria Inventada',
      movement: 'Pago con tarjeta',
      amount: -4.35,
      balance: 1734.57,
    }),
    bbvaRow({
      valueDate: '13/11/2026',
      bookingDate: '13/11/2026',
      concept: 'Nomina Empresa Ficticia',
      movement: 'Transferencia recibida',
      amount: 1450.18,
      balance: 1738.92,
    }),
    bbvaRow({
      valueDate: '11/11/2026',
      bookingDate: '12/11/2026',
      concept: 'Libreria Inventada',
      movement: 'Pago con tarjeta',
      amount: -23.9,
      balance: 288.74,
    }),
  ]
}

export interface BbvaXlsxFixture {
  /** Header cells, written from column B; defaults to the nine real column names. */
  headers?: string[]
  /** Data rows, written from column B below the header. Defaults to `bbvaSampleRows()`. */
  rows?: BbvaRow[]
  /** 1-based row of the header. The real export writes it in row 5. */
  headerRowNumber?: number
  /** Leave out the title, the generation date and the image above the table. */
  withoutPreamble?: boolean
}

/** A 1x1 transparent PNG, standing in for the logo the real export embeds. */
const imagePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

export async function buildBbvaXlsx(fixture: BbvaXlsxFixture = {}): Promise<Buffer> {
  const headerRowNumber = fixture.headerRowNumber ?? 5
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet('Informe BBVA')

  if (!fixture.withoutPreamble) {
    const image = workbook.addImage({
      // exceljs types `buffer` as its own Buffer; the runtime takes Node's.
      buffer: imagePng as unknown as ExcelJS.Buffer,
      extension: 'png',
    })
    worksheet.addImage(image, 'A1:B3')
    worksheet.getCell('D2').value = 'Últimos movimientos'
    worksheet.mergeCells('D2:G2')
    worksheet.getCell('D3').value = 'Fecha de generación del informe: 15/11/2026'
  }

  const firstColumn = 2
  ;(fixture.headers ?? bbvaHeaders).forEach((header, index) => {
    worksheet.getCell(headerRowNumber, firstColumn + index).value = header
  })

  ;(fixture.rows ?? bbvaSampleRows()).forEach((cells, rowIndex) => {
    for (const [index, value] of (cells ?? []).entries()) {
      if (value !== null) {
        worksheet.getCell(headerRowNumber + 1 + rowIndex, firstColumn + index).value = value
      }
    }
  })

  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer as ArrayBuffer)
}
