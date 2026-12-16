import { describe, expect, it } from 'vitest'

import { ValidationError } from '../../errors/app-error.js'
import { bbvaHeaders, bbvaRow, buildBbvaXlsx, type BbvaRowInput } from './bbva.fixture.js'
import { parseBbvaStatement } from './bbva.statement.parser.js'

const sample = async () => parseBbvaStatement(await buildBbvaXlsx())

/** A valid row of 20/11/2026 with whatever the test changes. */
function rowOn(overrides: Partial<BbvaRowInput>) {
  return bbvaRow({
    valueDate: '20/11/2026',
    bookingDate: '20/11/2026',
    concept: 'Panaderia Inventada',
    movement: 'Pago con tarjeta',
    amount: -2.85,
    balance: 731.26,
    ...overrides,
  })
}

async function rejectionOf(content: Promise<Buffer> | Buffer): Promise<unknown> {
  return parseBbvaStatement(await content).then(
    () => null,
    (error: unknown) => error,
  )
}

describe('parseBbvaStatement — the sample', () => {
  it('returns one movement per data row, in file order, with no IBAN and no account balance', async () => {
    const result = await sample()

    expect(result.bank).toBe('bbva')
    expect(result.accountIban).toBeNull()
    expect(result.accountBalance).toBeNull()
    expect(result.unparsedRows).toEqual([])
    expect(result.movements).toHaveLength(4)
  })

  it('fills every field of the first movement from its columns', async () => {
    expect((await sample()).movements[0]).toEqual({
      bookingDate: '2026-11-14',
      valueDate: '2026-11-14',
      description: 'Recibo Telefonia Ficticia Adeudo domiciliado',
      amount: -37.61,
      balance: 1696.96,
      currency: 'EUR',
      type: 'expense',
      daySequence: 1,
    })
  })

  it('numbers the movements of a day from the oldest, which is the lowest in the file', async () => {
    const result = await sample()

    expect(
      result.movements.map((movement) => [movement.bookingDate, movement.daySequence]),
    ).toEqual([
      ['2026-11-14', 1],
      ['2026-11-13', 2],
      ['2026-11-13', 1],
      ['2026-11-12', 1],
    ])
  })
})

describe('parseBbvaStatement — the description', () => {
  it('joins Concepto and Movimiento with a single space', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [rowOn({ concept: '  Panaderia Inventada  ', movement: ' Pago con tarjeta ' })],
      }),
    )

    expect(result.movements[0].description).toBe('Panaderia Inventada Pago con tarjeta')
  })

  it('keeps only the other column when Concepto or Movimiento is empty', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [
          rowOn({ concept: null, movement: 'Comision de mantenimiento' }),
          rowOn({ concept: 'Farmacia Ficticia', movement: '   ' }),
        ],
      }),
    )

    expect(result.movements.map((movement) => movement.description)).toEqual([
      'Comision de mantenimiento',
      'Farmacia Ficticia',
    ])
  })

  it('enters the movement with an empty description when both columns are empty', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({ rows: [rowOn({ concept: null, movement: null, notes: null })] }),
    )

    expect(result.unparsedRows).toEqual([])
    expect(result.movements).toHaveLength(1)
    expect(result.movements[0].description).toBe('')
  })

  it('does not read Observaciones', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({ rows: [rowOn({ notes: 'Nota Que No Se Guarda' })] }),
    )

    expect(result.movements[0].description).toBe('Panaderia Inventada Pago con tarjeta')
    expect(JSON.stringify(result)).not.toContain('Nota Que No Se Guarda')
  })
})

describe('parseBbvaStatement — dates, amount, balance and currency', () => {
  it('takes bookingDate from Fecha and valueDate from F.Valor', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [rowOn({ valueDate: '18/11/2026', bookingDate: '19/11/2026' })],
      }),
    )

    expect(result.movements[0].bookingDate).toBe('2026-11-19')
    expect(result.movements[0].valueDate).toBe('2026-11-18')
  })

  it('derives expense and income from the sign of Importe', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [
          rowOn({ amount: 63.47, balance: 734.11 }),
          rowOn({ amount: -2.85, balance: 670.64 }),
          rowOn({ amount: 0, balance: 673.49 }),
        ],
      }),
    )

    expect(result.movements.map((movement) => [movement.amount, movement.type])).toEqual([
      [63.47, 'income'],
      [-2.85, 'expense'],
      [0, 'neutral'],
    ])
  })

  it('takes the balance from Disponible and the currency from the Divisa right after Importe', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [
          [
            '20/11/2026',
            '20/11/2026',
            'Panaderia Inventada',
            'Pago con tarjeta',
            -2.85,
            'EUR',
            731.26,
            'USD',
            'Pago con tarjeta',
          ],
        ],
      }),
    )

    expect(result.movements[0].balance).toBe(731.26)
    expect(result.movements[0].currency).toBe('EUR')
  })
})

