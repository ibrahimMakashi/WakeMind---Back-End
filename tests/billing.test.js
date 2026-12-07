const request = require('supertest');
const {buildTestApp, googleToken, DEVICE_ID} = require('./helpers');
const {billingAccountId} = require('../src/services/entitlementService');
const {loadConfig} = require('../src/config/env');
const {BASE_ENV} = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;

async function signIn(app, sub = 'sub-1', email = 'ann@example.com') {
  const res = await request(app)
    .post('/v1/auth/google')
    .send({idToken: googleToken(sub, email), deviceId: DEVICE_ID});
  return {user: res.body.user, auth: {Authorization: `Bearer ${res.body.accessToken}`}};
}

const status = (app, auth) => request(app).get('/v1/billing/status').set(auth);
const verify = (app, auth, purchaseToken) =>
  request(app).post('/v1/billing/verify').set(auth).send({purchaseToken});

function push(app, payload, {messageId = 'm-1', token = 'good-push'} = {}) {
  return request(app)
    .post('/v1/billing/rtdn')
    .set('Authorization', `Bearer ${token}`)
    .send({message: {data: Buffer.from(JSON.stringify(payload)).toString('base64'), messageId}});
}

const PKG = 'com.bdiscipline.app';
const renewal = token => ({
  packageName: PKG,
  subscriptionNotification: {notificationType: 2, purchaseToken: token, subscriptionId: 'bdiscipline_pro'},
});

describe('free trial', () => {
  it('starts at first sign-in and lasts 15 days', async () => {
    const {app, clock} = buildTestApp();
    const {auth} = await signIn(app);
    const res = await status(app, auth);
    expect(res.status).toBe(200);
    expect(res.body.entitlement).toMatchObject({status: 'trial', hasAccess: true});
    expect(new Date(res.body.entitlement.trialEndsAt).getTime() - clock.current.getTime()).toBe(15 * DAY);
  });

  it('is not reset when the same account signs in again', async () => {
    const {app, clock} = buildTestApp();
    const first = await signIn(app);
    const firstEnd = (await status(app, first.auth)).body.entitlement.trialEndsAt;
    clock.current = new Date(clock.current.getTime() + 5 * DAY);
    const second = await signIn(app);
    const secondEnd = (await status(app, second.auth)).body.entitlement.trialEndsAt;
    expect(secondEnd).toBe(firstEnd);
  });

  it('still has access on day 14 and none on day 16', async () => {
    const {app, clock} = buildTestApp();
    const {auth} = await signIn(app);
    const start = clock.current.getTime();
    clock.current = new Date(start + 14 * DAY);
    expect((await status(app, auth)).body.entitlement.hasAccess).toBe(true);
    clock.current = new Date(start + 16 * DAY);
    const late = (await status(app, auth)).body.entitlement;
    expect(late).toMatchObject({status: 'expired', hasAccess: false});
  });

  it('honours TRIAL_DAYS', async () => {
    const {app, clock} = buildTestApp({env: {TRIAL_DAYS: '3'}});
    const {auth} = await signIn(app);
    const res = await status(app, auth);
    expect(new Date(res.body.entitlement.trialEndsAt).getTime() - clock.current.getTime()).toBe(3 * DAY);
  });

  it('gives each account its own trial', async () => {
    const {app, clock} = buildTestApp();
    await signIn(app, 'sub-1', 'a@example.com');
    clock.current = new Date(clock.current.getTime() + 20 * DAY);
    const other = await signIn(app, 'sub-2', 'b@example.com');
    expect((await status(app, other.auth)).body.entitlement.status).toBe('trial');
  });

  it('is included in GET /v1/me', async () => {
    const {app} = buildTestApp();
    const {auth} = await signIn(app);
    const res = await request(app).get('/v1/me').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.entitlement).toMatchObject({status: 'trial', hasAccess: true});
    expect(res.body.user.email).toBe('ann@example.com');
  });

  it('needs sign-in', async () => {
    const {app} = buildTestApp();
    expect((await request(app).get('/v1/billing/status')).status).toBe(401);
  });

  it('gives the app an account id to send to Google with a purchase', async () => {
    const {app} = buildTestApp();
    const {user, auth} = await signIn(app);
    const res = await status(app, auth);
    expect(res.body.entitlement.accountId).toBe(billingAccountId(user.id));
  });
});

