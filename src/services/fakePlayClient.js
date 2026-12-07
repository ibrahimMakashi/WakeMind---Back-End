const {PlayError} = require('./playClient');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const STATES = ['active', 'canceled', 'grace', 'on_hold', 'paused', 'pending', 'expired'];

/**
 * Stands in for Google Play while developing and in tests. It is never used in production.
 * Token format: fake:<plan>:<state>:<daysUntilExpiry>[:<accountId>]
 * Example: fake:yearly:active:30   or   fake:monthly:expired:-2
 */
function createFakePlayClient({productId, now = () => new Date()}) {
  const acknowledged = new Set();
  const overrides = new Map();

  return {
    acknowledgedTokens: acknowledged,
    // Lets a test change what Google "says" about a token, like a renewal or a refund.
    setOverride(token, changes) {
      overrides.set(token, {...(overrides.get(token) || {}), ...changes});
    },
    async getSubscription(token, {accountId} = {}) {
      const [kind, plan, state, days, tokenAccount] = String(token).split(':');
      if (kind !== 'fake' || !['monthly', 'quarterly', 'yearly'].includes(plan) || !STATES.includes(state)) {
        throw new PlayError('not_found', 'Google Play does not know this purchase.');
      }
      const daysNumber = Number(days);
      const start = new Date(now().getTime() - 5 * MS_PER_DAY);
      const base = {
        productId,
        basePlanId: plan,
        state,
        startedAt: start.toISOString(),
        expiresAt: new Date(now().getTime() + (Number.isFinite(daysNumber) ? daysNumber : 30) * MS_PER_DAY).toISOString(),
        autoRenewing: state === 'active',
        acknowledged: acknowledged.has(token),
        obfuscatedAccountId: tokenAccount || accountId || '',
        linkedPurchaseToken: '',
      };
      return {...base, ...(overrides.get(token) || {})};
    },
    async acknowledge(product, token) {
      acknowledged.add(token);
    },
  };
}

module.exports = {createFakePlayClient};
