// Checks the DOCUMENTS that tell the human or an agent how to apply migrations
// (maintenance change of 2026-12-07, report in
// progress/implementations/db-migrate-script.md).
//
// `pnpm run prisma:migrate` runs `prisma migrate dev`, which compares the schema
// with the database before applying. The column `descriptionSearch` of `Movement`
// (feature 47) is GENERATED ALWAYS ... STORED, written by hand in its migration
// because Prisma 7 cannot express it, so that comparison always produces a false
// `ALTER COLUMN "descriptionSearch" DROP DEFAULT` that PostgreSQL rejects. Applying
// the migrations that already exist is `pnpm run db:migrate` (`prisma migrate
// deploy`), which compares nothing.
//
// Telling «create a migration» from «apply the migrations» by reading a sentence
// is not reliable, so this test forbids ANY mention of `prisma:migrate` in
// `README.md` and `docs/*.md`, except two lines that describe the script for
// what it is (creating a new migration):
// - the row of the script table of `README.md`;
// - the line «Crear una migración nueva» of `docs/stack.md`.
// `docs/roadmap.md` is left out: it tells what happened on 2026-12-07.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const repoRoot = fileURLToPath(new URL('../', import.meta.url))

/** A file of the repository, with its line endings normalized to `\n`. */
function read(relativePath: string): string {
  return readFileSync(join(repoRoot, relativePath), 'utf8').replace(/\r\n/g, '\n')
}

/** `README.md` and every `docs/*.md` except `docs/roadmap.md`, as repo-relative paths. */
function checkedDocuments(): string[] {
  const docs = readdirSync(join(repoRoot, 'docs'))
    .filter((name) => name.endsWith('.md') && name !== 'roadmap.md')
    .map((name) => `docs/${name}`)
  return ['README.md', ...docs]
}

/** The only lines allowed to name `prisma:migrate`, by file and by how they start. */
const allowedLineStarts: Record<string, string> = {
  'README.md': '| `pnpm run prisma:migrate`',
  'docs/stack.md': '- **Crear una migración nueva',
}

const scriptMention = /prisma:migrate/

describe('documents that apply migrations', () => {
  it('names `prisma:migrate` only in the two lines that describe it as creating a migration', () => {
    const offenders: string[] = []
    for (const file of checkedDocuments()) {
      read(file)
        .split('\n')
        .forEach((line, index) => {
          if (!scriptMention.test(line)) return
          const allowedStart = allowedLineStarts[file]
          if (allowedStart !== undefined && line.trim().startsWith(allowedStart)) return
          offenders.push(`${file}:${index + 1}: ${line.trim()}`)
        })
    }

    expect(offenders).toEqual([])
  })

  it('defines `db:migrate` as `prisma migrate deploy` in package.json', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }

    expect(pkg.scripts['db:migrate']).toBe('prisma migrate deploy')
  })

  it('tells how to apply migrations with `pnpm run db:migrate` in README.md and docs/stack.md', () => {
    expect(read('README.md')).toContain('pnpm run db:migrate')
    expect(read('docs/stack.md')).toContain('pnpm run db:migrate')
  })
})
