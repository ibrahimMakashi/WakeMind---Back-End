const mongoose = require('mongoose');
const {loadConfig} = require('./config/env');
const {createLogger} = require('./lib/logger');
const {bootstrap} = require('./bootstrap');

async function main() {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);
  const app = await bootstrap(config, logger);
  const server = app.listen(config.port, config.host, () => {
    logger.info({port: config.port}, 'WakeMind server listening');
  });

  async function shutdown(signal) {
    logger.info({signal}, 'Shutting down');
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch(error => {
  // Startup failures must be loud. The process exits so nothing half-started keeps running.
  console.error(error);
  process.exit(1);
});
