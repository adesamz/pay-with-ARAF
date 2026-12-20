import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  ENTITY_TYPE_LABELS,
  IntegrationNotConfiguredError,
  ProviderError,
  businessNamesMatch,
  parseRegistrationNumber,
  type BusinessEntityType,
  type BusinessLookupResult,
  type BusinessNameMatchResult,
  type RegisteredBusiness,
} from '@araf/integrations';
import type { BusinessVerification } from '@araf/database';
import { CONFIG, type AppConfig } from '../config';
import { AppError } from '../common/errors';
import { PrismaService, type Tx } from '../common/prisma.service';
import { AuditService, RateLimitService, ReferenceService, toJsonRaw, type Actor } from '../common/core.services';
import { ProvidersService } from '../common/providers.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * CAC business checks for Bank staff onboarding merchants and suppliers.
 *
 *  - The officer types the RC/BN number in the existing CAC registration number field; the admin portal
 *    calls `lookup`, shows "Is this your business?", and fills only empty fields.
 *  - Saving the partner/vendor links the check (`linkToPartner` / `linkToVendor`) and records which
 *    fields were saved with a value different from CAC's.
 *  - Adding a settlement account compares the bank's account name with the CAC name (`checkAccountName`).
 *
 * A CAC result is evidence for the officers, never an approval. CAC being down, slow, unpaid or refusing
 * the key never blocks onboarding: the officer carries on by hand.
 */

export type LookupStatus = 'FOUND' | 'INACTIVE' | 'NOT_FOUND' | 'INVALID_NUMBER' | 'UNAVAILABLE' | 'ACCOUNT_PROBLEM' | 'RATE_LIMITED';
/** Stored on Partner/Vendor.cacStatus. */
export type CacStatus = 'NOT_CHECKED' | 'VERIFIED' | 'NOT_CONFIRMED' | 'NOT_FOUND' | 'INACTIVE' | 'UNAVAILABLE';
export type NameMatch = 'NOT_CHECKED' | 'MATCH' | 'MISMATCH' | 'UNAVAILABLE';

export const CAC_MESSAGES: Record<Exclude<LookupStatus, 'FOUND'> | 'NAME_MISMATCH', string> = {
  NOT_FOUND: 'We couldn’t find that number. Check it matches your CAC certificate.',
  INVALID_NUMBER: 'That doesn’t look like a CAC number. It’s usually RC or BN followed by digits, e.g. RC 1234567.',
  INACTIVE: 'This business is not active on CAC. Contact us if that’s wrong.',
  UNAVAILABLE: 'We can’t reach CAC right now. Carry on and fill in the details by hand.',
  ACCOUNT_PROBLEM: 'CAC check unavailable — fill in by hand. Operations has been alerted.',
  RATE_LIMITED: 'You’ve reached the limit of 30 CAC checks an hour. Fill in the details by hand, or try again later.',
  NAME_MISMATCH: 'The name on this bank account doesn’t match the CAC name. Check the account before approving.',
};

export const LOOKUPS_PER_OFFICER_PER_HOUR = 30;
const REUSE_WINDOW_MS = 24 * 3600_000;

export const lookupInputSchema = z.object({ number: z.string().trim().min(1).max(40) }).strict();

/** Fields the partner/vendor forms send alongside their usual input to link a check. */
export const cacLinkSchema = {
  cac_check_id: z.string().uuid().optional(),
  cac_confirmed: z.boolean().optional(),
};

/** The minimal copy of CAC's answer we keep (company details only; these lookups return no people). */
interface StoredBusiness {
  name: string;
  entity_type: BusinessEntityType | null;
  raw_entity_type: string;
  address: string;
  status: RegisteredBusiness['status'];
  registered_on: string | null;
  line_of_business: string[];
}

const store = (b: RegisteredBusiness): StoredBusiness => ({
  name: b.name,
  entity_type: b.entityType,
  raw_entity_type: b.rawEntityType,
  address: b.address,
  status: b.status,
  registered_on: b.registeredOn,
  line_of_business: b.lineOfBusiness,
});

