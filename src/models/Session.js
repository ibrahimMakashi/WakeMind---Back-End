const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
  {
    userId: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true},
    deviceId: {type: String, required: true},
    familyId: {type: String, required: true, index: true},
    tokenHash: {type: String, required: true, unique: true},
    expiresAt: {type: Date, required: true},
    revokedAt: {type: Date, default: null},
  },
  {timestamps: true},
);

// MongoDB removes a session document once it has expired.
sessionSchema.index({expiresAt: 1}, {expireAfterSeconds: 0});

module.exports = mongoose.model('Session', sessionSchema);
