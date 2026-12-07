/**
 * Schema of `GET /api/needs-attention` (feature 72). There are NO parameters:
 * `additionalProperties: false` with no properties makes Fastify's validator
 * DISCARD any unknown parameter before the handler runs, same behaviour as
 * `GET /api/last-imports`.
 *
 * The response schema names the nine keys of the answer but leaves the
 * elements of each list open (`additionalProperties: true`): a response schema
 * serializes by omission, and every element must keep EXACTLY the shape of the
 * route it comes from (`GET /api/movements`, `GET /api/import/warnings`,
 * `GET /api/transfers/ambiguous`), none of which has a response schema. A field
 * added there later travels here too. The shape is fixed by
 * `needs-attention.types.ts` (checked by `tsc`) and by the tests.
 */
const openList = {
  type: 'array',
  items: { type: 'object', additionalProperties: true },
} as const

const gapSchema = {
  type: 'object',
  required: ['accountId', 'productId', 'bank', 'name', 'from', 'to'],
  properties: {
    accountId: { type: ['integer', 'null'] },
    productId: { type: ['integer', 'null'] },
    bank: { type: 'string' },
    name: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
  },
} as const

/** What an element of the `checked` block carries of its check (F73 R4). */
const checkInfoSchema = {
  type: 'object',
  required: ['id', 'note', 'checkedAt'],
  properties: {
    id: { type: 'integer' },
    note: { type: ['string', 'null'] },
    checkedAt: { type: 'string' },
  },
} as const

/**
 * Feature 73: the checked elements of the three checkable lists. The movement
 * lists stay open for the same reason as above (and so `check` travels too); a
 * gap names its fields, `check` included.
 */
const checkedSchema = {
  type: 'object',
  required: ['uncertainPurchases', 'doubtfulDeposits', 'gaps', 'total'],
  properties: {
    uncertainPurchases: openList,
    doubtfulDeposits: openList,
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        required: [...gapSchema.required, 'check'],
        properties: { ...gapSchema.properties, check: checkInfoSchema },
      },
    },
    total: { type: 'integer' },
  },
} as const

export const getNeedsAttentionSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {},
  },
  response: {
    200: {
      type: 'object',
      required: [
        'ownershipDoubtful',
        'uncertainPurchases',
        'doubtfulDeposits',
        'balanceMismatches',
        'unparsedRows',
        'ambiguousTransfers',
        'gaps',
        'total',
        'checked',
      ],
      properties: {
        ownershipDoubtful: openList,
        uncertainPurchases: openList,
        doubtfulDeposits: openList,
        balanceMismatches: openList,
        unparsedRows: openList,
        ambiguousTransfers: openList,
        gaps: { type: 'array', items: gapSchema },
        total: { type: 'integer' },
        checked: checkedSchema,
      },
    },
  },
} as const

/**
 * Body of `POST /api/needs-attention/checks` (feature 73). The schema checks
 * types, the three checkable lists and the length of `note` (R7, R10); which
 * fields go with which list (design §3) is checked by the service with a
 * `ValidationError`, because a `oneOf` of AJV gives unreadable messages.
 *
 * `additionalProperties: false` alone would silently STRIP an unknown property
 * (see `src/lib/strict-body.ts`): the route also runs
 * `assertOnlyAllowedBodyProperties` with the set below.
 */
export const createNeedsAttentionCheckSchema = {
  body: {
    type: 'object',
    required: ['list'],
    additionalProperties: false,
    properties: {
      list: { type: 'string', enum: ['uncertainPurchases', 'doubtfulDeposits', 'gaps'] },
      movementId: { type: 'integer', minimum: 1 },
      accountId: { type: 'integer', minimum: 1 },
      productId: { type: 'integer', minimum: 1 },
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date' },
      note: { type: ['string', 'null'], maxLength: 500 },
    },
  },
} as const

/** Derived from the schema so the allow-list and the schema cannot diverge. */
export const createNeedsAttentionCheckBodyProperties: ReadonlySet<string> = new Set(
  Object.keys(createNeedsAttentionCheckSchema.body.properties),
)

/** `DELETE /api/needs-attention/checks/:id` (feature 73, R5, R6). */
export const deleteNeedsAttentionCheckSchema = {
  params: {
    type: 'object',
    required: ['id'],
    additionalProperties: false,
    properties: {
      id: { type: 'integer', minimum: 1 },
    },
  },
} as const
