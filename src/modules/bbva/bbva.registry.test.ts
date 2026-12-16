// How this bank is wired into the importer (feature 75): one line in the parser
// registry of `src/app.ts`, and no route of its own (feature 52).
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'

import { describe, expect, it } from 'vitest'

import { bankParsers } from '../../app.js'
import { normalizeBankName } from '../../lib/drive-structure.js'
import { buildBbvaXlsx } from './bbva.fixture.js'
import { parseBbvaStatement } from './bbva.statement.parser.js'

describe('the BBVA parser in the importer registry', () => {
  it('is in the parser registry of the composition root, with the .xlsx extension', () => {
    // This single line is what makes `POST /api/import` stop reporting the files
    // of this bank as `skipped`; `src/app.ts` is the only file of `src/` allowed
    // to name a bank (ADR-015).
    const appSource = readFileSync(new URL('../../app.ts', import.meta.url), 'utf8')

    expect(appSource).toContain(
      "{ bank: 'bbva', extensions: ['.xlsx'], parse: parseBbvaStatement }",
    )
  })

  it('is chosen by the importer for a .xlsx in the bbva folder, with this very parser', () => {
    // The importer decides with the slug of the Drive FOLDER and the extension.
    const adapter = bankParsers.find((candidate) => candidate.bank === normalizeBankName('BBVA'))

    expect(adapter).toBeDefined()
    expect(adapter?.extensions).toContain(extname('bbva-2026.XLSX').toLowerCase())
    expect(adapter?.parse).toBe(parseBbvaStatement)
  })

  it('leaves the account to the existing importer path: the file carries no IBAN', async () => {
    // No new path is written here: the statement comes out with
    // `accountIban: null`, which the importer already resolves (the single
    // registered account of the bank, or MISSING_ACCOUNT_DATA when there are
    // none or several).
    const result = await parseBbvaStatement(await buildBbvaXlsx())

    expect(result.accountIban).toBeNull()
    expect(result.movements.length).toBeGreaterThan(0)
  })
})