describe('POST /v1/billing/verify', () => {
  it.each([['monthly'], ['quarterly'], ['yearly']])('accepts a %s purchase', async plan => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const token = `fake:${plan}:active:30`;
    const res = await verify(app, auth, token);
    expect(res.status).toBe(200);
    expect(res.body.entitlement).toMatchObject({status: 'subscribed', hasAccess: true, plan, autoRenewing: true});
    expect(playClient.acknowledgedTokens.has(token)).toBe(true);
  });

  it('keeps access after the trial has ended', async () => {
    const {app, clock} = buildTestApp();
    const {auth} = await signIn(app);
    await verify(app, auth, 'fake:monthly:active:30');
    clock.current = new Date(clock.current.getTime() + 20 * DAY);
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'subscribed', hasAccess: true});
  });

  it('acknowledges only once', async () => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const spy = jest.spyOn(playClient, 'acknowledge');
    await verify(app, auth, 'fake:monthly:active:30');
    await verify(app, auth, 'fake:monthly:active:30');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('rejects a token Google does not know', async () => {
    const {app} = buildTestApp();
    const {auth} = await signIn(app);
    const res = await verify(app, auth, 'not-a-real-purchase-token');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_purchase');
  });

  it('rejects a purchase for another product', async () => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    playClient.setOverride('fake:monthly:active:30', {productId: 'some_other_product'});
    const res = await verify(app, auth, 'fake:monthly:active:30');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_purchase');
  });

  it('rejects an unknown plan', async () => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    playClient.setOverride('fake:monthly:active:30', {basePlanId: 'weekly'});
    const res = await verify(app, auth, 'fake:monthly:active:30');
    expect(res.status).toBe(400);
  });

  it('rejects a purchase made by a different account', async () => {
    const {app} = buildTestApp();
    const {auth} = await signIn(app);
    const res = await verify(app, auth, 'fake:monthly:active:30:someone-elses-account-id');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('purchase_account_mismatch');
  });

  it('does not let a second account claim a token the first one used', async () => {
    const {app} = buildTestApp();
    const ann = await signIn(app, 'sub-1', 'ann@example.com');
    const bob = await signIn(app, 'sub-2', 'bob@example.com');
    const token = 'fake:yearly:active:300';
    expect((await verify(app, ann.auth, token)).status).toBe(200);
    const res = await verify(app, bob.auth, token);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('purchase_already_used');
    expect((await status(app, bob.auth)).body.entitlement.plan).toBeNull();
  });

  it('replaces the old subscription on a plan change', async () => {
    const {app, playClient, stores} = buildTestApp();
    const {user, auth} = await signIn(app);
    await verify(app, auth, 'fake:monthly:active:10');
    playClient.setOverride('fake:yearly:active:300', {linkedPurchaseToken: 'fake:monthly:active:10'});
    const res = await verify(app, auth, 'fake:yearly:active:300');
    expect(res.body.entitlement.plan).toBe('yearly');
    expect((await stores.subscriptions.findByToken('fake:monthly:active:10')).state).toBe('replaced');
    expect(user.id).toBeDefined();
  });

  it('gives no access for an expired purchase', async () => {
    const {app, clock} = buildTestApp();
    const {auth} = await signIn(app);
    clock.current = new Date(clock.current.getTime() + 30 * DAY);
    const res = await verify(app, auth, 'fake:monthly:expired:-2');
    expect(res.body.entitlement).toMatchObject({status: 'expired', hasAccess: false});
  });

  it('validates the body', async () => {
    const {app} = buildTestApp();
    const {auth} = await signIn(app);
    expect((await request(app).post('/v1/billing/verify').set(auth).send({})).status).toBe(400);
    expect((await request(app).post('/v1/billing/verify').set(auth).send({purchaseToken: 'x', extra: 1})).status).toBe(400);
  });

  it('needs sign-in', async () => {
    const {app} = buildTestApp();
    const res = await request(app).post('/v1/billing/verify').send({purchaseToken: 'fake:monthly:active:30'});
    expect(res.status).toBe(401);
  });

  it('answers 503 when billing is not configured', async () => {
    const {app} = buildTestApp({billing: false});
    const {auth} = await signIn(app);
    const res = await verify(app, auth, 'fake:monthly:active:30');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('billing_not_configured');
  });

  it('answers 502 when Google cannot be reached', async () => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    playClient.getSubscription = async () => {
      throw new Error('network down');
    };
    expect((await verify(app, auth, 'fake:monthly:active:30')).status).toBe(502);
  });
});

describe('status re-check with Google', () => {
  it('picks up a renewal when the stored period has ended', async () => {
    const {app, clock, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const token = 'fake:monthly:active:30';
    await verify(app, auth, token);
    clock.current = new Date(clock.current.getTime() + 31 * DAY);
    playClient.setOverride(token, {expiresAt: new Date(clock.current.getTime() + 29 * DAY).toISOString()});
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'subscribed', hasAccess: true});
  });

  it('answers with what is stored when Google is down', async () => {
    const {app, clock, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    await verify(app, auth, 'fake:monthly:active:30');
    clock.current = new Date(clock.current.getTime() + 31 * DAY);
    playClient.getSubscription = async () => {
      throw new Error('down');
    };
    const res = await status(app, auth);
    expect(res.status).toBe(200);
    expect(res.body.entitlement.hasAccess).toBe(false);
  });
});

