const {createPlayClient, normalizeSubscription, PlayError} = require('../src/services/playClient');

const authClient = {getRequestHeaders: async () => ({Authorization: 'Bearer test'})};

const GOOGLE_ANSWER = {
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
  startTime: '2026-01-01T00:00:00Z',
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  linkedPurchaseToken: 'old-token',
  externalAccountIdentifiers: {obfuscatedExternalAccountId: 'acct-1'},
  lineItems: [
    {
      productId: 'bdiscipline_pro',
      expiryTime: '2026-02-01T00:00:00Z',
      autoRenewingPlan: {autoRenewEnabled: true},
      offerDetails: {basePlanId: 'quarterly'},
    },
  ],
};

function fetchReturning(status, body) {
  return jest.fn(async () => ({
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  }));
}

describe('normalizeSubscription', () => {
  it('maps the Google answer', () => {
    expect(normalizeSubscription(GOOGLE_ANSWER)).toEqual({
      productId: 'bdiscipline_pro',
      basePlanId: 'quarterly',
      state: 'active',
      startedAt: '2026-01-01T00:00:00Z',
      expiresAt: '2026-02-01T00:00:00Z',
      autoRenewing: true,
      acknowledged: false,
      obfuscatedAccountId: 'acct-1',
      linkedPurchaseToken: 'old-token',
    });
  });

  it.each([
    ['SUBSCRIPTION_STATE_CANCELED', 'canceled'],
    ['SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'grace'],
    ['SUBSCRIPTION_STATE_ON_HOLD', 'on_hold'],
    ['SUBSCRIPTION_STATE_PAUSED', 'paused'],
    ['SUBSCRIPTION_STATE_PENDING', 'pending'],
    ['SUBSCRIPTION_STATE_EXPIRED', 'expired'],
    ['SOMETHING_NEW', 'expired'],
  ])('maps %s to %s', (googleState, expected) => {
    expect(normalizeSubscription({...GOOGLE_ANSWER, subscriptionState: googleState}).state).toBe(expected);
  });

  it('copes with a nearly empty answer', () => {
    expect(normalizeSubscription({})).toMatchObject({productId: '', basePlanId: '', state: 'expired', autoRenewing: false});
  });
});

describe('createPlayClient', () => {
  it('asks Google for the subscription with the service account', async () => {
    const fetchImpl = fetchReturning(200, GOOGLE_ANSWER);
    const client = createPlayClient({packageName: 'com.bdiscipline.app', fetchImpl, authClient});
    const result = await client.getSubscription('tok/en');
    expect(result.basePlanId).toBe('quarterly');
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.bdiscipline.app/purchases/subscriptionsv2/tokens/tok%2Fen',
    );
    expect(options.method).toBe('GET');
    expect(options.headers.Authorization).toBe('Bearer test');
  });

  it('acknowledges through the subscriptions endpoint', async () => {
    const fetchImpl = fetchReturning(200, {});
    const client = createPlayClient({packageName: 'com.bdiscipline.app', fetchImpl, authClient});
    await client.acknowledge('bdiscipline_pro', 'tok');
    expect(fetchImpl.mock.calls[0][0]).toMatch(/purchases\/subscriptions\/bdiscipline_pro\/tokens\/tok:acknowledge$/);
    expect(fetchImpl.mock.calls[0][1].method).toBe('POST');
  });

  it('reports an unknown purchase as not_found', async () => {
    const client = createPlayClient({packageName: 'p', fetchImpl: fetchReturning(404, {}), authClient});
    await expect(client.getSubscription('x')).rejects.toMatchObject({name: 'PlayError', code: 'not_found'});
  });

  it('reports a Google outage as unavailable', async () => {
    const client = createPlayClient({packageName: 'p', fetchImpl: fetchReturning(500, {}), authClient});
    await expect(client.getSubscription('x')).rejects.toMatchObject({code: 'unavailable'});
  });

  it('reports a network failure as unavailable', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error('offline');
    });
    const client = createPlayClient({packageName: 'p', fetchImpl, authClient});
    await expect(client.getSubscription('x')).rejects.toBeInstanceOf(PlayError);
  });

  it('reports a credential failure as unavailable', async () => {
    const badAuth = {
      getRequestHeaders: async () => {
        throw new Error('bad key');
      },
    };
    const client = createPlayClient({packageName: 'p', fetchImpl: fetchReturning(200, {}), authClient: badAuth});
    await expect(client.getSubscription('x')).rejects.toMatchObject({code: 'unavailable'});
  });
});
