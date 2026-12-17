import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AppError } from '../common/errors';
import { Ctx, CustomerPortal, Public, type AuthedRequest } from '../auth/auth.guard';
import { EligibilityService } from '../credit/eligibility.service';
import { AccountService, CUSTOMER_MFA_COOKIE } from './account.service';

/**
 * The signed-in ARAF customer's own dashboard API. Authorisation always comes from the dashboard session
 * (`req.customerPortal.customerId`); no customer or merchant identifier is ever accepted from the request, and merchant
 * API keys can never reach these routes (they are not `@ApiKey` routes and require the customer's own cookie + CSRF token).
 */
@Controller('api/customer')
export class CustomerAccountController {
  constructor(
    private readonly accounts: AccountService,
    private readonly eligibility: EligibilityService,
  ) {}

  private id(req: AuthedRequest) {
    return req.customerPortal!.customerId;
  }

  // ---- Customer portal authentication (shared Supabase Auth; BVN is not a login identifier) ------------------

  @Post('auth/supabase/exchange')
  @HttpCode(200)
  @Public()
  exchangeSupabaseAuth(@Body() body: unknown, @Ctx() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const input = z.object({
      full_name: z.string().trim().min(2).max(160).optional(),
      phone: z.string().regex(/^\+234\d{10}$/).optional(),
      accept_terms: z.boolean().optional(),
      accept_privacy: z.boolean().optional(),
    }).strict().parse(body);
    const authorization = req.headers.authorization;
    const accessToken = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    if (!accessToken) throw new AppError('CUSTOMER_AUTH_FAILED');
    return this.accounts.exchangeSupabaseIdentity({
      accessToken,
      fullName: input.full_name,
      phone: input.phone,
      acceptTerms: input.accept_terms,
      acceptPrivacy: input.accept_privacy,
    }, res, req);
  }

  @Get('auth/methods')
  @Public()
  authMethods() {
    return { google_enabled: this.accounts.googleOAuthEnabled(), email_otp_enabled: this.accounts.emailOtpEnabled() };
  }

  @Get('auth/authenticator/status')
  @CustomerPortal()
  authenticatorStatus(@Ctx() req: AuthedRequest) {
    return this.accounts.authenticatorStatus(req.customerPortal!.loginAccountId);
  }

  @Post('auth/authenticator/enroll')
  @HttpCode(200)
  @CustomerPortal()
  beginAuthenticatorEnrollment(@Ctx() req: AuthedRequest) {
    return this.accounts.beginAuthenticatorEnrollment(req.customerPortal!.loginAccountId);
  }

  @Post('auth/authenticator/verify')
  @HttpCode(200)
  @CustomerPortal()
  verifyAuthenticatorEnrollment(@Body() body: unknown, @Ctx() req: AuthedRequest) {
    const input = z.object({ code: z.string().regex(/^\\d{6}$/) }).strict().parse(body);
    return this.accounts.verifyAuthenticatorEnrollment(req.customerPortal!.loginAccountId, input.code, req);
  }

  @Post('auth/dear-daily/mfa/verify')
  @HttpCode(200)
  @Public()
  verifyDearDailyAuthenticator(@Body() body: unknown, @Ctx() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const input = z.object({ code: z.string().regex(/^\\d{6}$/) }).strict().parse(body);
    const challengeToken = req.cookies?.[CUSTOMER_MFA_COOKIE] ?? '';
    return this.accounts.verifyAuthenticatorLogin(input.code, challengeToken, res, req);
  }

  @Post('auth/logout')
  @HttpCode(200)
  @CustomerPortal()
  async logout(@Ctx() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.accounts.revokePortalSession(req.customerPortal!.sessionId, res);
    return { ok: true };
  }

  // ---- Dashboard ----------------------------------------------------------------------------------------------

  @Get('profile')
  @CustomerPortal()
  profile(@Ctx() req: AuthedRequest) {
    return this.accounts.portalProfile(req.customerPortal!.loginAccountId, this.id(req));
  }

