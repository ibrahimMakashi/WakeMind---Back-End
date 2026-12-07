const express = require('express');
const {publicUser} = require('../../services/authService');

function createMeRouter({requireAuth, billingService}) {
  const router = express.Router();
  router.get('/', requireAuth, async (req, res) => {
    res.json({user: publicUser(req.user), entitlement: await billingService.getStatus(req.user)});
  });
  return router;
}

module.exports = {createMeRouter};
