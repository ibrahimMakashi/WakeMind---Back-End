const {computeEntitlement, pickSubscription, billingAccountId} = require('../src/services/entitlementService');

const NOW = new Date('2026-03-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const inDays = n => new Date(NOW.getTime() + n * DAY);

const trialUser = {id: 'u1', trialEndsAt: inDays(10)};
const noTrialUser = {id: 'u1', trialEndsAt: inDays(-1)};

const sub = (state, expiresInDays, extra = {}) => ({
  state,
  plan: 'monthly',
  expiresAt: inDays(expiresInDays),
  autoRenewing: state === 'active',
  ...extra,
});

describe('computeEntitlement', () => {
  it('gives access during the trial', () => {
    const result = computeEntitlement({user: trialUser, subscription: null, now: NOW});
    expect(result).toMatchObject({status: 'trial', hasAccess: true, plan: null});
    expect(result.trialEndsAt).toBe(inDays(10).toISOString());
  });

  it('ends access exactly when the trial ends', () => {
    const user = {id: 'u', trialEndsAt: NOW};
    expect(computeEntitlement({user, subscription: null, now: NOW})).toMatchObject({status: 'expired', hasAccess: false});
  });

  it('has no access with no trial date at all', () => {
    expect(computeEntitlement({user: {id: 'u'}, subscription: null, now: NOW})).toMatchObject({status: 'expired', hasAccess: false});
  });

  it('gives access for an active subscription', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('active', 20), now: NOW})).toMatchObject({
      status: 'subscribed',
      hasAccess: true,
      plan: 'monthly',
      autoRenewing: true,
    });
  });

  it('keeps access after cancelling until the paid period ends', () => {
    const result = computeEntitlement({user: noTrialUser, subscription: sub('canceled', 5), now: NOW});
    expect(result).toMatchObject({status: 'subscribed', hasAccess: true, autoRenewing: false});
  });

  it('removes access once a cancelled period has ended', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('canceled', -1), now: NOW})).toMatchObject({
      status: 'expired',
      hasAccess: false,
    });
  });

  it('treats an active subscription past its expiry as not paid until Google confirms a renewal', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('active', -1), now: NOW}).hasAccess).toBe(false);
  });

  it('keeps access during the grace period', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('grace', -1), now: NOW})).toMatchObject({
      status: 'grace',
      hasAccess: true,
    });
  });

  it('has no access when the account is on hold', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('on_hold', -3), now: NOW})).toMatchObject({
      status: 'on_hold',
      hasAccess: false,
    });
  });

  it('has no access for a pending payment', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('pending', 30), now: NOW})).toMatchObject({
      status: 'pending',
      hasAccess: false,
    });
  });

  it('lets the trial cover a user whose payment is still pending', () => {
    expect(computeEntitlement({user: trialUser, subscription: sub('pending', 30), now: NOW}).status).toBe('trial');
  });

  it('ranks a paid subscription above the trial', () => {
    expect(computeEntitlement({user: trialUser, subscription: sub('active', 20), now: NOW}).status).toBe('subscribed');
  });

  it('has no access after the subscription and trial have both ended', () => {
    expect(computeEntitlement({user: noTrialUser, subscription: sub('expired', -10), now: NOW})).toMatchObject({
      status: 'expired',
      hasAccess: false,
    });
  });

  it('reports the server time so the app can ignore the phone clock', () => {
    expect(computeEntitlement({user: trialUser, subscription: null, now: NOW}).serverTime).toBe(NOW.toISOString());
  });
});

describe('pickSubscription', () => {
  it('returns null for none', () => {
    expect(pickSubscription([])).toBeNull();
  });

  it('ignores replaced subscriptions and picks the latest expiry', () => {
    const picked = pickSubscription([
      sub('replaced', 90, {purchaseToken: 'old'}),
      sub('active', 10, {purchaseToken: 'a'}),
      sub('active', 40, {purchaseToken: 'b'}),
    ]);
    expect(picked.purchaseToken).toBe('b');
  });
});

describe('billingAccountId', () => {
  it('is stable, different per user and does not contain the user id', () => {
    expect(billingAccountId('abc')).toBe(billingAccountId('abc'));
    expect(billingAccountId('abc')).not.toBe(billingAccountId('abd'));
    expect(billingAccountId('abc')).not.toContain('abc');
    expect(billingAccountId('abc')).toHaveLength(32);
  });
});
