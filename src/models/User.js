const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    googleSub: {type: String, required: true, unique: true},
    email: {type: String, required: true, lowercase: true, trim: true},
    name: {type: String, default: ''},
    picture: {type: String, default: ''},
    role: {type: String, enum: ['user', 'admin'], default: 'user'},
    lastSeenAt: {type: Date, default: Date.now},
    // The free trial starts at first sign-in and is never reset.
    trialStartedAt: {type: Date, default: null},
    trialEndsAt: {type: Date, default: null},
  },
  {timestamps: true},
);

module.exports = mongoose.model('User', userSchema);
