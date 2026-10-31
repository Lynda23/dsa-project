import { randomBytes, randomUUID } from 'node:crypto';

// 32 characters (no 0/O or 1/I) so codes read aloud at the door are not confused.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newId() {
  return randomUUID();
}

// 32 characters divides 256 evenly, so byte % 32 has zero bias.
export function newReference(length = 8) {
  const bytes = randomBytes(length);
  let code = '';
  for (const byte of bytes) {
    code += ALPHABET[byte % ALPHABET.length];
  }
  return code;
}

export const referenceCode = newReference;