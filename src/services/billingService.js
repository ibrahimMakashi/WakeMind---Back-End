const {computeEntitlement, pickSubscription, billingAccountId} = require('./entitlementService');
const {PlayError} = require('./playClient');
const {AppError, badRequest, forbidden, serviceUnavailable} = require('../lib/errors');

const PLANS = ['monthly', 'quarterly', 'yearly'];
const MS_PER_MINUTE = 60 * 1000;
const RECHECK_WINDOW_MS = 60 * MS_PER_MINUTE; // re-check with Google when expiry is this close
const RECHECK_MIN_AGE_MS = 15 * MS_PER_MINUTE; // but not more often than this

function createBillingService({stores, playClient, config, logger, now = () => new Date()}) {
  function requirePlay() {
    if (!playClient) {
      throw serviceUnavailable('billing_not_configured', 'Purchases are not configured on this server.');
    }
    return playClient;
  }

  async function fetchFromPlay(purchaseToken, accountId) {
    try {
      return await requirePlay().getSubscription(purchaseToken, {accountId});
    } catch (error) {
      if (error instanceof PlayError && error.code === 'not_found') {
        throw badRequest('invalid_purchase', 'Google Play does not recognise this purchase.');
      }
      if (error instanceof AppError) {
        throw error;
      }
      logger.warn({err: error}, 'Google Play lookup failed');
      throw new AppError(502, 'play_unavailable', 'Google Play could not be reached. Try again soon.');
    }
  }

  function toRecord(userId, purchaseToken, play, acknowledged) {
    return {
      userId,
      productId: play.productId,
      basePlanId: play.basePlanId,
      plan: play.basePlanId,
      purchaseToken,
      linkedPurchaseToken: play.linkedPurchaseToken || '',
      state: play.state,
      startedAt: play.startedAt ? new Date(play.startedAt) : null,
      expiresAt: play.expiresAt ? new Date(play.expiresAt) : null,
      autoRenewing: play.autoRenewing,
      acknowledged,
      lastVerifiedAt: now(),
    };
  }

  async function acknowledgeIfNeeded(play, purchaseToken) {
    if (play.acknowledged || !['active', 'canceled', 'grace'].includes(play.state)) {
      return play.acknowledged;
    }
    try {
      await requirePlay().acknowledge(play.productId, purchaseToken);
      return true;
    } catch (error) {
      // Not fatal. Google keeps the purchase for 3 days and the next status check tries again.
      logger.warn({err: error}, 'Could not acknowledge the purchase yet');
      return false;
    }
  }

  async function entitlementFor(user) {
    const subscriptions = await stores.subscriptions.listByUser(user.id);
    const entitlement = computeEntitlement({user, subscription: pickSubscription(subscriptions), now: now()});
    return {...entitlement, accountId: billingAccountId(user.id)};
  }

  async function verifyPurchase({user, purchaseToken}) {
    requirePlay();
    const accountId = billingAccountId(user.id);

    const existing = await stores.subscriptions.findByToken(purchaseToken);
    if (existing && String(existing.userId) !== String(user.id)) {
      throw new AppError(409, 'purchase_already_used', 'This purchase belongs to another account.');
    }

    const play = await fetchFromPlay(purchaseToken, accountId);
    if (play.productId !== config.billing.productId) {
      throw badRequest('invalid_purchase', 'This purchase is not for this app.');
    }
    if (!PLANS.includes(play.basePlanId)) {
      throw badRequest('invalid_purchase', 'This purchase is not one of the plans.');
    }
    if (play.obfuscatedAccountId !== accountId) {
      throw forbidden('purchase_account_mismatch', 'This purchase was made by a different account.');
    }

    const acknowledged = await acknowledgeIfNeeded(play, purchaseToken);
    await stores.subscriptions.upsertByToken(toRecord(user.id, purchaseToken, play, acknowledged));
    if (play.linkedPurchaseToken) {
      // A plan change creates a new token. The old one no longer counts.
      const old = await stores.subscriptions.findByToken(play.linkedPurchaseToken);
      if (old && String(old.userId) === String(user.id)) {
        await stores.subscriptions.setState(play.linkedPurchaseToken, 'replaced');
      }
    }
    logger.info({userId: user.id, plan: play.basePlanId, state: play.state}, 'Purchase verified');
    return entitlementFor(user);
  }

  // Refreshes one stored subscription from Google. Used by notifications and status checks.
  async function resync(stored) {
    const play = await fetchFromPlay(stored.purchaseToken, billingAccountId(String(stored.userId)));
    const acknowledged = await acknowledgeIfNeeded(play, stored.purchaseToken);
    return stores.subscriptions.upsertByToken(
      toRecord(stored.userId, stored.purchaseToken, play, acknowledged),
    );
  }

  async function getStatus(user) {
    const subscriptions = await stores.subscriptions.listByUser(user.id);
    const current = pickSubscription(subscriptions);
    const nowMs = now().getTime();
    const worthChecking =
      current &&
      playClient &&
      ['active', 'canceled', 'grace', 'on_hold', 'pending'].includes(current.state) &&
      (!current.acknowledged ||
        (new Date(current.expiresAt).getTime() <= nowMs + RECHECK_WINDOW_MS &&
          nowMs - new Date(current.lastVerifiedAt).getTime() >= RECHECK_MIN_AGE_MS));
    if (worthChecking) {
      try {
        await resync(current);
      } catch (error) {
        // Google is unreachable. Answer with what is stored.
        logger.warn({err: error}, 'Status check could not refresh from Google Play');
      }
    }
    return entitlementFor(user);
  }

  // A Pub/Sub push from Google. Always returns normally for messages we understand.
  async function handleNotification({messageId, data}) {
    let payload;
    try {
      payload = JSON.parse(Buffer.from(data || '', 'base64').toString('utf8'));
    } catch (error) {
      throw badRequest('invalid_notification', 'The notification could not be read.');
    }
    if (payload.packageName && payload.packageName !== config.billing.packageName) {
      logger.warn({packageName: payload.packageName}, 'Notification for another app ignored');
      return {handled: false, reason: 'other_package'};
    }

    const isNew = await stores.billingEvents.recordOnce({
      messageId,
      type: payload.testNotification ? 'test' : payload.voidedPurchaseNotification ? 'voided' : 'subscription',
    });
    if (!isNew) {
      return {handled: false, reason: 'duplicate'};
    }
    if (payload.testNotification) {
      logger.info('Play test notification received');
      return {handled: true, reason: 'test'};
    }

    const voided = payload.voidedPurchaseNotification;
    const subscriptionEvent = payload.subscriptionNotification;
    const purchaseToken = (voided && voided.purchaseToken) || (subscriptionEvent && subscriptionEvent.purchaseToken);
    if (!purchaseToken) {
      return {handled: false, reason: 'nothing_to_do'};
    }

    const stored = await stores.subscriptions.findByToken(purchaseToken);
    if (!stored) {
      // The purchase has not been claimed by the app yet. The verify call will pick it up.
      logger.info('Notification for a purchase not yet verified by the app');
      return {handled: false, reason: 'unknown_token'};
    }

    if (voided) {
      await stores.subscriptions.upsertByToken({
        ...stored,
        state: 'expired',
        autoRenewing: false,
        expiresAt: now(),
        lastVerifiedAt: now(),
      });
      return {handled: true, reason: 'voided'};
    }

    await resync(stored);
    return {handled: true, reason: 'updated'};
  }

  return {verifyPurchase, getStatus, handleNotification, entitlementFor};
}

module.exports = {createBillingService, PLANS};
