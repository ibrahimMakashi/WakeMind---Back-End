const {User, Device, Session, Subscription, BillingEvent, WakeEvent, Backup} = require('../models');

function plain(doc) {
  if (!doc) {
    return null;
  }
  const {_id, ...rest} = doc.toObject ? doc.toObject() : doc;
  delete rest.__v;
  return {id: String(_id), ...rest};
}

function createMongoStores() {
  return {
    users: {
      async upsertFromGoogle({googleSub, email, name, picture, role}) {
        const doc = await User.findOneAndUpdate(
          {googleSub},
          {$set: {email, name, picture, role, lastSeenAt: new Date()}},
          {upsert: true, new: true, runValidators: true},
        );
        return plain(doc);
      },
      async findById(id) {
        if (!/^[a-f\d]{24}$/i.test(String(id))) {
          return null;
        }
        return plain(await User.findById(id));
      },
      // Sets the trial once. A user who already has a trial keeps it.
      async startTrialIfMissing(id, startedAt, endsAt) {
        const doc = await User.findOneAndUpdate(
          {_id: id, trialEndsAt: null},
          {$set: {trialStartedAt: startedAt, trialEndsAt: endsAt}},
          {new: true},
        );
        return doc ? plain(doc) : plain(await User.findById(id));
      },
      // Used by the development tools only.
      async setTrialEnd(id, endsAt) {
        return plain(await User.findByIdAndUpdate(id, {$set: {trialEndsAt: endsAt}}, {new: true}));
      },
    },
    subscriptions: {
      async findByToken(purchaseToken) {
        return plain(await Subscription.findOne({purchaseToken}));
      },
      async listByUser(userId) {
        const docs = await Subscription.find({userId}).sort({expiresAt: -1});
        return docs.map(plain);
      },
      async upsertByToken(record) {
        const doc = await Subscription.findOneAndUpdate(
          {purchaseToken: record.purchaseToken},
          {$set: record},
          {upsert: true, new: true, runValidators: true},
        );
        return plain(doc);
      },
      async setState(purchaseToken, state) {
        await Subscription.updateOne({purchaseToken}, {$set: {state}});
      },
    },
    billingEvents: {
      // Returns true the first time a message id is seen, false for a repeat.
      async recordOnce({messageId, type}) {
        try {
          await BillingEvent.create({messageId, type});
          return true;
        } catch (error) {
          if (error && error.code === 11000) {
            return false;
          }
          throw error;
        }
      },
    },
    wakeEvents: {
      // Sending the same event again changes nothing, so the phone can safely retry.
      async addMany(userId, events) {
        if (events.length === 0) {
          return;
        }
        await WakeEvent.bulkWrite(
          events.map(({id, ...event}) => ({
            updateOne: {filter: {userId, eventId: id}, update: {$setOnInsert: event}, upsert: true},
          })),
        );
      },
    },
    backups: {
      async save({userId, deviceId, alarms, rituals}) {
        await Backup.updateOne({userId, deviceId}, {$set: {alarms, rituals}}, {upsert: true});
      },
    },
    devices: {
      async upsert({userId, deviceId, model, androidVersion, appVersion}) {
        const doc = await Device.findOneAndUpdate(
          {userId, deviceId},
          {$set: {model, androidVersion, appVersion, lastSeenAt: new Date()}},
          {upsert: true, new: true},
        );
        return plain(doc);
      },
    },
    sessions: {
      async create({userId, deviceId, familyId, tokenHash, expiresAt}) {
        return plain(await Session.create({userId, deviceId, familyId, tokenHash, expiresAt}));
      },
      async findByTokenHash(tokenHash) {
        return plain(await Session.findOne({tokenHash}));
      },
      async revoke(id) {
        await Session.updateOne({_id: id, revokedAt: null}, {$set: {revokedAt: new Date()}});
      },
      async revokeFamily(familyId) {
        await Session.updateMany({familyId, revokedAt: null}, {$set: {revokedAt: new Date()}});
      },
    },
  };
}

module.exports = {createMongoStores};
