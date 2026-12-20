'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Input } from '@araf/ui';
import { api } from '@/lib/api';
import { Icon } from './icons';

/**
 * CAC lookup inside the existing "CAC registration number" field. Same field, label and layout:
 * the lookup runs when the officer leaves the field or presses Enter, and everything it says goes
 * in the field's hint line. Nothing pops up, so nothing below the field moves.
 */

export type CacLookupStatus = 'FOUND' | 'INACTIVE' | 'NOT_FOUND' | 'INVALID_NUMBER' | 'UNAVAILABLE' | 'ACCOUNT_PROBLEM' | 'RATE_LIMITED';

export interface CacBusiness {
  name: string;
  entity_type: string | null;
  entity_type_label: string | null;
  address: string;
  status: 'ACTIVE' | 'INACTIVE' | 'UNKNOWN';
  registered_on: string | null;
  line_of_business: string[];
  category: string | null;
}

export interface CacLookupResponse {
  status: CacLookupStatus;
  message: string | null;
  check_id: string | null;
  prefix_type?: string | null;
  prefix_type_label?: string | null;
  business?: CacBusiness | null;
}

/** "12 Allen Avenue, Ikeja, Lagos" → "Ikeja, Lagos". */
const place = (address: string) => {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join(', ') : address;
};

const norm = (s: string | undefined | null) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Lookups that failed for reasons other than the number itself: the officer can retry. */
const RETRYABLE: CacLookupStatus[] = ['UNAVAILABLE', 'ACCOUNT_PROBLEM', 'RATE_LIMITED'];

export function useCacLookup(opts: { initialNumber?: string; initiallyChecked?: boolean } = {}) {
  const [result, setResult] = useState<CacLookupResponse | null>(null);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  /** The number the current result belongs to (a result for another number is never sent). */
  const lookedUp = useRef<string | null>(opts.initiallyChecked ? norm(opts.initialNumber) : null);
  const inFlight = useRef<string | null>(null);

  const reset = () => {
    setResult(null);
    setAnswer(null);
    setFailed(false);
  };

  const run = async (raw: string, force = false) => {
    const n = norm(raw);
    if (!n || (!force && n === lookedUp.current) || inFlight.current === n) return null;
    inFlight.current = n;
    try {
      const r = await api.post<CacLookupResponse>('/api/admin/business-checks/lookup', { number: raw.trim() });
      lookedUp.current = n;
      setResult(r);
      setAnswer(null);
      setFailed(RETRYABLE.includes(r.status));
      return r;
    } catch {
      lookedUp.current = n;
      setResult({ status: 'UNAVAILABLE', message: 'We can’t reach CAC right now. Carry on and fill in the details by hand.', check_id: null });
      setAnswer(null);
      setFailed(true);
      return null;
    } finally {
      inFlight.current = null;
    }
  };

  /** Call when the number changes: a result for an old number is dropped at once. */
  const onNumberChange = (raw: string) => {
    if (result && norm(raw) !== lookedUp.current) {
      reset();
      lookedUp.current = null;
    }
  };

  /** What to send with the save: only a check for the number being saved. */
  const linkFor = (raw: string) => (result?.check_id && norm(raw) === lookedUp.current ? { cac_check_id: result.check_id, ...(answer !== null ? { cac_confirmed: answer } : {}) } : {});

  return { result, answer, setAnswer, failed, run, onNumberChange, linkFor };
}

export type CacLookup = ReturnType<typeof useCacLookup>;

/** The existing text input, plus a small retry icon at its right edge only after a failed lookup. */
export function CacNumberInput({ lookup, value, onChange, onFound, inputProps }: {
  lookup: CacLookup;
  value: string;
  onChange: (v: string) => void;
  onFound?: (r: CacLookupResponse) => void;
  inputProps: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; autoComplete?: string };
}) {
  const go = async (force = false) => {
    const r = await lookup.run(value, force);
    if (r) onFound?.(r);
  };
  return (
    <div className="relative">
      <Input
        {...inputProps}
        type="text"
        value={value}
        className={lookup.failed ? 'pr-10' : undefined}
        onChange={(e) => { onChange(e.target.value); lookup.onNumberChange(e.target.value); }}
        onBlur={() => void go()}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void go(); } }}
      />
      {lookup.failed && (
        <button
          type="button"
          aria-label="Retry the CAC check"
          title="Retry the CAC check"
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          onClick={() => void go(true)}
        >
          {Icon.refresh('h-4 w-4')}
        </button>
      )}
    </div>
  );
}

/** The hint line under the CAC number field. Falls back to the field's usual hint. */
export function cacHint(lookup: CacLookup, fallback: ReactNode, onAnswer: (yes: boolean) => void): ReactNode {
  const r = lookup.result;
  if (!r) return fallback;
  const b = r.business;
  if (r.status === 'FOUND' && b) {
    if (lookup.answer === true) return <span aria-live="polite">CAC verified: {b.name}</span>;
    if (lookup.answer === false) return <span aria-live="polite">Not confirmed — fill in the details by hand.</span>;
    const link = 'font-medium text-gold-strong underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-sm';
    return (
      <span aria-live="polite">
        Found: {b.name} · {b.status === 'ACTIVE' ? 'Active' : 'Status not given'}{b.address ? ` · ${place(b.address)}` : ''} —{' '}
        <button type="button" className={link} onClick={() => onAnswer(true)}>Yes, that’s us</button>
        {' · '}
        <button type="button" className={link} onClick={() => onAnswer(false)}>No, wrong business</button>
      </span>
    );
  }
  if (r.status === 'INACTIVE' && b) return <span aria-live="polite">Found: {b.name} · {r.message}</span>;
  return <span aria-live="polite">{r.message}</span>;
}

/** Hint for a field the CAC answer fills: "From CAC" while it holds CAC's value, otherwise "CAC: <value>". */
export function fromCacHint(cacValue: string | undefined, current: string, fallback?: ReactNode): ReactNode {
  if (!cacValue) return fallback;
  return norm(current) === norm(cacValue) ? 'From CAC' : `CAC: ${cacValue}`;
}
