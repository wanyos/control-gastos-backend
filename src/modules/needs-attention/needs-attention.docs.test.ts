// Checks the CONTRACT of feature 72 `review-after-import` (R15) and of feature 73
// `needs-attention-checked` (R14). It reads
// `docs/api-contract.md`, not code: that document is what the frontend builds
// against, so a rule that lives only in the code does not exist for whoever
// consumes the API. Behaviour is tested in `needs-attention.test.ts`,
// `needs-attention.checks.test.ts` and `needs-attention.import.test.ts`.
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
function section(heading: string): string {
  const start = contract.indexOf(`\n${heading}\n`)
  if (start === -1) return ''
  const level = /^#+/.exec(heading)?.[0].length ?? 3
  const rest = contract.slice(start + 1 + heading.length)
  const end = rest.search(new RegExp(`\\n#{2,${level}} `))
  return end === -1 ? rest : rest.slice(0, end)
}

/** Every ```json fenced block of a markdown text, in order. */
function jsonBlocks(markdown: string): string[] {
  return [...markdown.matchAll(/^[ \t]*```json\n([\s\S]*?)^[ \t]*```/gm)].map(
    (match) => match[1] ?? '',
  )
}

const flat = (text: string) => text.replace(/\s+/g, ' ')

// Literal lists on purpose: a type is erased at runtime and what this file
// checks is the document. Same order as the route serializes them.
const listKeys = [
  'ownershipDoubtful',
  'uncertainPurchases',
  'doubtfulDeposits',
  'balanceMismatches',
  'unparsedRows',
  'ambiguousTransfers',
  'gaps',
]
const gapKeys = ['accountId', 'productId', 'bank', 'name', 'from', 'to']

type Lists = Record<string, unknown[]>

function countLists(block: Lists): number {
  return listKeys.reduce((sum, key) => sum + (block[key]?.length ?? 0), 0)
}

describe('the contract of GET /api/needs-attention and of needsAttention (feature 72)', () => {
  it('api-contract: describes GET /api/needs-attention and the needsAttention block of the import report', () => {
    // ── GET /api/needs-attention ──
    const route = section('### `GET /api/needs-attention`')
    expect(route, 'the contract has no section for GET /api/needs-attention').not.toBe('')
    const routeProse = flat(route)

    for (const key of [...listKeys, 'total', ...gapKeys]) {
      expect(routeProse).toContain(`\`${key}\``)
    }
    // It writes nothing, changes no sum, detects nothing new.
    expect(routeProse).toContain('**no escribe nada en la base**')
    expect(routeProse).toContain('**no cambia ninguna suma**')
    expect(routeProse).toContain('**No detecta nada nuevo**')
    // What each list holds: the same readings as the existing routes.
    expect(routeProse).toContain('`ownership.status: "doubtful"`')
    expect(routeProse).toContain('`investmentPurchase.certain: false`')
    expect(routeProse).toContain('`deposit.ambiguous: true`')
    expect(routeProse).toContain('`status: "pending"`')
    expect(routeProse).toContain('`GET /api/transfers/ambiguous`')
    expect(routeProse).toContain('`GET /api/last-imports`')
    // The order and how each type is resolved today.
    expect(routeProse).toContain('**Orden de cada lista**')
    expect(routeProse).toContain('**Cómo se resuelve hoy cada tipo**')
    for (const resolver of [
      '(#patch-apimovementsid)',
      '(#patch-apiimportwarningsbalance-mismatchesid)',
      '(#patch-apiimportwarningsunparsed-rowsid)',
      '(#post-apitransfers)',
    ]) {
      expect(routeProse).toContain(resolver)
    }

    const routeExamples = jsonBlocks(route)
    expect(routeExamples).toHaveLength(1)
    const example = JSON.parse(routeExamples[0] ?? '') as Lists & { total: number }
    // Feature 73 adds `checked` after `total`; its content is checked below.
    expect(Object.keys(example)).toEqual([...listKeys, 'total', 'checked'])
    expect(example.total).toBe(countLists(example))
    expect(example.total).toBeGreaterThan(0)
    for (const gap of example.gaps as Record<string, unknown>[]) {
      expect(Object.keys(gap)).toEqual(gapKeys)
      expect((gap.accountId === null) !== (gap.productId === null)).toBe(true)
    }

    // ── POST /api/import: the needsAttention block ──
    const importReport = section('### `POST /api/import`')
    expect(importReport, 'the contract has no section for POST /api/import').not.toBe('')

    const bulletStart = importReport.indexOf('- `needsAttention` (feature 72')
    expect(bulletStart, 'the import route does not describe `needsAttention`').toBeGreaterThan(-1)
    const bulletEnd = importReport.indexOf('\n> ', bulletStart)
    const bullet = importReport.slice(bulletStart, bulletEnd === -1 ? undefined : bulletEnd)
    const bulletProse = flat(bullet)

    expect(bulletProse).toContain('(#get-apineeds-attention)')
    expect(bulletProse).toContain(
      '**solo los elementos que están pendientes al terminar la importación y no lo estaban al empezarla**',
    )
    for (const key of ['newCount', 'pendingTotal', 'error']) {
      expect(bulletProse).toContain(`| \`${key}\` |`)
    }
    expect(bulletProse).toContain('**aunque queden pendientes cosas de antes**')
    expect(bulletProse).toContain('la importación **no se pierde**')
    expect(bulletProse).toContain('`newCount: 0`, `pendingTotal: null`, las siete listas vacías')

    // The failure example of the bullet.
    const failure = JSON.parse(jsonBlocks(bullet)[0] ?? '') as Lists & {
      newCount: number
      pendingTotal: number | null
      error: { code: string; message: string }
    }
    expect(Object.keys(failure)).toEqual([...listKeys, 'newCount', 'pendingTotal', 'error'])
    expect(countLists(failure)).toBe(0)
    expect(failure.newCount).toBe(0)
    expect(failure.pendingTotal).toBeNull()
    expect(Object.keys(failure.error)).toEqual(['code', 'message'])

    // The full report example carries the block, coherent with its rules.
    const report = JSON.parse(jsonBlocks(importReport)[0] ?? '') as {
      needsAttention: Lists & { newCount: number; pendingTotal: number }
    }
    const block = report.needsAttention
    expect(Object.keys(block)).toEqual([...listKeys, 'newCount', 'pendingTotal'])
    expect(block.newCount).toBe(countLists(block))
    expect(block.pendingTotal).toBeGreaterThanOrEqual(block.newCount)
  })
})

