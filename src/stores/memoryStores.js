const crypto = require('node:crypto');

// In-memory stand-in with the same interface as mongoStores. Used by the tests.
function createMemoryStores() {
  const users = new Map();
  const devices = new Map();
  const sessions = new Map();
  const subscriptions = new Map();
  const billingEvents = new Set();

  const wakeEvents = new Map();
  const backups = new Map();

  return {
    wakeEvents: {
      async addMany(userId, events) {
        for (const event of events) {
          const key = `${userId}:${event.id}`;
          if (!wakeEvents.has(key)) {
            wakeEvents.set(key, {userId, ...event});
          }
        }
      },
      all: () => [...wakeEvents.values()],
    },
    backups: {
      async save({userId, deviceId, alarms, rituals}) {
        backups.set(`${userId}:${deviceId}`, {userId, deviceId, alarms, rituals});
      },
      all: () => [...backups.values()],
    },
    users: {
      async upsertFromGoogle({googleSub, email, name, picture, role}) {
        const existing = [...users.values()].find(user => user.googleSub === googleSub);
        const user = existing
          ? {...existing, email, name, picture, role, lastSeenAt: new Date()}
          : {
              id: crypto.randomBytes(12).toString('hex'),
              googleSub,
              email,
              name,
              picture,
              role,
              createdAt: new Date(),
              lastSeenAt: new Date(),
            };
        users.set(user.id, user);
        return {...user};
      },
      async findById(id) {
        const user = users.get(id);
        return user ? {...user} : null;
      },
      async startTrialIfMissing(id, startedAt, endsAt) {
        const user = users.get(id);
        if (user && !user.trialEndsAt) {
          users.set(id, {...user, trialStartedAt: startedAt, trialEndsAt: endsAt});
        }
        return users.has(id) ? {...users.get(id)} : null;
      },
      async setTrialEnd(id, endsAt) {
        const user = users.get(id);
        if (!user) {
          return null;
        }
        users.set(id, {...user, trialEndsAt: endsAt});
        return {...users.get(id)};
      },
      remove(id) {
        users.delete(id);
      },
    },
    subscriptions: {
      async findByToken(purchaseToken) {
        const item = subscriptions.get(purchaseToken);
        return item ? {...item} : null;
      },
      async listByUser(userId) {
        return [...subscriptions.values()]
          .filter(item => item.userId === userId)
          .sort((a, b) => new Date(b.expiresAt || 0) - new Date(a.expiresAt || 0))
          .map(item => ({...item}));
      },
      async upsertByToken(record) {
        const existing = subscriptions.get(record.purchaseToken);
        const item = {id: existing ? existing.id : crypto.randomBytes(12).toString('hex'), ...existing, ...record};
        subscriptions.set(record.purchaseToken, item);
        return {...item};
      },
      async setState(purchaseToken, state) {
        const item = subscriptions.get(purchaseToken);
        if (item) {
          subscriptions.set(purchaseToken, {...item, state});
        }
      },
    },
    billingEvents: {
      async recordOnce({messageId}) {
        if (billingEvents.has(messageId)) {
          return false;
        }
        billingEvents.add(messageId);
        return true;
      },
    },
    devices: {
      async upsert({userId, deviceId, model, androidVersion, appVersion}) {
        const key = `${userId}:${deviceId}`;
        const device = {userId, deviceId, model, androidVersion, appVersion, lastSeenAt: new Date()};
        devices.set(key, device);
        return {...device};
      },
      list() {
        return [...devices.values()];
      },
    },
    sessions: {
      async create({userId, deviceId, familyId, tokenHash, expiresAt}) {
        const session = {id: crypto.randomBytes(12).toString('hex'), userId, deviceId, familyId, tokenHash, expiresAt, revokedAt: null};
        sessions.set(session.id, session);
        return {...session};
      },
      async findByTokenHash(tokenHash) {
        const session = [...sessions.values()].find(item => item.tokenHash === tokenHash);
        return session ? {...session} : null;
      },
      async revoke(id) {
        const session = sessions.get(id);
        if (session && !session.revokedAt) {
          session.revokedAt = new Date();
        }
      },
      async revokeFamily(familyId) {
        for (const session of sessions.values()) {
          if (session.familyId === familyId && !session.revokedAt) {
            session.revokedAt = new Date();
          }
        }
      },
      list() {
        return [...sessions.values()];
      },
    },
  };
}

module.exports = {createMemoryStores};
