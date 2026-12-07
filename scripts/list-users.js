// Prints the signed-up users. It only reads the database.  Run: npm run users
const mongoose = require('mongoose');
const {loadConfig} = require('../src/config/env');

const day = value => (value ? new Date(value).toISOString().slice(0, 10) : '-');

async function main() {
  const config = loadConfig();
  await mongoose.connect(config.mongodbUri, {serverSelectionTimeoutMS: 8000});
  const User = require('../src/models/User');
  const users = await User.find().sort({createdAt: -1}).lean();
  console.table(
    users.map(user => ({
      email: user.email,
      name: user.name,
      type: user.googleSub.startsWith('dev:') ? 'test' : 'google',
      joined: day(user.createdAt),
      lastSignIn: day(user.lastSeenAt),
      trialEnds: day(user.trialEndsAt),
    })),
  );
  console.log(`${users.length} user(s) in database "${config.dbName}"`);
  await mongoose.disconnect();
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