describe('POST /v1/billing/rtdn', () => {
  it('rejects a push with a bad identity token', async () => {
    const {app} = buildTestApp();
    const res = await push(app, {testNotification: {version: '1.0'}}, {token: 'forged'});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('invalid_push');
  });

  it('answers 503 when notifications are not configured', async () => {
    const {app} = buildTestApp({billing: false});
    expect((await push(app, {testNotification: {}})).status).toBe(503);
  });

  it('accepts the test notification from Play Console', async () => {
    const {app} = buildTestApp();
    const res = await push(app, {packageName: PKG, testNotification: {version: '1.0'}});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ok: true, handled: true, reason: 'test'});
  });

  it('extends access when Google reports a renewal', async () => {
    const {app, clock, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const token = 'fake:monthly:active:5';
    await verify(app, auth, token);
    clock.current = new Date(clock.current.getTime() + 6 * DAY);
    playClient.setOverride(token, {expiresAt: new Date(clock.current.getTime() + 30 * DAY).toISOString()});
    const res = await push(app, renewal(token));
    expect(res.body).toMatchObject({handled: true, reason: 'updated'});
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'subscribed', hasAccess: true});
  });

  it('keeps access until the end after a cancellation', async () => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const token = 'fake:monthly:active:12';
    await verify(app, auth, token);
    playClient.setOverride(token, {state: 'canceled', autoRenewing: false});
    await push(app, {packageName: PKG, subscriptionNotification: {notificationType: 3, purchaseToken: token}});
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'subscribed', hasAccess: true, autoRenewing: false});
  });

  it('moves a failed payment into the grace period and then on hold', async () => {
    const {app, clock, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const token = 'fake:monthly:active:1';
    await verify(app, auth, token);
    clock.current = new Date(clock.current.getTime() + 20 * DAY);
    playClient.setOverride(token, {state: 'grace', expiresAt: new Date(clock.current.getTime() - DAY).toISOString()});
    await push(app, renewal(token), {messageId: 'm-grace'});
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'grace', hasAccess: true});
    playClient.setOverride(token, {state: 'on_hold'});
    await push(app, renewal(token), {messageId: 'm-hold'});
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'on_hold', hasAccess: false});
  });

  it('removes access when a purchase is refunded', async () => {
    const {app, clock} = buildTestApp();
    const {auth} = await signIn(app);
    const token = 'fake:yearly:active:200';
    await verify(app, auth, token);
    clock.current = new Date(clock.current.getTime() + 20 * DAY);
    const res = await push(app, {packageName: PKG, voidedPurchaseNotification: {purchaseToken: token, productType: 1, refundType: 1}});
    expect(res.body).toMatchObject({handled: true, reason: 'voided'});
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'expired', hasAccess: false});
  });

  it('ignores a repeated message', async () => {
    const {app, playClient} = buildTestApp();
    const {auth} = await signIn(app);
    const token = 'fake:monthly:active:5';
    await verify(app, auth, token);
    const spy = jest.spyOn(playClient, 'getSubscription');
    await push(app, renewal(token), {messageId: 'same'});
    const second = await push(app, renewal(token), {messageId: 'same'});
    expect(second.body).toMatchObject({handled: false, reason: 'duplicate'});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('ignores a purchase the app has not claimed yet, without failing', async () => {
    const {app} = buildTestApp();
    const res = await push(app, renewal('fake:monthly:active:5'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({handled: false, reason: 'unknown_token'});
  });

  it('ignores a notification for another app', async () => {
    const {app} = buildTestApp();
    const res = await push(app, {packageName: 'com.someone.else', testNotification: {}});
    expect(res.body).toMatchObject({handled: false, reason: 'other_package'});
  });

  it('rejects garbage message data', async () => {
    const {app} = buildTestApp();
    const res = await request(app)
      .post('/v1/billing/rtdn')
      .set('Authorization', 'Bearer good-push')
      .send({message: {data: '!!!not-base64-json!!!', messageId: 'x'}});
    expect(res.status).toBe(400);
  });
});

describe('development tools', () => {
  const DEV = {DEV_LOGIN: 'true'};

  it('are not mounted by default', async () => {
    const {app} = buildTestApp();
    const res = await request(app).post('/v1/auth/dev').send({email: 'a@example.com', deviceId: DEVICE_ID});
    expect(res.status).toBe(404);
  });

  it('sign in without Google and start a trial', async () => {
    const {app} = buildTestApp({env: DEV, googleVerifier: null});
    const res = await request(app).post('/v1/auth/dev').send({email: 'a@example.com', deviceId: DEVICE_ID});
    expect(res.status).toBe(200);
    const auth = {Authorization: `Bearer ${res.body.accessToken}`};
    expect((await status(app, auth)).body.entitlement.status).toBe('trial');
  });

  it('can move the trial end to test the paywall', async () => {
    const {app} = buildTestApp({env: DEV, googleVerifier: null});
    const res = await request(app).post('/v1/auth/dev').send({email: 'a@example.com', deviceId: DEVICE_ID});
    const auth = {Authorization: `Bearer ${res.body.accessToken}`};
    await request(app).post('/v1/dev/trial').set(auth).send({daysLeft: -1}).expect(200);
    expect((await status(app, auth)).body.entitlement).toMatchObject({status: 'expired', hasAccess: false});
    await request(app).post('/v1/dev/trial').set(auth).send({daysLeft: 3}).expect(200);
    expect((await status(app, auth)).body.entitlement.status).toBe('trial');
  });

  it('can switch the account between every plan state', async () => {
    const {app} = buildTestApp({env: DEV, googleVerifier: null});
    const res = await request(app).post('/v1/auth/dev').send({email: 'a@example.com', deviceId: DEVICE_ID});
    const auth = {Authorization: `Bearer ${res.body.accessToken}`};
    const cases = [
      ['monthly', 'subscribed', 'monthly', true],
      ['yearly', 'subscribed', 'yearly', true],
      ['quarterly', 'subscribed', 'quarterly', true],
      ['plan_ending', 'subscribed', 'monthly', true],
      ['plan_expired', 'expired', 'monthly', false],
      ['trial', 'trial', null, true],
      ['expired', 'expired', null, false],
    ];
    for (const [scenario, state, plan, hasAccess] of cases) {
      await request(app).post('/v1/dev/plan').set(auth).send({scenario}).expect(200);
      const {entitlement} = (await status(app, auth)).body;
      expect([scenario, entitlement.status, entitlement.plan, entitlement.hasAccess]).toEqual([scenario, state, plan, hasAccess]);
    }
    await request(app).post('/v1/dev/plan').set(auth).send({scenario: 'free-forever'}).expect(400);
  });
});

describe('config safety', () => {
  it('refuses the fake billing switch in production', () => {
    expect(() => loadConfig({...BASE_ENV, NODE_ENV: 'production', BILLING_FAKE: 'true'})).toThrow(/BILLING_FAKE/);
  });

  it('refuses the dev sign-in switch in production', () => {
    expect(() => loadConfig({...BASE_ENV, NODE_ENV: 'production', DEV_LOGIN: 'true'})).toThrow(/DEV_LOGIN/);
  });

  it('refuses an unreadable service account', () => {
    expect(() => loadConfig({...BASE_ENV, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{nope'})).toThrow(/GOOGLE_PLAY_SERVICE_ACCOUNT_JSON/);
  });

  it('defaults to the B-Discipline package, product and a 15 day trial', () => {
    const config = loadConfig(BASE_ENV);
    expect(config.billing).toMatchObject({packageName: 'com.bdiscipline.app', productId: 'bdiscipline_pro', fake: false});
    expect(config.trialDays).toBe(15);
  });
});

describe('plan testing for listed accounts', () => {
  const signIn = async (app, sub, email) => {
    const res = await request(app).post('/v1/auth/google').send({idToken: googleToken(sub, email), deviceId: DEVICE_ID});
    return {Authorization: `Bearer ${res.body.accessToken}`};
  };
  const env = {NODE_ENV: 'production', TEST_PLAN_EMAILS: 'Tester@example.com'};

  it('lets a listed account switch its own plan', async () => {
    const {app} = buildTestApp({env});
    const auth = await signIn(app, 's1', 'tester@example.com');
    await request(app).get('/v1/dev/plan').set(auth).expect(200);
    await request(app).post('/v1/dev/plan').set(auth).send({scenario: 'yearly'}).expect(200);
    await request(app).post('/v1/auth/dev').send({email: 'a@example.com', deviceId: DEVICE_ID}).expect(404);
  });

  it('refuses every other account and signed-out callers', async () => {
    const {app} = buildTestApp({env});
    const auth = await signIn(app, 's2', 'someone@example.com');
    await request(app).get('/v1/dev/plan').set(auth).expect(403);
    await request(app).post('/v1/dev/plan').set(auth).send({scenario: 'yearly'}).expect(403);
    await request(app).post('/v1/dev/trial').set(auth).send({daysLeft: 99}).expect(403);
    await request(app).get('/v1/dev/plan').expect(401);
  });

  it('has no test routes when no account is listed', async () => {
    const {app} = buildTestApp({env: {NODE_ENV: 'production'}});
    const auth = await signIn(app, 's3', 'tester@example.com');
    await request(app).get('/v1/dev/plan').set(auth).expect(404);
  });
});
