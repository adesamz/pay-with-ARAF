import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Redis from 'ioredis';
import { createHarness, staff, type Harness, type PortalAgent } from './harness';

/** CAC business checks from the CAC registration number field (sandbox simulator, no CAC key). */
describe('CAC business checks', () => {
  let h: Harness;
  let maker: PortalAgent;
  beforeAll(async () => {
    h = await createHarness();
    maker = await staff(h, 'onboarding');
  }, 180_000);
  afterAll(async () => h?.close());

  const lookup = (number: string) => maker.post('/api/admin/business-checks/lookup', { number });
  const partnerBody = (n: number, extra: Record<string, unknown> = {}) => ({
    registered_name: 'Acme Stores Ltd',
    trading_name: `Acme ${n}`,
    registration_number: 'RC-1000001',
    business_type: 'Company',
    partner_type: 'MARKETPLACE',
    website_url: 'http://localhost:3005',
    business_address: '12 Allen Avenue, Ikeja, Lagos',
    business_category: 'Retail trade of consumer electronics',
    contact_name: 'Ada Partner',
    contact_email: `cac${n}-${Date.now()}@acme.example`,
    contact_phone: '+2348011112222',
    ...extra,
  });

  it('finds an active business from the number alone, with the type from CAC', async () => {
    const r = await lookup('RC-1000001');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ status: 'FOUND', message: null, prefix_type: 'COMPANY', business: { name: 'ACME STORES LIMITED', entity_type_label: 'Company', status: 'ACTIVE', category: 'Retail trade of consumer electronics' } });
    expect(r.body.check_id).toBeTruthy();
    const bn = await lookup('bn 2000002');
    expect(bn.body).toMatchObject({ status: 'FOUND', business: { entity_type: 'BUSINESS_NAME', entity_type_label: 'Business name' } });
  });

  it.each([
    ['RC 1000003', 'INACTIVE', 'This business is not active on CAC. Contact us if that’s wrong.'],
    ['RC 9999999', 'NOT_FOUND', 'We couldn’t find that number. Check it matches your CAC certificate.'],
    ['ACME', 'INVALID_NUMBER', 'That doesn’t look like a CAC number. It’s usually RC or BN followed by digits, e.g. RC 1234567.'],
    ['RC 1000500', 'UNAVAILABLE', 'We can’t reach CAC right now. Carry on and fill in the details by hand.'],
    ['RC 1000402', 'ACCOUNT_PROBLEM', 'CAC check unavailable — fill in by hand. Operations has been alerted.'],
  ])('%s → %s with a plain message', async (number, status, message) => {
    const r = await lookup(number);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status, message });
    expect(JSON.stringify(r.body)).not.toMatch(/BAD_REQUEST|statusCode|insufficient balance/i);
  });

  it('alerts operations once when our CAC account cannot pay', async () => {
    await lookup('RC 1000402');
    const open = await h.prisma.operationalException.findMany({ where: { code: 'CAC_ACCOUNT_PROBLEM', status: 'OPEN' } });
    expect(open).toHaveLength(1);
  });

  it('reuses a saved result for the same number within 24 hours', async () => {
    const before = await h.prisma.integrationLog.count({ where: { provider: 'CAC', operation: 'lookupByNumber' } });
    await lookup('RC1000001');
    expect(await h.prisma.integrationLog.count({ where: { provider: 'CAC', operation: 'lookupByNumber' } })).toBe(before);
  });

  it('links a confirmed check to the saved partner and records fields changed from CAC’s value', async () => {
    const r = await lookup('RC-1000001');
    const created = await maker.post('/api/admin/partners', partnerBody(1, { business_address: '1 Different Road, Lagos', cac_check_id: r.body.check_id, cac_confirmed: true }));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const p = await h.prisma.partner.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(p).toMatchObject({ cacStatus: 'VERIFIED', entityType: 'COMPANY' });
    const detail = await maker.get(`/api/admin/partners/${p.id}`);
    expect(detail.body.cac_status).toBe('VERIFIED');
    expect(detail.body.cac_check).toMatchObject({ outcome: 'FOUND', confirmed: true, cac_name: 'ACME STORES LIMITED', fields_changed: ['business_address'] });
  });

  it('an unconfirmed or stale check never verifies the partner', async () => {
    const r = await lookup('RC-1000001');
    const notConfirmed = await maker.post('/api/admin/partners', partnerBody(2, { cac_check_id: r.body.check_id, cac_confirmed: false }));
    expect((await h.prisma.partner.findUniqueOrThrow({ where: { id: notConfirmed.body.id } })).cacStatus).toBe('NOT_CONFIRMED');
    const other = await lookup('RC-1000001');
    const changedNumber = await maker.post('/api/admin/partners', partnerBody(3, { registration_number: 'RC 7654321', cac_check_id: other.body.check_id, cac_confirmed: true }));
    expect((await h.prisma.partner.findUniqueOrThrow({ where: { id: changedNumber.body.id } })).cacStatus).toBe('NOT_CHECKED');
  });

  it('CAC down never blocks onboarding', async () => {
    const r = await lookup('RC 1000500');
    const created = await maker.post('/api/admin/partners', partnerBody(4, { registration_number: 'RC 1000500', cac_check_id: r.body.check_id }));
    expect(created.status).toBe(201);
    expect((await h.prisma.partner.findUniqueOrThrow({ where: { id: created.body.id } })).cacStatus).toBe('UNAVAILABLE');
  });

  it('compares the settlement account name with the CAC name, without blocking the account', async () => {
    const created = await maker.post('/api/admin/partners', partnerBody(5));
    const partnerId = created.body.id as string;
    const r = await lookup('RC-1000001');
    const vendor = await maker.post(`/api/admin/partners/${partnerId}/vendors`, { vendor_reference: 'ACME-01', name: 'Acme Stores Ltd', registration_number: 'RC-1000001', categories: ['electronics'], cac_check_id: r.body.check_id, cac_confirmed: true });
    expect(vendor.status, JSON.stringify(vendor.body)).toBe(201);
    expect((await h.prisma.vendor.findUniqueOrThrow({ where: { id: vendor.body.id } })).cacStatus).toBe('VERIFIED');
    const match = await maker.post(`/api/admin/partners/${partnerId}/vendors/${vendor.body.id}/settlement-accounts`, { bank_code: '058', bank_name: 'Sandbox Bank', account_number: '3001000001', account_name: 'ACME STORES LIMITED' });
    expect(match.body).toMatchObject({ verification_status: 'VERIFIED', cac_name_match: 'MATCH', cac_message: null });
    const differs = await maker.post(`/api/admin/partners/${partnerId}/vendors/${vendor.body.id}/settlement-accounts`, { bank_code: '058', bank_name: 'Sandbox Bank', account_number: '0123456781', account_name: 'SOMEONE ELSE' });
    expect(differs.body).toMatchObject({ verification_status: 'VERIFIED', cac_name_match: 'MISMATCH', cac_name: 'ACME STORES LIMITED', cac_message: 'The name on this bank account doesn’t match the CAC name. Check the account before approving.' });
    // Still sent for approval: the CAC result is evidence, not a decision.
    expect(await h.prisma.approvalRequest.count({ where: { type: 'VENDOR_ACCOUNT', resourceId: differs.body.id } })).toBe(1);
  });

  it('limits each officer to 30 CAC lookups an hour', async () => {
    const officer = await h.prisma.user.findFirstOrThrow({ where: { email: 'onboarding@sandbox.altbank.example' } });
    const redis = new Redis(process.env.REDIS_URL!);
    const key = `rl:cac:${officer.id}`;
    try {
      // The test environment multiplies limits (RATE_LIMIT_MULTIPLIER); start the window at the limit.
      await redis.set(key, String(30 * Number(process.env.RATE_LIMIT_MULTIPLIER ?? 1)), 'EX', 3600);
      const r = await lookup('RC 5000001');
      expect(r.body).toMatchObject({ status: 'RATE_LIMITED', check_id: null });
    } finally {
      await redis.del(key);
      redis.disconnect();
    }
  });
});
