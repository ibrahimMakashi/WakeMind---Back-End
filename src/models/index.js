const User = require('./User');
const Device = require('./Device');
const Session = require('./Session');
const Subscription = require('./Subscription');
const BillingEvent = require('./BillingEvent');
const WakeEvent = require('./WakeEvent');
const Backup = require('./Backup');

// Creates the collections and indexes, which also creates the database on a fresh cluster.
async function prepareDatabase() {
  const models = [User, Device, Session, Subscription, BillingEvent, WakeEvent, Backup];
  await Promise.all(models.map(model => model.createCollection()));
  await Promise.all(models.map(model => model.syncIndexes()));
}

module.exports = {User, Device, Session, Subscription, BillingEvent, WakeEvent, Backup, prepareDatabase};
