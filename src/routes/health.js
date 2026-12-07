const express = require('express');

// Reports whether the server and its database are up. The app and uptime checks call this.
function createHealthRouter({checkDb}) {
  const router = express.Router();
  router.get('/health', async (req, res) => {
    const dbUp = await checkDb();
    res.status(dbUp ? 200 : 503).json({ok: dbUp, db: dbUp ? 'up' : 'down', time: new Date().toISOString()});
  });
  return router;
}

module.exports = {createHealthRouter};
