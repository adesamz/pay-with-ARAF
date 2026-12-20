import {
  ProviderError,
  type BusinessLookupResult,
  type BusinessNameMatchResult,
  type BusinessRegistryProvider,
  type CallContext,
  type RegisteredBusiness,
  type RegistryAccountProblem,
} from '../interfaces';
import { businessNamesMatch, mapEntityType, parseRegistryDate } from '../business-registry';

/**
 * CAC VAS Validation API — per the published documentation
 * (https://documenter.getpostman.com/view/54596520/2sBY4VJcUc, read 20 Dec 2026).
 *
 *   Base URL     staging https://vasapp.oasisproducts.ng · production https://vasapp.cac.gov.ng
 *   Auth         header X_API_KEY on every request
 *   POST /api/vas/validation/company/rc     { rc_number }
 *   POST /api/vas/validation/company/name   { rc_number, entity_name }
 *     200 → { statusCode, status:"OK", message, data: { rc_number, entity_name, entity_type, address,
 *             registration_date ("Wed Jul 26 12:32:04 GMT 2023"), entity_status, line_of_business[] },
 *             success:true, count }
 *   400 → { status:"BAD_REQUEST", error:"company not found" | "invalid rc_number passed" | …, success:false }
 *   401 → { status:401, error:"Unauthorized", … }                    (invalid API key)
 *   403 → { status:"FORBIDDEN", error:"insufficient balance to make this call." | "permission denied" }
 *
 * Only these two endpoints are used. The documentation gives no example of a name that does not
 * match its RC, so `matchName` compares the name CAC returns with ours and treats "company not
 * found" as a mismatch.
 */
const P = 'CAC';
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');

export const CAC_STAGING_HOST = 'vasapp.oasisproducts.ng';
export const CAC_PRODUCTION_HOST = 'vasapp.cac.gov.ng';

export interface CacVasOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** CAC's `data` object → our RegisteredBusiness (null when the essentials are missing). */
export function parseCacCompany(data: unknown): RegisteredBusiness | null {
  const d = obj(data);
  const name = str(d.entity_name, 200);
  const number = str(d.rc_number, 20);
  if (!name || !number) return null;
  const rawType = str(d.entity_type, 60);
  const rawStatus = str(d.entity_status, 40);
  const lob = Array.isArray(d.line_of_business) ? d.line_of_business : Array.isArray(d.lineOfBusiness) ? d.lineOfBusiness : [];
  return {
    registrationNumber: number,
    name,
    entityType: mapEntityType(rawType),
    rawEntityType: rawType,
    address: str(d.address, 400).replace(/\s+/g, ' '),
    status: !rawStatus ? 'UNKNOWN' : rawStatus.toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
    rawStatus,
    registeredOn: parseRegistryDate(d.registration_date),
    lineOfBusiness: lob.map((x) => str(x, 120)).filter(Boolean).slice(0, 10),
  };
}

type Answer =
  | { kind: 'OK'; data: unknown }
  | { kind: 'NOT_FOUND' }
  | { kind: 'INVALID_NUMBER' }
  | { kind: 'ACCOUNT_PROBLEM'; problem: RegistryAccountProblem };

export class CacVasBusinessRegistryProvider implements BusinessRegistryProvider {
  readonly name: string;
  constructor(private readonly opts: CacVasOptions) {
    const host = new URL(opts.baseUrl).host;
    this.name = host === CAC_PRODUCTION_HOST ? 'CAC VAS (live)' : host === CAC_STAGING_HOST ? 'CAC VAS (staging)' : `CAC VAS (${host})`;
  }

  private async post(path: string, body: Record<string, string>): Promise<Answer> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.opts.timeoutMs ?? 8_000);
    let res: Response;
    let json: Record<string, unknown>;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${this.opts.baseUrl.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { X_API_KEY: this.opts.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      json = obj(await res.json().catch(() => null));
    } catch (e) {
      throw new ProviderError(P, (e as Error).name === 'AbortError' ? 'TIMEOUT' : 'UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
    const error = str(json.error, 300).toLowerCase();
    if (res.status === 401) return { kind: 'ACCOUNT_PROBLEM', problem: 'INVALID_API_KEY' };
    if (res.status === 403) return { kind: 'ACCOUNT_PROBLEM', problem: error.includes('balance') ? 'INSUFFICIENT_BALANCE' : 'PERMISSION_DENIED' };
    if (res.status === 400 && error.includes('not found')) return { kind: 'NOT_FOUND' };
    if (res.status === 400 && error.includes('rc_number')) return { kind: 'INVALID_NUMBER' };
    if (res.status === 429 || res.status >= 500) throw new ProviderError(P, 'UNAVAILABLE', `HTTP ${res.status}`);
    if (res.status !== 200 || json.success !== true) throw new ProviderError(P, 'INVALID_RESPONSE', `HTTP ${res.status}`);
    return { kind: 'OK', data: json.data };
  }

  async lookupByNumber(registrationNumber: string, _ctx: CallContext): Promise<BusinessLookupResult> {
    if (!/^\d{1,12}$/.test(registrationNumber)) return { outcome: 'INVALID_NUMBER' };
    const a = await this.post('/api/vas/validation/company/rc', { rc_number: registrationNumber });
    if (a.kind === 'ACCOUNT_PROBLEM') return { outcome: 'ACCOUNT_PROBLEM', problem: a.problem };
    if (a.kind === 'NOT_FOUND') return { outcome: 'NOT_FOUND' };
    if (a.kind === 'INVALID_NUMBER') return { outcome: 'INVALID_NUMBER' };
    const business = parseCacCompany(a.data);
    if (!business) throw new ProviderError(P, 'INVALID_RESPONSE', 'company data missing');
    return { outcome: 'FOUND', business };
  }

  async matchName(registrationNumber: string, name: string, _ctx: CallContext): Promise<BusinessNameMatchResult> {
    if (!/^\d{1,12}$/.test(registrationNumber)) return { outcome: 'INVALID_NUMBER' };
    const a = await this.post('/api/vas/validation/company/name', { rc_number: registrationNumber, entity_name: name.trim().slice(0, 200) });
    if (a.kind === 'ACCOUNT_PROBLEM') return { outcome: 'ACCOUNT_PROBLEM', problem: a.problem };
    if (a.kind === 'NOT_FOUND') return { outcome: 'MISMATCH', registryName: null };
    if (a.kind === 'INVALID_NUMBER') return { outcome: 'INVALID_NUMBER' };
    const business = parseCacCompany(a.data);
    if (!business) throw new ProviderError(P, 'INVALID_RESPONSE', 'company data missing');
    return businessNamesMatch(name, business.name) ? { outcome: 'MATCH', registryName: business.name } : { outcome: 'MISMATCH', registryName: business.name };
  }
}