describe('parseBbvaStatement — rows it cannot read', () => {
  it('reports an unreadable row with its sheet row number and reason and keeps the others', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [
          rowOn({ concept: 'Primera Inventada' }),
          rowOn({ amount: 'menos tres' }),
          rowOn({ bookingDate: '31/11/2026' }),
          rowOn({ concept: 'Ultima Inventada', balance: '731,26' }),
          rowOn({ concept: 'Despues Inventada' }),
        ],
      }),
    )

    // Header in row 5, so the data rows are 6 to 10.
    expect(result.unparsedRows).toEqual([
      { row: 7, reason: "importe no numérico ('menos tres')" },
      { row: 8, reason: "fecha inválida ('31/11/2026')" },
      { row: 9, reason: "disponible no numérico ('731,26')" },
    ])
    expect(result.movements.map((movement) => movement.description)).toEqual([
      'Primera Inventada Pago con tarjeta',
      'Despues Inventada Pago con tarjeta',
    ])
  })

  it('accepts dates only as text dd/mm/aaaa', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [rowOn({ valueDate: '2026-11-20' }), rowOn({ valueDate: '20/11/26' })],
      }),
    )

    expect(result.movements).toEqual([])
    expect(result.unparsedRows.map((row) => row.row)).toEqual([6, 7])
  })

  it('skips empty rows without reporting them', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({
        rows: [
          rowOn({ concept: 'Antes Inventada' }),
          null,
          ['  ', '', null, null, null, null, null, null, null],
          rowOn({ concept: 'Despues Inventada' }),
        ],
      }),
    )

    expect(result.unparsedRows).toEqual([])
    expect(result.movements).toHaveLength(2)
  })

  it('reads the table without the lines and the image above it', async () => {
    const result = await parseBbvaStatement(
      await buildBbvaXlsx({ withoutPreamble: true, headerRowNumber: 1 }),
    )

    expect(result.movements).toHaveLength(4)
    expect(result.unparsedRows).toEqual([])
  })
})

describe('parseBbvaStatement — files that are not this statement', () => {
  it('rejects an xlsx without the BBVA header', async () => {
    const error = await rejectionOf(
      buildBbvaXlsx({ headers: ['Fecha contable', 'Descripción', 'Saldo'] }),
    )

    expect(error).toBeInstanceOf(ValidationError)
    expect((error as ValidationError).message).toContain('BBVA')
    expect((error as ValidationError).message).toContain('cabecera')
  })

  it('rejects a file that is not an xlsx, naming BBVA', async () => {
    const error = await rejectionOf(Buffer.from('Fecha;Importe\n20/11/2026;-2,85\n', 'utf8'))

    expect(error).toBeInstanceOf(ValidationError)
    expect((error as ValidationError).message).toContain('BBVA')
    expect((error as ValidationError).message).toContain('.xlsx')
  })

  it('rejects the file when any of the seven columns it reads is missing', async () => {
    const read = ['F.Valor', 'Fecha', 'Concepto', 'Movimiento', 'Importe', 'Divisa', 'Disponible']
    const messages: string[] = []

    for (const name of read) {
      // Drop that column from the header and from every row, keeping the rest.
      const drop = (index: number) =>
        name === 'Divisa' ? index !== 5 && index !== 7 : bbvaHeaders[index] !== name
      const headers = bbvaHeaders.filter((_, index) => drop(index))
      const rows = [rowOn({})].map((cells) => cells.filter((_, index) => drop(index)))

      const error = await rejectionOf(buildBbvaXlsx({ headers, rows }))

      expect(error, name).toBeInstanceOf(ValidationError)
      messages.push((error as ValidationError).message)
    }

    expect(messages).toEqual(
      read.map((name) => `a la cabecera de la tabla de BBVA le faltan columnas: ${name}`),
    )
  })

  it('does not take a Divisa written before Importe as the currency column', async () => {
    const headers = [
      'Divisa',
      'F.Valor',
      'Fecha',
      'Concepto',
      'Movimiento',
      'Importe',
      'Disponible',
    ]

    const error = await rejectionOf(buildBbvaXlsx({ headers, rows: [] }))

    expect((error as ValidationError).message).toBe(
      'a la cabecera de la tabla de BBVA le faltan columnas: Divisa',
    )
  })
})