const sameText = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === (b ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Business type label shown in the form: from CAC's answer when we recognise it, else from the prefix. */
export const entityLabel = (t: BusinessEntityType | null | undefined) => (t ? ENTITY_TYPE_LABELS[t] : null);

@Injectable()
export class BusinessChecksService {
  private readonly logger = new Logger('BusinessChecks');

  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ProvidersService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly refs: ReferenceService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private get env() {
    return this.config.PLATFORM_ENVIRONMENT;
  }

  // ---- Lookup by number -------------------------------------------------------------------

  async lookup(body: unknown, actor: Actor) {
    const { number } = lookupInputSchema.parse(body);
    const parsed = parseRegistrationNumber(number);
    if (!parsed) return { status: 'INVALID_NUMBER' as const, message: CAC_MESSAGES.INVALID_NUMBER, check_id: null };
    const prefixType = parsed.prefixType;

    // Cost control: a repeat lookup of the same number within 24 hours reuses the saved result
    // (only one from the same source, so switching the simulator for real CAC never serves fake data).
    let source: string | null = null;
    try {
      source = this.providers.for(this.env).businessRegistry.name;
    } catch {
      source = null;
    }
    const saved = source
      ? await this.prisma.businessVerification.findFirst({
          where: { environment: this.env, kind: 'LOOKUP', number: parsed.digits, outcome: { in: ['FOUND', 'NOT_FOUND'] }, provider: { in: [source, `${source} (saved result)`] }, createdAt: { gte: new Date(Date.now() - REUSE_WINDOW_MS) } },
          orderBy: { createdAt: 'desc' },
        })
      : null;

    let outcome: string;
    let business: StoredBusiness | null = null;
    let provider: string;
    if (saved) {
      outcome = saved.outcome;
      business = (saved.result as StoredBusiness | null) ?? null;
      provider = saved.provider.endsWith('(saved result)') ? saved.provider : `${saved.provider} (saved result)`;
    } else {
      try {
        await this.rateLimit.hit(`cac:${actor.id ?? actor.label ?? 'staff'}`, LOOKUPS_PER_OFFICER_PER_HOUR, 3600);
      } catch (e) {
        if (e instanceof AppError && e.code === 'RATE_LIMITED') return { status: 'RATE_LIMITED' as const, message: CAC_MESSAGES.RATE_LIMITED, check_id: null };
        throw e;
      }
      const r = await this.callRegistry<BusinessLookupResult>('lookupByNumber', actor, (p, ctx) => p.lookupByNumber(parsed.digits, ctx));
      provider = r.provider;
      if (r.result === null) outcome = 'UNAVAILABLE';
      else if (r.result.outcome === 'FOUND') {
        outcome = 'FOUND';
        business = store(r.result.business);
      } else outcome = r.result.outcome;
      if (r.result?.outcome === 'ACCOUNT_PROBLEM') await this.alertOperations(r.result.problem, actor);
    }

    const check = await this.prisma.businessVerification.create({
      data: {
        environment: this.env,
        kind: 'LOOKUP',
        number: parsed.digits,
        numberAsTyped: number,
        outcome,
        businessStatus: business?.status ?? null,
        result: business ? toJsonRaw(business) : undefined,
        provider,
        actorId: actor.id ?? null,
        actorName: actor.label ?? null,
      },
    });
    await this.audit.record(actor, { action: 'business_check.lookup', resourceType: 'BUSINESS_VERIFICATION', resourceId: check.id, after: { number: parsed.digits, outcome, provider } });

    const status: LookupStatus = outcome === 'FOUND' ? (business?.status === 'INACTIVE' ? 'INACTIVE' : 'FOUND') : (outcome as LookupStatus);
    return {
      status,
      message: status === 'FOUND' ? null : CAC_MESSAGES[status],
      check_id: check.id,
      prefix_type: prefixType,
      prefix_type_label: entityLabel(prefixType),
      business: business && {
        name: business.name,
        entity_type: business.entity_type,
        entity_type_label: entityLabel(business.entity_type ?? prefixType),
        address: business.address,
        status: business.status,
        registered_on: business.registered_on,
        line_of_business: business.line_of_business,
        category: business.line_of_business[0] ?? null,
      },
    };
  }

  // ---- Linking a check to the saved partner / vendor ------------------------------------------

  /**
   * Called inside the partner create/update transaction. `saved` are the values as stored after the save.
   * A check for a different number than the one saved is ignored (the officer changed the number afterwards).
   */
  async linkToPartner(
    tx: Tx,
    partnerId: string,
    link: { cac_check_id?: string; cac_confirmed?: boolean },
    saved: { registrationNumber: string; registeredName: string; businessAddress: string; businessType: string; businessCategory: string },
    numberChanged: boolean,
    actor: Actor,
  ) {
    const check = await this.usableCheck(tx, link.cac_check_id, saved.registrationNumber, { partnerId });
    if (!check) {
      if (numberChanged) await tx.partner.update({ where: { id: partnerId }, data: { cacStatus: 'NOT_CHECKED', entityType: null } });
      return;
    }
    const business = check.result as StoredBusiness | null;
    const status = this.statusFor(check, link.cac_confirmed === true);
    const fieldsChanged: string[] = [];
    if (status === 'VERIFIED' && business) {
      if (!businessNamesMatch(saved.registeredName, business.name)) fieldsChanged.push('registered_name');
      if (business.address && !sameText(saved.businessAddress, business.address)) fieldsChanged.push('business_address');
      const typeLabel = entityLabel(business.entity_type);
      if (typeLabel && !sameText(saved.businessType, typeLabel)) fieldsChanged.push('business_type');
      if (business.line_of_business[0] && !sameText(saved.businessCategory, business.line_of_business[0])) fieldsChanged.push('business_category');
    }
    await tx.businessVerification.update({ where: { id: check.id }, data: { partnerId, confirmed: link.cac_confirmed ?? null, fieldsChanged } });
    await tx.partner.update({ where: { id: partnerId }, data: { cacStatus: status, entityType: status === 'VERIFIED' ? business?.entity_type ?? null : null } });
    await this.audit.record(actor, { action: 'business_check.linked', resourceType: 'PARTNER', resourceId: partnerId, partnerId, after: { check: check.id, cac_status: status, fields_changed: fieldsChanged } }, tx);
  }

  async linkToVendor(tx: Tx, vendorId: string, partnerId: string, link: { cac_check_id?: string; cac_confirmed?: boolean }, saved: { registrationNumber: string | null; name: string }, actor: Actor) {
    const check = saved.registrationNumber ? await this.usableCheck(tx, link.cac_check_id, saved.registrationNumber, { vendorId }) : null;
    if (!check) return;
    const business = check.result as StoredBusiness | null;
    const status = this.statusFor(check, link.cac_confirmed === true);
    const fieldsChanged = status === 'VERIFIED' && business && !businessNamesMatch(saved.name, business.name) ? ['name'] : [];
    await tx.businessVerification.update({ where: { id: check.id }, data: { vendorId, confirmed: link.cac_confirmed ?? null, fieldsChanged } });
    await tx.vendor.update({ where: { id: vendorId }, data: { cacStatus: status, entityType: status === 'VERIFIED' ? business?.entity_type ?? null : null } });
    await this.audit.record(actor, { action: 'business_check.linked', resourceType: 'VENDOR', resourceId: vendorId, partnerId, after: { check: check.id, cac_status: status, fields_changed: fieldsChanged } }, tx);
  }

  private async usableCheck(tx: Tx, id: string | undefined, savedNumber: string, owner: { partnerId?: string; vendorId?: string }) {
    if (!id) return null;
    const check = await tx.businessVerification.findUnique({ where: { id } });
    if (!check || check.kind !== 'LOOKUP' || check.environment !== this.env) throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'cac_check_id', message: 'Unknown CAC check' }] });
    if (check.createdAt.getTime() < Date.now() - REUSE_WINDOW_MS) return null;
    if ((check.partnerId && check.partnerId !== owner.partnerId) || (check.vendorId && check.vendorId !== owner.vendorId)) throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'cac_check_id', message: 'This CAC check belongs to another record' }] });
    return parseRegistrationNumber(savedNumber)?.digits === check.number ? check : null;
  }

  private statusFor(check: BusinessVerification, confirmed: boolean): CacStatus {
    if (check.outcome === 'FOUND') return check.businessStatus === 'INACTIVE' ? 'INACTIVE' : confirmed ? 'VERIFIED' : 'NOT_CONFIRMED';
    if (check.outcome === 'NOT_FOUND' || check.outcome === 'INVALID_NUMBER') return 'NOT_FOUND';
    return 'UNAVAILABLE';
  }

  // ---- Settlement account name vs CAC name ------------------------------------------------------

  /**
   * Compare a settlement account's name (the bank's name enquiry result) with the CAC name of the
   * vendor's registration number. Evidence for the approver only; never blocks the account.
   */
  async checkAccountName(input: { registrationNumber: string | null; accountName: string; settlementAccountId?: string; vendorId: string }, actor: Actor): Promise<{ match: NameMatch; cacName: string | null; message: string | null; checkId: string | null }> {
    const parsed = input.registrationNumber ? parseRegistrationNumber(input.registrationNumber) : null;
    if (!parsed || !input.accountName.trim()) return { match: 'NOT_CHECKED', cacName: null, message: null, checkId: null };
    const r = await this.callRegistry<BusinessNameMatchResult>('matchName', actor, (p, ctx) => p.matchName(parsed.digits, input.accountName, ctx));
    if (r.result?.outcome === 'ACCOUNT_PROBLEM') await this.alertOperations(r.result.problem, actor);
    const match: NameMatch = r.result?.outcome === 'MATCH' ? 'MATCH' : r.result?.outcome === 'MISMATCH' ? 'MISMATCH' : 'UNAVAILABLE';
    const cacName = r.result && 'registryName' in r.result ? r.result.registryName : null;
    const check = await this.prisma.businessVerification.create({
      data: {
        environment: this.env,
        kind: 'NAME_MATCH',
        number: parsed.digits,
        numberAsTyped: input.registrationNumber ?? parsed.digits,
        outcome: r.result === null ? 'UNAVAILABLE' : r.result.outcome,
        nameChecked: input.accountName.slice(0, 200),
        result: cacName ? toJsonRaw({ name: cacName }) : undefined,
        provider: r.provider,
        vendorId: input.vendorId,
        settlementAccountId: input.settlementAccountId ?? null,
        actorId: actor.id ?? null,
        actorName: actor.label ?? null,
      },
    });
    return { match, cacName, message: match === 'MISMATCH' ? CAC_MESSAGES.NAME_MISMATCH : match === 'UNAVAILABLE' ? CAC_MESSAGES.UNAVAILABLE : null, checkId: check.id };
  }

  // ---- Review ---------------------------------------------------------------------------------------

  /** The CAC line in the approval review: result, date, who ran it and any field changed from CAC's value. */
  async reviewLine(owner: { partnerId?: string; vendorId?: string }) {
    const c = await this.prisma.businessVerification.findFirst({ where: { ...owner, kind: 'LOOKUP' }, orderBy: { createdAt: 'desc' } });
    if (!c) return null;
    const b = c.result as StoredBusiness | null;
    return {
      check_id: c.id,
      outcome: c.outcome,
      confirmed: c.confirmed,
      cac_name: b?.name ?? null,
      cac_status: b?.status ?? null,
      checked_at: c.createdAt,
      checked_by: c.actorName,
      number: c.numberAsTyped,
      fields_changed: c.fieldsChanged,
      source: c.provider,
    };
  }

  // ---- Internals --------------------------------------------------------------------------------------

  /** Call the registry for the platform environment; outages and "not configured" become `result: null`. */
  private async callRegistry<T>(operation: string, actor: Actor, fn: (p: ReturnType<ProvidersService['for']>['businessRegistry'], ctx: { correlationId: string }) => Promise<T>): Promise<{ result: T | null; provider: string }> {
    const ctx = { correlationId: actor.correlationId ?? 'business-check' };
    let provider = 'CAC business registry';
    try {
      const set = this.providers.for(this.env);
      provider = set.businessRegistry.name;
      const result = await this.providers.call(this.env, 'CAC', operation, ctx, () => fn(set.businessRegistry, ctx), this.config.CAC_TIMEOUT_MS + 1000);
      return { result, provider };
    } catch (e) {
      if (e instanceof ProviderError || e instanceof IntegrationNotConfiguredError) {
        this.logger.warn(`CAC ${operation} unavailable: ${e instanceof ProviderError ? e.code : 'NOT_CONFIGURED'}`);
        return { result: null, provider };
      }
      throw e;
    }
  }

  /** Our CAC account is unpaid, refused or misconfigured: one open operational exception, plus a Bank notice. */
  private async alertOperations(problem: string, actor: Actor) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const open = await tx.operationalException.findFirst({ where: { code: 'CAC_ACCOUNT_PROBLEM', environment: this.env, status: { in: ['OPEN', 'IN_PROGRESS', 'ESCALATED'] } } });
        if (open) return;
        const reference = await this.refs.next('EXC', { tx });
        const detail = problem === 'INSUFFICIENT_BALANCE' ? 'CAC refused a business check: insufficient balance on our VAS wallet. Top up the wallet.' : problem === 'INVALID_API_KEY' ? 'CAC refused our API key. Check CAC_API_KEY in the host settings.' : 'CAC refused a business check: permission denied for our VAS account.';
        const exc = await tx.operationalException.create({
          data: {
            reference,
            code: 'CAC_ACCOUNT_PROBLEM',
            category: 'INTEGRATION',
            environment: this.env,
            severity: 'MEDIUM',
            responsibleTeam: 'OPERATIONS',
            retryEligible: true,
            customerMessage: 'CAC business checks are temporarily unavailable.',
            detail,
            history: toJsonRaw([{ at: new Date().toISOString(), by: actor.label ?? actor.type, action: 'RAISED', note: detail }]),
          },
        });
        await this.notifications.enqueue(tx, { environment: this.env, audience: 'BANK', channel: 'IN_APP', templateCode: 'BANK_EXCEPTION', destination: 'operations', vars: { exception: reference, code: 'CAC_ACCOUNT_PROBLEM', team: 'Operations' } });
        await this.audit.record(actor, { action: 'exception.raised', resourceType: 'OPERATIONAL_EXCEPTION', resourceId: exc.id, after: { code: 'CAC_ACCOUNT_PROBLEM', reference, problem } }, tx);
      });
    } catch (e) {
      this.logger.error(`could not raise the CAC account alert: ${(e as Error).message}`);
    }
  }
}
