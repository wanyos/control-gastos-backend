import type { ParsedStatement } from '../../lib/parsed-statement.js'

/**
 * This bank does NOT declare its own movement shape: the contract every bank
 * parser returns lives in `src/lib/parsed-statement.ts` (feature 11, ADR-013) and
 * a guardian of `architecture.test.ts` rejects any second declaration of
 * `ParsedMovement`, `UnparsedRow` or `ParsedMovementType`.
 *
 * The export is a `.xlsx` whose table starts in column B with NINE columns:
 * `F.Valor | Fecha | Concepto | Movimiento | Importe | Divisa | Disponible |
 * Divisa | Observaciones`. What the movements carry (feature 75):
 *
 * - `Fecha` → `bookingDate` and `F.Valor` → `valueDate`, although `F.Valor` comes
 *   first in the file.
 * - `Concepto` and `Movimiento` → `description`, joined by one space; when one of
 *   them is empty, only the other one.
 * - `Importe` → `amount`, sign included.
 * - The FIRST `Divisa`, the one right after `Importe` → `currency`.
 * - `Disponible` → `balance`, the running balance of that line.
 *
 * `Observaciones` and the second `Divisa` are not read. The IBAN of the account
 * (`accountIban`) is always `null`: the file does not carry it and no line is
 * written by hand, so the importer uses the single account of this bank. The
 * balance OF THE ACCOUNT (`accountBalance`) is always `null` too: the file
 * carries the balance on every line instead.
 */
export type BbvaStatementResult = ParsedStatement<'bbva'>
