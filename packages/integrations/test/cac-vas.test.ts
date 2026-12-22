import { describe, expect, it } from 'vitest';
import {
  CacVasBusinessRegistryProvider,
  SandboxBusinessRegistryProvider,
  businessNamesMatch,
  mapEntityType,
  parseRegistrationNumber,
  parseRegistryDate,
  ProviderError,
} from '../src';

const ctx = { correlationId: 'corr-test-0001' } as never;

function fakeFetch(handler: (url: string, init: RequestInit) => { status: number; body: unknown } | Error) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: string | URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const r = handler(String(url), init);
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const cac = (impl: typeof fetch) => new CacVasBusinessRegistryProvider({ baseUrl: 'https://vasapp.oasisproducts.ng', apiKey: 'test-key-123', fetchImpl: impl });

// Sample answers copied from CAC's published VAS documentation.
const RC_SAMPLE = {
  statusCode: 200,
  status: 'OK',
  message: 'company data',
  data: {
    rc_number: '7068861',
    entity_name: '24 HOUSE OF GRAPHICS AND CAFE',
    entity_type: 'BUSINESS_NAME_FIRM',
    address: ' sultan Bello Road Unguwan Sarki Kaduna',
    registration_date: 'Wed Jul 26 12:32:04 GMT 2023',
    entity_status: 'ACTIVE',
    line_of_business: ['Computer programming, consultancy and related activities'],
  },
  success: true,
  count: 0,
};
const NAME_SAMPLE = {
  statusCode: 200,
  status: 'OK',
  message: 'company data',
  data: { rc_number: '80569782', entity_name: 'MyTest Ventures', entity_type: 'BUSINESS_NAME', address: 'Apt. 855 64673 West Ports, Legroshaven, MS 10632', registration_date: 'Thu Jul 02 13:50:56 GMT 2026', entity_status: 'ACTIVE', line_of_business: ['GENERAL TRADING', 'Agriculture Forestry & Fishing'] },
  success: true,
  count: 0,
};
const err400 = (error: string) => ({ statusCode: 400, status: 'BAD_REQUEST', message: 'invalid data', error, success: false, errors: [error] });
const err403 = (error: string) => ({ statusCode: 403, status: 'FORBIDDEN', message: 'forbidden access', error, success: false, errors: null });

describe('CAC number reading', () => {
  it.each([
    ['RC-1234567', '1234567', 'COMPANY'],
    ['rc 1234567', '1234567', 'COMPANY'],
    ['BN 2000002', '2000002', 'BUSINESS_NAME'],
    ['bn2000002', '2000002', 'BUSINESS_NAME'],
    ['IT/45678', '45678', 'INCORPORATED_TRUSTEE'],
    ['LLP-0012', '0012', 'LIMITED_LIABILITY_PARTNERSHIP'],
    ['LP 0012', '0012', 'LIMITED_PARTNERSHIP'],
    [' 7068861 ', '7068861', null],
  ])('%s → %s (%s)', (input, digits, type) => {
    expect(parseRegistrationNumber(input)).toMatchObject({ digits, prefixType: type });
  });

  it.each(['', 'ACME', 'XY 1234', 'RC', 'RC-0000', '1234567890123', 'RC 12a4'])('rejects %j', (input) => {
    expect(parseRegistrationNumber(input)).toBeNull();
  });

  it('maps CAC entity types, including ones outside the documented list', () => {
    expect(mapEntityType('BUSINESS_NAME_FIRM')).toBe('BUSINESS_NAME');
    expect(mapEntityType('INCORPORATED_TRUSTEE')).toBe('INCORPORATED_TRUSTEE');
    expect(mapEntityType('LIMITED_LIABILITY_PARTNERSHIP')).toBe('LIMITED_LIABILITY_PARTNERSHIP');
    expect(mapEntityType('SOMETHING_NEW')).toBeNull();
  });

  it('reads CAC dates', () => {
    expect(parseRegistryDate('Thu Jul 02 13:50:56 GMT 2026')).toBe('2026-07-02');
    expect(parseRegistryDate('Wed Jul 26 12:32:04 GMT 2023')).toBe('2023-07-26');
    expect(parseRegistryDate('2025-09-18')).toBe('2025-09-18');
    expect(parseRegistryDate('Fri Feb 30 10:00:00 GMT 2026')).toBeNull();
    expect(parseRegistryDate('yesterday')).toBeNull();
    expect(parseRegistryDate(undefined)).toBeNull();
  });

  it('matches business names across case, punctuation and common abbreviations', () => {
    expect(businessNamesMatch('Acme Stores Ltd.', 'ACME STORES LIMITED')).toBe(true);
    expect(businessNamesMatch('Bright & Co Nig', 'BRIGHT AND COMPANY NIGERIA')).toBe(true);
    expect(businessNamesMatch('Acme Stores', 'ACME STORES LIMITED')).toBe(false);
    expect(businessNamesMatch('', '')).toBe(false);
  });
});

