const express = require('express');
const {z} = require('zod');
const {validateBody} = require('../../middleware/validate');

const trialBody = z.object({daysLeft: z.number().int().min(-60).max(365)}).strict();

// Account states the app can be switched to while testing.
const SCENARIOS = {
  trial: {trialDays: 15},
  trial_ending: {trialDays: 2},
  monthly: {trialDays: -30, plan: 'monthly', days: 30},
  quarterly: {trialDays: -30, plan: 'quarterly', days: 91},
  yearly: {trialDays: -30, plan: 'yearly', days: 365},
  plan_ending: {trialDays: -30, plan: 'monthly', days: 2, autoRenewing: false},
  plan_expired: {trialDays: -30, plan: 'monthly', days: -1, state: 'expired', autoRenewing: false},
  expired: {trialDays: -1},
};
const planBody = z.object({scenario: z.enum(Object.keys(SCENARIOS))}).strict();

// Tools for testing on a phone. With DEV_LOGIN (never in production) every account may use them.
// Otherwise only the accounts listed in TEST_PLAN_EMAILS may, and only on their own account.
function createDevRouter({requireAuth, stores, testerEmails = null, now = () => new Date()}) {
  const router = express.Router();
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  function requireTester(req, res, next) {
    if (testerEmails && !testerEmails.includes(String(req.user.email).toLowerCase())) {
      return res.status(403).json({error: {code: 'not_a_tester', message: 'This account cannot use test tools.'}});
    }
    return next();
  }
  const tester = [requireAuth, requireTester];

  // The app shows its test section only when this succeeds.
  router.get('/plan', tester, (req, res) => res.json({allowed: true}));

  // Moves the end of the signed-in user's trial. daysLeft can be negative to expire it.
  router.post('/trial', tester, validateBody(trialBody), async (req, res) => {
    const endsAt = new Date(now().getTime() + req.body.daysLeft * MS_PER_DAY);
    const user = await stores.users.setTrialEnd(req.user.id, endsAt);
    res.json({trialEndsAt: user.trialEndsAt});
  });

  // Puts the signed-in user into one of the states above. Only test purchases are touched.
  router.post('/plan', tester, validateBody(planBody), async (req, res) => {
    const scenario = SCENARIOS[req.body.scenario];
    const userId = req.user.id;
    const at = days => new Date(now().getTime() + days * MS_PER_DAY);

    const existing = await stores.subscriptions.listByUser(userId);
    for (const item of existing.filter(entry => /^(dev|fake):/.test(entry.purchaseToken))) {
      await stores.subscriptions.setState(item.purchaseToken, 'replaced');
    }
    if (scenario.plan) {
      await stores.subscriptions.upsertByToken({
        userId,
        productId: 'dev',
        basePlanId: scenario.plan,
        plan: scenario.plan,
        purchaseToken: `dev:${userId}:${scenario.plan}`,
        linkedPurchaseToken: '',
        state: scenario.state || 'active',
        startedAt: now(),
        expiresAt: at(scenario.days),
        autoRenewing: scenario.autoRenewing !== false,
        acknowledged: true,
        lastVerifiedAt: now(),
      });
    }
    await stores.users.setTrialEnd(userId, at(scenario.trialDays));
    res.json({ok: true, scenario: req.body.scenario});
  });

  return router;
}

module.exports = {createDevRouter};