// Literal on purpose, as above: what this file checks is the document.
const checkableKeys = ['uncertainPurchases', 'doubtfulDeposits', 'gaps']
const checkKeys = ['id', 'note', 'checkedAt']
const serializedCheckKeys = [
  'id',
  'list',
  'movementId',
  'accountId',
  'productId',
  'from',
  'to',
  'note',
  'checkedAt',
]

/** The rows of the error table of a section, as `status code` strings. */
function errorRows(markdown: string): string[] {
  return [...markdown.matchAll(/^\| (\d{3}) +\| `([A-Z_]+)` +\|/gm)].map(
    (match) => `${match[1]} ${match[2]}`,
  )
}

describe('the contract of the checks of GET /api/needs-attention (feature 73)', () => {
  it('api-contract: describes the two routes of the check and the checked block', () => {
    // ── GET /api/needs-attention: the checked block ──
    const route = section('### `GET /api/needs-attention`')
    expect(route, 'the contract has no section for GET /api/needs-attention').not.toBe('')
    const routeProse = flat(route)

    expect(routeProse).toContain('| `checked` | objeto |')
    expect(routeProse).toContain('**El bloque `checked`**')
    for (const key of checkKeys) expect(routeProse).toContain(`| \`${key}\` |`)
    // A check without element shows up nowhere; a gap check covers only its ends.
    expect(routeProse).toContain('**no sale en ningún sitio**')
    expect(routeProse).toContain('**solo para ese tramo exacto**')
    expect(routeProse).toContain('**vuelve a salir como pendiente**')
    // The GET still writes nothing; the old «only the GET exists» note is gone.
    expect(routeProse).toContain('**no escribe nada en la base**')
    expect(routeProse).not.toContain('Solo existe el `GET`')
    expect(routeProse).not.toContain('**No hay ruta para')
    // The three checkable lists are resolved by checking them.
    for (const list of checkableKeys) {
      expect(routeProse).toContain(
        `| \`${list}\` | Dándo${list === 'uncertainPurchases' ? 'la' : 'lo'} por mirad`,
      )
    }
    expect(routeProse).toContain('(#post-apineeds-attentionchecks)')
    expect(routeProse).toContain('(#delete-apineeds-attentionchecksid)')

    const example = JSON.parse(jsonBlocks(route)[0] ?? '') as Lists & {
      total: number
      checked: Lists & { total: number }
    }
    const checked = example.checked
    expect(Object.keys(checked)).toEqual([...checkableKeys, 'total'])
    const checkedCount = checkableKeys.reduce((sum, key) => sum + (checked[key]?.length ?? 0), 0)
    expect(checked.total).toBe(checkedCount)
    expect(checked.total).toBeGreaterThan(0)
    // What is checked does not count in the pending total.
    expect(example.total).toBe(countLists(example))
    for (const gap of checked.gaps as Record<string, unknown>[]) {
      expect(Object.keys(gap)).toEqual([...gapKeys, 'check'])
      expect(Object.keys(gap.check as object)).toEqual(checkKeys)
    }

    // ── POST /api/needs-attention/checks ──
    const create = section('### `POST /api/needs-attention/checks`')
    expect(create, 'the contract has no section for POST /api/needs-attention/checks').not.toBe('')
    const createProse = flat(create)
    for (const field of serializedCheckKeys) {
      expect(createProse).toContain(`| \`${field}\` |`)
    }
    expect(createProse).toContain('**Respuesta 201**')
    expect(createProse).toContain('**No cambia ninguna suma**')
    expect(createProse).toContain('**tres listas que no tienen otra forma de resolverse**')
    for (const other of [
      'ownershipDoubtful',
      'balanceMismatches',
      'unparsedRows',
      'ambiguousTransfers',
    ]) {
      expect(createProse).toContain(`\`${other}\``)
    }
    expect(createProse).toContain(
      '**Solo se marca lo que la consulta enseña ahora como pendiente.**',
    )
    expect(createProse).toContain('string (máx. 500)')
    expect(errorRows(create)).toEqual(['400 VALIDATION_ERROR', '404 NOT_FOUND', '409 CONFLICT'])

    const [request, response] = jsonBlocks(create).map(
      (block) => JSON.parse(block) as Record<string, unknown>,
    )
    expect(request?.list).toBe('uncertainPurchases')
    for (const key of Object.keys(request ?? {})) {
      expect(
        serializedCheckKeys.filter((field) => field !== 'id' && field !== 'checkedAt'),
      ).toContain(key)
    }
    expect(Object.keys(response ?? {})).toEqual(serializedCheckKeys)
    expect(response?.movementId).toBe(request?.movementId)
    expect(response?.note).toBe(request?.note)

    // ── DELETE /api/needs-attention/checks/:id ──
    const remove = section('### `DELETE /api/needs-attention/checks/:id`')
    expect(
      remove,
      'the contract has no section for DELETE /api/needs-attention/checks/:id',
    ).not.toBe('')
    const removeProse = flat(remove)
    expect(removeProse).toContain('**Respuesta 204**')
    expect(removeProse).toContain('**vuelve a su lista de pendientes**')
    expect(errorRows(remove)).toEqual(['400 VALIDATION_ERROR', '404 NOT_FOUND'])

    // ── POST /api/import: the needsAttention block leaves the checked out ──
    const importReport = section('### `POST /api/import`')
    const bulletStart = importReport.indexOf('- `needsAttention` (feature 72')
    expect(bulletStart, 'the import route does not describe `needsAttention`').toBeGreaterThan(-1)
    const bulletEnd = importReport.indexOf('\n> ', bulletStart)
    const bulletProse = flat(
      importReport.slice(bulletStart, bulletEnd === -1 ? undefined : bulletEnd),
    )
    expect(bulletProse).toContain('**Lo marcado queda fuera** (feature 73)')
    expect(bulletProse).toContain('**no cuenta** en `newCount` ni en `pendingTotal`')
    expect(bulletProse).toContain('**no lleva** `checked`')
    expect(bulletProse).toContain('**borra las marcas cuyo elemento ya no se detecta**')
  })
})