describe('CAC VAS live adapter', () => {
  it('looks a business up by RC number and turns CAC’s sample answer into our shape', async () => {
    const f = fakeFetch(() => ({ status: 200, body: RC_SAMPLE }));
    const r = await cac(f.impl).lookupByNumber('7068861', ctx);
    expect(f.calls[0].url).toBe('https://vasapp.oasisproducts.ng/api/vas/validation/company/rc');
    expect(f.calls[0].init.method).toBe('POST');
    expect((f.calls[0].init.headers as Record<string, string>).X_API_KEY).toBe('test-key-123');
    expect(JSON.parse(String(f.calls[0].init.body))).toEqual({ rc_number: '7068861' });
    expect(r).toEqual({
      outcome: 'FOUND',
      business: {
        registrationNumber: '7068861',
        name: '24 HOUSE OF GRAPHICS AND CAFE',
        entityType: 'BUSINESS_NAME',
        rawEntityType: 'BUSINESS_NAME_FIRM',
        address: 'sultan Bello Road Unguwan Sarki Kaduna',
        status: 'ACTIVE',
        rawStatus: 'ACTIVE',
        registeredOn: '2023-07-26',
        lineOfBusiness: ['Computer programming, consultancy and related activities'],
      },
    });
  });

  it('reports a business that is not active', async () => {
    const f = fakeFetch(() => ({ status: 200, body: { ...RC_SAMPLE, data: { ...RC_SAMPLE.data, entity_status: 'INACTIVE' } } }));
    const r = await cac(f.impl).lookupByNumber('7068861', ctx);
    expect(r.outcome === 'FOUND' && r.business.status).toBe('INACTIVE');
  });

  it.each([
    [400, err400('company not found'), { outcome: 'NOT_FOUND' }],
    [400, err400('invalid rc_number passed'), { outcome: 'INVALID_NUMBER' }],
    [403, err403('insufficient balance to make this call.'), { outcome: 'ACCOUNT_PROBLEM', problem: 'INSUFFICIENT_BALANCE' }],
    [403, err403('permission denied'), { outcome: 'ACCOUNT_PROBLEM', problem: 'PERMISSION_DENIED' }],
    [401, { timestamp: '2026-07-14T09:53:53.606Z', path: '/api/vas/validation/company/rc', status: 401, error: 'Unauthorized', requestId: 'd466c50e-6337838' }, { outcome: 'ACCOUNT_PROBLEM', problem: 'INVALID_API_KEY' }],
  ])('maps HTTP %i to a plain outcome', async (status, body, expected) => {
    const f = fakeFetch(() => ({ status, body }));
    expect(await cac(f.impl).lookupByNumber('7068861', ctx)).toEqual(expected);
  });

  it('throws UNAVAILABLE / TIMEOUT / INVALID_RESPONSE so onboarding carries on by hand', async () => {
    await expect(cac(fakeFetch(() => ({ status: 502, body: {} })).impl).lookupByNumber('1', ctx)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    await expect(cac(fakeFetch(() => new TypeError('fetch failed')).impl).lookupByNumber('1', ctx)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    await expect(cac(fakeFetch(() => abort).impl).lookupByNumber('1', ctx)).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(cac(fakeFetch(() => ({ status: 200, body: { success: true, data: {} } })).impl).lookupByNumber('1', ctx)).rejects.toBeInstanceOf(ProviderError);
  });

  it('never calls CAC with something that is not a number', async () => {
    const f = fakeFetch(() => ({ status: 200, body: RC_SAMPLE }));
    expect(await cac(f.impl).lookupByNumber('RC-123', ctx)).toEqual({ outcome: 'INVALID_NUMBER' });
    expect(f.calls).toHaveLength(0);
  });

  it('checks a name against its RC and compares CAC’s name with ours', async () => {
    const f = fakeFetch(() => ({ status: 200, body: NAME_SAMPLE }));
    expect(await cac(f.impl).matchName('80569782', 'MYTEST VENTURES', ctx)).toEqual({ outcome: 'MATCH', registryName: 'MyTest Ventures' });
    expect(f.calls[0].url).toBe('https://vasapp.oasisproducts.ng/api/vas/validation/company/name');
    expect(JSON.parse(String(f.calls[0].init.body))).toEqual({ rc_number: '80569782', entity_name: 'MYTEST VENTURES' });
    expect(await cac(f.impl).matchName('80569782', 'Other Trading Ltd', ctx)).toEqual({ outcome: 'MISMATCH', registryName: 'MyTest Ventures' });
    const nf = fakeFetch(() => ({ status: 400, body: err400('company not found') }));
    expect(await cac(nf.impl).matchName('80569782', 'Other Trading Ltd', ctx)).toEqual({ outcome: 'MISMATCH', registryName: null });
  });

  it('names itself by environment', () => {
    expect(new CacVasBusinessRegistryProvider({ baseUrl: 'https://vasapp.cac.gov.ng', apiKey: 'k' }).name).toBe('CAC VAS (live)');
    expect(new CacVasBusinessRegistryProvider({ baseUrl: 'https://vasapp.oasisproducts.ng/', apiKey: 'k' }).name).toBe('CAC VAS (staging)');
  });
});

describe('CAC sandbox simulator', () => {
  const sim = new SandboxBusinessRegistryProvider();
  it('serves the fixed fake businesses', async () => {
    expect(await sim.lookupByNumber('1000001', ctx)).toMatchObject({ outcome: 'FOUND', business: { name: 'ACME STORES LIMITED', entityType: 'COMPANY', status: 'ACTIVE' } });
    expect(await sim.lookupByNumber('2000002', ctx)).toMatchObject({ outcome: 'FOUND', business: { entityType: 'BUSINESS_NAME', rawEntityType: 'BUSINESS_NAME_FIRM' } });
    expect(await sim.lookupByNumber('1000003', ctx)).toMatchObject({ outcome: 'FOUND', business: { status: 'INACTIVE' } });
    expect(await sim.lookupByNumber('9999999', ctx)).toEqual({ outcome: 'NOT_FOUND' });
    expect(await sim.lookupByNumber('1000402', ctx)).toEqual({ outcome: 'ACCOUNT_PROBLEM', problem: 'INSUFFICIENT_BALANCE' });
    await expect(sim.lookupByNumber('1000500', ctx)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
  it('checks names', async () => {
    expect(await sim.matchName('1000001', 'Acme Stores Ltd', ctx)).toMatchObject({ outcome: 'MATCH' });
    expect(await sim.matchName('1000001', 'SANDBOX BENEFICIARY 6781', ctx)).toMatchObject({ outcome: 'MISMATCH', registryName: 'ACME STORES LIMITED' });
  });
});
