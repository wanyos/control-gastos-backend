import { Prisma } from '../../generated/prisma/client.js'
import type { NeedsAttentionCheck } from '../../generated/prisma/client.js'

import { ConflictError, NotFoundError, ValidationError } from '../../errors/app-error.js'
import type { AppPrismaClient } from '../../lib/prisma.js'
import { readNeedsAttention } from './needs-attention.service.js'
import type {
  CheckableList,
  CreateNeedsAttentionCheckBody,
  NeedsAttentionCheckInfo,
  NeedsAttentionDeps,
  NeedsAttentionGap,
  SerializedNeedsAttentionCheck,
} from './needs-attention.types.js'

/** A stored check, as the table holds it. */
export type NeedsAttentionCheckRow = NeedsAttentionCheck

/** `YYYY-MM-DD` of a date-only column (midnight UTC). */
function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Midnight UTC of a `YYYY-MM-DD`, the clock of the date-only columns. */
function dayOf(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`)
}

/** Maps a stored check to the answer of `POST /api/needs-attention/checks` (R1). */
export function serializeNeedsAttentionCheck(
  row: NeedsAttentionCheckRow,
): SerializedNeedsAttentionCheck {
  return {
    id: row.id,
    list: row.list,
    movementId: row.movementId,
    accountId: row.accountId,
    productId: row.productId,
    from: row.gapFrom === null ? null : isoDay(row.gapFrom),
    to: row.gapTo === null ? null : isoDay(row.gapTo),
    note: row.note,
    checkedAt: row.checkedAt.toISOString(),
  }
}

/** What an element of the `checked` block carries of its check (R4). */
export function checkInfo(row: NeedsAttentionCheckRow): NeedsAttentionCheckInfo {
  return { id: row.id, note: row.note, checkedAt: row.checkedAt.toISOString() }
}

/** Key of a checked movement: the list plus the movement id (design §5). */
export function movementCheckKey(list: CheckableList, movementId: number): string {
  return `${list}:${movementId}`
}

/** Key of a gap: whose it is plus both ends, as `YYYY-MM-DD` (design §5). */
export function gapCheckKey(gap: {
  accountId: number | null
  productId: number | null
  from: string
  to: string
}): string {
  const owner = gap.accountId === null ? `product:${gap.productId}` : `account:${gap.accountId}`
  return `${owner}:${gap.from}:${gap.to}`
}

/**
 * The key a stored check is matched by against the detected elements; `null`
 * for a row that cannot match anything (a gap check missing an end).
 */
export function storedCheckKey(row: NeedsAttentionCheckRow): string | null {
  if (row.list === 'gaps') {
    if (row.gapFrom === null || row.gapTo === null) return null
    return gapCheckKey({
      accountId: row.accountId,
      productId: row.productId,
      from: isoDay(row.gapFrom),
      to: isoDay(row.gapTo),
    })
  }
  return row.movementId === null ? null : movementCheckKey(row.list, row.movementId)
}

/** All the checks, so `readNeedsAttention` can split its lists. Only `findMany`. */
export async function readNeedsAttentionChecks(
  prisma: AppPrismaClient,
): Promise<NeedsAttentionCheckRow[]> {
  return prisma.needsAttentionCheck.findMany({ orderBy: { id: 'asc' } })
}

const movementFields = ['movementId'] as const
const gapFields = ['accountId', 'productId', 'from', 'to'] as const

/**
 * The combinations of design §3 the JSON schema does not express (R7): a
 * movement list takes `movementId` and nothing of a gap; `gaps` takes exactly
 * one of `accountId` / `productId`, `from` and `to`, and no `movementId`.
 */
function assertValidCombination(body: CreateNeedsAttentionCheckBody): void {
  const present = (field: keyof CreateNeedsAttentionCheckBody) => body[field] !== undefined

  if (body.list === 'gaps') {
    for (const field of movementFields) {
      if (present(field)) throw new ValidationError(`'${field}' is not allowed for list 'gaps'`)
    }
    if (present('accountId') === present('productId')) {
      throw new ValidationError(
        "A check of 'gaps' needs exactly one of 'accountId' and 'productId'",
      )
    }
    if (!present('from') || !present('to')) {
      throw new ValidationError("A check of 'gaps' needs 'from' and 'to'")
    }
    return
  }

  if (!present('movementId')) {
    throw new ValidationError(`A check of '${body.list}' needs 'movementId'`)
  }
  for (const field of gapFields) {
    if (present(field)) {
      throw new ValidationError(`'${field}' is not allowed for list '${body.list}'`)
    }
  }
}

/**
 * Checks one element (R1). It validates the combination of the body (R7), then
 * reads `GET /api/needs-attention` as it is now: the element must be in its
 * pending list (else 409 if it is already checked, R9, or 404 if it is not
 * detected, R8). So a check is never born on something the read does not show.
 * The unique keys of the table cover the race between the read and the insert:
 * a `P2002` is also a 409.
 */
export async function createNeedsAttentionCheck(
  prisma: AppPrismaClient,
  deps: NeedsAttentionDeps,
  body: CreateNeedsAttentionCheckBody,
): Promise<SerializedNeedsAttentionCheck> {
  assertValidCombination(body)

  const now = await readNeedsAttention(prisma, deps)
  const note = body.note ?? null

  let data: Prisma.NeedsAttentionCheckUncheckedCreateInput
  if (body.list === 'gaps') {
    const wanted = gapCheckKey({
      accountId: body.accountId ?? null,
      productId: body.productId ?? null,
      from: body.from as string,
      to: body.to as string,
    })
    const matches = (gap: NeedsAttentionGap) => gapCheckKey(gap) === wanted
    if (now.checked.gaps.some(matches)) {
      throw new ConflictError('This gap is already checked')
    }
    if (!now.gaps.some(matches)) {
      throw new NotFoundError('This gap is not pending in GET /api/needs-attention')
    }
    data = {
      list: 'gaps',
      accountId: body.accountId ?? null,
      productId: body.productId ?? null,
      gapFrom: dayOf(body.from as string),
      gapTo: dayOf(body.to as string),
      note,
    }
  } else {
    const list = body.list
    const movementId = body.movementId as number
    const matches = (movement: { id: number }) => movement.id === movementId
    if (now.checked[list].some(matches)) {
      throw new ConflictError(`This movement is already checked in '${list}'`)
    }
    if (!now[list].some(matches)) {
      throw new NotFoundError(`This movement is not pending in '${list}'`)
    }
    data = { list, movementId, note }
  }

  try {
    const row = await prisma.needsAttentionCheck.create({ data })
    return serializeNeedsAttentionCheck(row)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError('This element is already checked')
    }
    throw error
  }
}

/** Removes a check (R5); `404` if there is none with that id (R6). */
export async function deleteNeedsAttentionCheck(
  prisma: AppPrismaClient,
  id: number,
): Promise<void> {
  const { count } = await prisma.needsAttentionCheck.deleteMany({ where: { id } })
  if (count === 0) throw new NotFoundError('Check not found')
}

/**
 * Deletes the checks whose element is no longer detected (R12): those whose id
 * is not in `matchedIds` (the ids of `checked` of a read that did not fail) and
 * that were created before `readStartedAt`, so a check created while that read
 * ran is never taken for one without element.
 */
export async function deleteStaleNeedsAttentionChecks(
  prisma: AppPrismaClient,
  matchedIds: number[],
  readStartedAt: Date,
): Promise<void> {
  await prisma.needsAttentionCheck.deleteMany({
    where: { id: { notIn: matchedIds }, checkedAt: { lt: readStartedAt } },
  })
}
