const express = require('express');
const {z} = require('zod');
const {validateBody} = require('../../middleware/validate');
const {unauthorized} = require('../../lib/errors');

const verifyBody = z.object({purchaseToken: z.string().min(10).max(4096)}).strict();

// Google Pub/Sub push body: {message: {data, messageId}, subscription}
const pushBody = z
  .object({
    message: z.object({data: z.string().max(20000), messageId: z.string().min(1).max(100)}).passthrough(),
    subscription: z.string().optional(),
  })
  .passthrough();

function createBillingRouter({requireAuth, billingService, rtdnVerifier, limiter}) {
  const router = express.Router();

  router.post('/verify', limiter, requireAuth, validateBody(verifyBody), async (req, res) => {
    res.json({entitlement: await billingService.verifyPurchase({user: req.user, purchaseToken: req.body.purchaseToken})});
  });

  router.get('/status', requireAuth, async (req, res) => {
    res.json({entitlement: await billingService.getStatus(req.user)});
  });

  router.post('/rtdn', validateBody(pushBody), async (req, res) => {
    if (!rtdnVerifier) {
      return res.status(503).json({error: {code: 'billing_not_configured', message: 'Notifications are not configured.'}});
    }
    const header = req.get('authorization') || '';
    try {
      await rtdnVerifier.verify(header.replace(/^Bearer /, ''));
    } catch (error) {
      req.log.warn({reason: error.message}, 'Push notification rejected');
      throw unauthorized('invalid_push', 'The notification could not be verified.');
    }
    const result = await billingService.handleNotification({
      messageId: req.body.message.messageId,
      data: req.body.message.data,
    });
    return res.status(200).json({ok: true, ...result});
  });

  return router;
}

module.exports = {createBillingRouter};
