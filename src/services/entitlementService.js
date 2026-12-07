const crypto = require('node:crypto');

// States that give access while the paid period lasts, even if the user cancelled renewal.
const PAID_ACCESS_STATES = new Set(['active', 'canceled']);

function toDate(value) {
  return value ? new Date(value) : null;
}

function iso(value) {
  const date = toDate(value);
  return date ? date.toISOString() : null;
}

// The newest subscription that still counts. Replaced ones were swapped for a newer purchase.
function pickSubscription(subscriptions) {
  const candidates = (subscriptions || []).filter(item => item.state !== 'replaced');
  if (candidates.length === 0) {
    return null;
  }
  return candidates.reduce((best, item) => {
    const bestTime = toDate(best.expiresAt) ? toDate(best.expiresAt).getTime() : 0;
    const itemTime = toDate(item.expiresAt) ? toDate(item.expiresAt).getTime() : 0;
    return itemTime > bestTime ? item : best;
  });
}

function hasPaidAccess(subscription, nowMs) {
  if (!subscription) {
    return false;
  }
  if (subscription.state === 'grace') {
    return true;
  }
  const expiresAt = toDate(subscription.expiresAt);
  return PAID_ACCESS_STATES.has(subscription.state) && expiresAt !== null && expiresAt.getTime() > nowMs;
}

/**
 * The single rule for "does this user have access".
 * Order: a paid subscription, then the free trial, then nothing.
 * Pure function: no database, no clock of its own.
 */
function computeEntitlement({user, subscription, now}) {
  const nowMs = now.getTime();
  const trialEndsAt = toDate(user.trialEndsAt);
  const trialActive = trialEndsAt !== null && trialEndsAt.getTime() > nowMs;

  const base = {
    plan: subscription ? subscription.plan : null,
    trialEndsAt: iso(trialEndsAt),
    expiresAt: subscription ? iso(subscription.expiresAt) : null,
    autoRenewing: subscription ? Boolean(subscription.autoRenewing) : false,
    serverTime: now.toISOString(),
  };

  if (hasPaidAccess(subscription, nowMs)) {
    return {...base, status: subscription.state === 'grace' ? 'grace' : 'subscribed', hasAccess: true};
  }
  if (trialActive) {
    return {...base, status: 'trial', hasAccess: true};
  }
  if (subscription && subscription.state === 'on_hold') {
    return {...base, status: 'on_hold', hasAccess: false};
  }
  if (subscription && subscription.state === 'pending') {
    return {...base, status: 'pending', hasAccess: false};
  }
  return {...base, status: 'expired', hasAccess: false};
}

// The id sent to Google with a purchase. It is not reversible and holds no personal data.
function billingAccountId(userId) {
  return crypto.createHash('sha256').update(`bdiscipline:${userId}`).digest('hex').slice(0, 32);
}

module.exports = {computeEntitlement, pickSubscription, billingAccountId};
