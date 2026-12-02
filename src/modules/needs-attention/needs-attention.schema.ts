/**
 * Schema of `GET /api/needs-attention` (feature 72). There are NO parameters:
 * `additionalProperties: false` with no properties makes Fastify's validator
 * DISCARD any unknown parameter before the handler runs, same behaviour as
 * `GET /api/last-imports`.
 *
 * The response schema names the eight keys of the answer but leaves the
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
      },
    },
  },
} as const
