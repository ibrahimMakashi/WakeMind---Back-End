const express = require('express');

// Settings the app reads on start. Public: no sign-in needed, nothing secret.
function createConfigRouter({config}) {
  const router = express.Router();
  router.get('/', (req, res) => {
    res.json({
      minAppVersion: config.minAppVersion,
      offlineGraceDays: config.offlineGraceDays,
      flags: {},
      billing: {
        productId: config.billing.productId,
        basePlans: ['monthly', 'quarterly', 'yearly'],
        trialDays: config.trialDays,
      },
    });
  });
  return router;
}

module.exports = {createConfigRouter};
