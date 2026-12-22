import type { BusinessEntityType } from './interfaces';

/**
 * Pure helpers for CAC business checks, shared by the simulator, the live adapter and the API.
 */

/** Prefix → entity type. LLP is listed (and matched) before LP. */
const PREFIXES: Array<[string, BusinessEntityType]> = [
  ['LLP', 'LIMITED_LIABILITY_PARTNERSHIP'],
  ['LP', 'LIMITED_PARTNERSHIP'],
  ['RC', 'COMPANY'],
  ['BN', 'BUSINESS_NAME'],
  ['IT', 'INCORPORATED_TRUSTEE'],
];

export interface ParsedRegistrationNumber {
  /** Digits only — what is sent to CAC (its documented examples carry no prefix). */
  digits: string;
  /** The prefix the officer typed, if any. */
  prefix: string | null;
  /** Entity type implied by the prefix; null for digits only. */
  prefixType: BusinessEntityType | null;
}

/**
 * Read a CAC number as an officer types it: "RC-1234567", "rc 1234567", "BN2000002", "LLP/0012",
 * "1234567". Returns null when it is not a CAC number (unknown prefix, no digits, too long).
 */
export function parseRegistrationNumber(input: string): ParsedRegistrationNumber | null {
  const s = input.trim().toUpperCase().replace(/[\s.\-_/:#]+/g, '');
  const m = /^([A-Z]*)(\d+)$/.exec(s);
  if (!m) return null;
  const [, letters, digits] = m;
  if (digits.length > 12 || /^0+$/.test(digits)) return null;
  if (!letters) return { digits, prefix: null, prefixType: null };
  const hit = PREFIXES.find(([p]) => p === letters);
  return hit ? { digits, prefix: hit[0], prefixType: hit[1] } : null;
}

/** CAC's `entity_type` → ours. Unknown values give null (the raw value is kept separately). */
export function mapEntityType(raw: string): BusinessEntityType | null {
  const t = raw.trim().toUpperCase();
  if (t === 'COMPANY') return 'COMPANY';
  // CAC's sample responses also use BUSINESS_NAME_FIRM.
  if (t === 'BUSINESS_NAME' || t.startsWith('BUSINESS_NAME_')) return 'BUSINESS_NAME';
  if (t === 'INCORPORATED_TRUSTEE') return 'INCORPORATED_TRUSTEE';
  if (t === 'LIMITED_PARTNERSHIP') return 'LIMITED_PARTNERSHIP';
  if (t === 'LIMITED_LIABILITY_PARTNERSHIP') return 'LIMITED_LIABILITY_PARTNERSHIP';
  return null;
}

export const ENTITY_TYPE_LABELS: Record<BusinessEntityType, string> = {
  COMPANY: 'Company',
  BUSINESS_NAME: 'Business name',
  INCORPORATED_TRUSTEE: 'Incorporated trustee',
  LIMITED_PARTNERSHIP: 'Limited partnership',
  LIMITED_LIABILITY_PARTNERSHIP: 'Limited liability partnership',
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * CAC dates look like "Thu Jul 02 13:50:56 GMT 2026" (and sometimes "2025-09-18").
 * Returns YYYY-MM-DD, or null when the value cannot be read.
 */
export function parseRegistryDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  let y: number, mo: number, d: number;
  if (iso) {
    [y, mo, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else {
    const m = /^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+\d{2}:\d{2}:\d{2}\s+[A-Z]{2,5}\s+(\d{4})$/.exec(s);
    if (!m) return null;
    mo = MONTHS.indexOf(m[1].toUpperCase()) + 1;
    [d, y] = [Number(m[2]), Number(m[3])];
    if (!mo) return null;
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const WORD_FORMS: Record<string, string> = { LTD: 'LIMITED', CO: 'COMPANY', NIG: 'NIGERIA', NIGERIAN: 'NIGERIA', ENT: 'ENTERPRISES', ENTERPRISE: 'ENTERPRISES', INTL: 'INTERNATIONAL', SVCS: 'SERVICES', '&': 'AND' };

/** Normalise a business name for comparison: case, punctuation, spacing and common abbreviations. */
export function normaliseBusinessName(name: string): string {
  return name
    .toUpperCase()
    .replace(/&/g, ' & ')
    .replace(/[^A-Z0-9& ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => WORD_FORMS[w] ?? w)
    .join(' ');
}

/** True when two business names are the same after normalisation (e.g. "Acme Stores Ltd." = "ACME STORES LIMITED"). */
export function businessNamesMatch(a: string, b: string): boolean {
  const x = normaliseBusinessName(a);
  return x.length > 0 && x === normaliseBusinessName(b);
}
