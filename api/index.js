// Entry point on Vercel, which runs one function per request instead of a listening server.
const {loadConfig} = require('../src/config/env');
const {createLogger} = require('../src/lib/logger');
const {bootstrap} = require('../src/bootstrap');

let ready = null;

// Built once and reused while the function instance stays warm. A failure is retried next time.
function getApp() {
  if (!ready) {
    ready = Promise.resolve()
      .then(() => {
        const config = loadConfig();
        return bootstrap(config, createLogger(config.logLevel));
      })
      .catch(error => {
        ready = null;
        throw error;
      });
  }
  return ready;
}

module.exports = async (req, res) => {
  let app;
  try {
    app = await getApp();
  } catch (error) {
    // The reason goes to the Vercel logs only: it can name hosts and settings.
    console.error('Server could not start:', error.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ok: false, error: 'Server could not start. See the logs.'}));
    return;
  }
  app(req, res);
};
