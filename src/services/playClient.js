const {GoogleAuth} = require('google-auth-library');

const API_ROOT = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

class PlayError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PlayError';
    this.code = code; // 'not_found' | 'unavailable'
  }
}

const STATE_MAP = {
  SUBSCRIPTION_STATE_ACTIVE: 'active',
  SUBSCRIPTION_STATE_CANCELED: 'canceled',
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: 'grace',
  SUBSCRIPTION_STATE_ON_HOLD: 'on_hold',
  SUBSCRIPTION_STATE_PAUSED: 'paused',
  SUBSCRIPTION_STATE_PENDING: 'pending',
  SUBSCRIPTION_STATE_EXPIRED: 'expired',
  SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED: 'expired',
};

// Turns Google's answer into the small shape the rest of the server uses.
function normalizeSubscription(raw) {
  const line = (raw.lineItems && raw.lineItems[0]) || {};
  const offer = line.offerDetails || {};
  const plan = line.autoRenewingPlan || {};
  const ids = raw.externalAccountIdentifiers || {};
  return {
    productId: line.productId || '',
    basePlanId: offer.basePlanId || '',
    state: STATE_MAP[raw.subscriptionState] || 'expired',
    startedAt: raw.startTime || null,
    expiresAt: line.expiryTime || null,
    autoRenewing: plan.autoRenewEnabled === true,
    acknowledged: raw.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    obfuscatedAccountId: ids.obfuscatedExternalAccountId || '',
    linkedPurchaseToken: raw.linkedPurchaseToken || '',
  };
}

function createPlayClient({packageName, serviceAccountJson, fetchImpl = fetch, authClient}) {
  const auth =
    authClient ||
    new GoogleAuth({credentials: JSON.parse(serviceAccountJson), scopes: [SCOPE]});

  async function call(method, path, body) {
    let headers;
    try {
      headers = await auth.getRequestHeaders();
    } catch (error) {
      throw new PlayError('unavailable', 'Could not authenticate with Google Play.');
    }
    let response;
    try {
      response = await fetchImpl(`${API_ROOT}/${encodeURIComponent(packageName)}/${path}`, {
        method,
        headers: {...headers, 'Content-Type': 'application/json'},
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new PlayError('unavailable', 'Google Play could not be reached.');
    }
    if (response.status === 404 || response.status === 410 || response.status === 400) {
      throw new PlayError('not_found', 'Google Play does not know this purchase.');
    }
    if (!response.ok) {
      throw new PlayError('unavailable', `Google Play answered ${response.status}.`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  return {
    async getSubscription(purchaseToken) {
      const raw = await call('GET', `purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`);
      return normalizeSubscription(raw);
    },
    async acknowledge(productId, purchaseToken) {
      await call(
        'POST',
        `purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
        {},
      );
    },
  };
}

module.exports = {createPlayClient, normalizeSubscription, PlayError};
