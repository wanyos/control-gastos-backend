// Checks the CONTRACT of feature 74 `categorize-similar` (R14). It reads
// `docs/api-contract.md`, not code: that document is what the frontend builds
// against. Behaviour is tested in `movements.similar.test.ts`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

const contract = readFileSync(join(repoRoot, 'docs', 'api-contract.md'), 'utf8').replace(
  /\r\n/g,
  '\n',
)

/** From a heading line to the next heading of the same level or above. */
function section(text: string, heading: string): string {
  const start = text.indexOf(`\n${heading}\n`)
  if (start === -1) return ''
  const level = /^#+/.exec(heading)?.[0].length ?? 3
  const rest = text.slice(start + 1 + heading.length)
  const end = rest.search(new RegExp(`\\n#{2,${level}} `))
  return end === -1 ? rest : rest.slice(0, end)
}

const flat = (text: string) => text.replace(/\s+/g, ' ')

describe('docs/api-contract.md — GET /api/movements/:id/similar (feature 74)', () => {
  it('api-contract: describes GET /api/movements/:id/similar and how to use it with PATCH /api/movements', () => {
    const heading = '### `GET /api/movements/:id/similar`'
    const similar = section(contract, heading)
    expect(similar, 'the contract has no section for GET /api/movements/:id/similar').not.toBe('')
    const text = flat(similar)

    // ── Placed between GET /api/movements and PATCH /api/movements ──
    const listingAt = contract.indexOf('\n### `GET /api/movements`\n')
    const similarAt = contract.indexOf(`\n${heading}\n`)
    const bulkAt = contract.indexOf('\n### `PATCH /api/movements`\n')
    expect(listingAt).toBeGreaterThan(-1)
    expect(similarAt).toBeGreaterThan(listingAt)
    expect(bulkAt).toBeGreaterThan(similarAt)

    // ── Read only ──
    expect(text).toContain('**no categoriza nada**')
    expect(text).toContain(
      '**no escribe nada** en la base (ni movimientos, tampoco su `updatedAt`, ni reglas, ni categorías)',
    )

    // ── Where the text comes from, and when it is null ──
    expect(text).toContain('con los mismos cinco pasos de')
    expect(text).toContain('(#get-apicategory-rulessuggestions)')
    expect(text).toContain('«Cómo se saca el texto propuesto»')
    expect(text).toContain('incluido su mínimo de 5 caracteres')
    expect(text).toContain('Es **`null`** cuando el movimiento es `neutral`')
    expect(text).toContain('entonces `movements` es `[]`')

    // ── What enters the list ──
    expect(text).toContain('Todos los **otros** movimientos del **mismo `type`**')
    expect(text).toContain('cualquier `categorySource`**: también los puestos a mano (`"manual"`)')
    expect(text).toContain('también los que no cuentan en las sumas')
    expect(text).toContain('**No entra nunca el propio movimiento pedido** ni uno de otro `type`')
    expect(text).toContain('Si ninguno lo contiene, `movements: []`')
    expect(text).toContain('**completa, sin acotar ni paginar**')
    expect(text).toContain('**mismo orden que [`GET /api/movements`](#get-apimovements)**')

    // ── Response: example and every field ──
    expect(similar).toContain('"matchText": "papeleria inventada"')
    for (const field of [
      'movementId',
      'matchText',
      'movements',
      'movements[].movementId',
      'movements[].accountId',
      'movements[].description',
      'movements[].bookingDate',
      'movements[].amount',
      'movements[].categoryId',
      'movements[].categoryName',
      'movements[].categorySource',
    ]) {
      const row = similar.split('\n').find((line) => line.startsWith(`| \`${field}\` |`))
      expect(row, `no row for ${field}`).toBeDefined()
    }

    // ── How it is used with PATCH /api/movements ──
    const usageAt = similar.indexOf('**Cómo se usa.**')
    expect(usageAt, 'the section has no «Cómo se usa» part').toBeGreaterThan(-1)
    const usage = flat(similar.slice(usageAt))
    expect(usage).toContain(
      '[`PATCH /api/movements`](#patch-apimovements) con `ids` = el movimiento pedido más los de `movements` que se hayan elegido',
    )
    expect(usage).toContain(
      '`categorySource: "manual"` (así que **ninguna regla los vuelve a mover**)',
    )
    expect(usage).toContain('los de la lista que no se mandan **no cambian**')
    expect(usage).toContain('Ninguna suma cambia')
    expect(usage).toContain('200 ids por petición')
    expect(usage).toContain('comparando el `categoryId` de cada elemento')
    expect(usage).toContain('[`POST /api/category-rules`](#post-apicategory-rules)')

    // ── Errors ──
    const errorRow400 = similar.split('\n').find((line) => line.startsWith('| 400 '))
    expect(errorRow400).toContain('`VALIDATION_ERROR`')
    const errorRow404 = similar.split('\n').find((line) => line.startsWith('| 404 '))
    expect(errorRow404).toContain('`NOT_FOUND`')

    // ── GET /api/movements points to it ──
    const listing = flat(section(contract, '### `GET /api/movements`'))
    expect(listing).toContain(
      'Desde la feature 74 `categorize-similar` (2026-12-16), para saber qué otros movimientos contienen el mismo texto',
    )
    expect(listing).toContain('[`GET /api/movements/:id/similar`](#get-apimovementsidsimilar)')
  })
})