  @Get('applications')
  @CustomerPortal()
  applications(@Ctx() req: AuthedRequest) {
    const customerId = this.id(req);
    return customerId ? this.accounts.applications(customerId) : { applications: [] };
  }

  @Get('financing')
  @CustomerPortal()
  financing(@Ctx() req: AuthedRequest) {
    const customerId = this.id(req);
    return customerId ? this.accounts.financing(customerId) : { financing: [] };
  }

  @Get('purchases')
  @CustomerPortal()
  purchases(@Ctx() req: AuthedRequest) {
    const customerId = this.id(req);
    return customerId ? this.accounts.purchases(customerId) : { purchases: [] };
  }

  @Get('documents')
  @CustomerPortal()
  documents(@Ctx() req: AuthedRequest) {
    const customerId = this.id(req);
    return customerId ? this.accounts.documents(customerId) : { acknowledgements: [], accepted_offers: [], financing_documents: [] };
  }

  /** Customer-owned in-app notifications. The recipient filter comes from the portal session, never the browser. */
  @Get('notifications')
  @CustomerPortal()
  notifications(@Ctx() req: AuthedRequest) {
    const customerId = this.id(req);
    const loginAccountId = req.customerPortal?.loginAccountId;
    return customerId && loginAccountId ? this.accounts.notifications(loginAccountId, customerId) : { notifications: [] };
  }

  /** Mark only the signed-in customer's own notifications as read. */
  @Post('notifications/read')
  @HttpCode(200)
  @CustomerPortal()
  markNotificationsRead(@Body() body: unknown, @Ctx() req: AuthedRequest) {
    const input = z.object({ ids: z.array(z.string().uuid()).max(50).optional() }).strict().parse(body ?? {});
    const customerId = this.id(req);
    const loginAccountId = req.customerPortal?.loginAccountId;
    return customerId && loginAccountId
      ? this.accounts.markNotificationsRead(loginAccountId, customerId, input.ids)
      : { marked: 0 };
  }

  /** Immutable acceptance evidence for one of the customer's own applications (404 for anyone else's). */
  @Get('applications/:reference/acceptance-record')
  @CustomerPortal()
  acceptanceRecord(@Param('reference') reference: string, @Ctx() req: AuthedRequest) {
    const customerId = this.id(req);
    if (!customerId) throw new AppError('NOT_FOUND');
    return this.accounts.acceptanceRecords(customerId, reference);
  }

  /** Downloadable acknowledgement of the accepted indicative offer (existing offer-summary PDF). */
  @Get('applications/:reference/acknowledgement.pdf')
  @CustomerPortal()
  async acknowledgement(@Param('reference') reference: string, @Ctx() req: AuthedRequest, @Res() res: Response) {
    const customerId = this.id(req);
    if (!customerId) return res.status(404).json({ error: { code: 'NOT_FOUND' } });
    const app = await this.accounts.ownedApplication(customerId, reference);
    const offerId = await this.accounts.acceptedOfferId(app.id);
    if (!offerId) return res.status(404).json({ error: { code: 'NOT_FOUND' } });
    const pdf = await this.eligibility.offerSummaryPdf(app.id, offerId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="araf-application-acknowledgement.pdf"');
    return res.send(pdf);
  }

  /**
   * Dear & Daily federated handoff exchange (server-to-server verified). No browser-supplied identity is trusted.
   */
  @Post('auth/dear-daily/exchange')
  @HttpCode(200)
  @Public()
  exchangeDearDaily(@Body() body: unknown, @Ctx() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const input = z.object({
      code: z.string().min(10).max(2048),
      state: z.string().min(16).max(2048),
      nonce: z.string().min(16).max(2048),
      redirect_uri: z.string().url(),
      client_id: z.string().min(1).max(200),
    }).strict().parse(body);
    return this.accounts.exchangeDearDailyIdentity({ code: input.code, state: input.state, nonce: input.nonce, redirectUri: input.redirect_uri, clientId: input.client_id }, res, req);
  }
}
