import { randomBytes } from 'crypto';

/** Generates a unique, human-friendly reference number, e.g. INQ-7F3A9C2B. */
export function generateReferenceNumber(prefix: 'INQ' | 'QTE'): string {
  return `${prefix}-${randomBytes(4).toString('hex').toUpperCase()}`;
}
