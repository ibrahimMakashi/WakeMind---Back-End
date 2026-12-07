const mongoose = require('mongoose');

const deviceSchema = new mongoose.Schema(
  {
    userId: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true},
    deviceId: {type: String, required: true},
    model: {type: String, default: ''},
    androidVersion: {type: String, default: ''},
    appVersion: {type: String, default: ''},
    lastSeenAt: {type: Date, default: Date.now},
  },
  {timestamps: true},
);

deviceSchema.index({userId: 1, deviceId: 1}, {unique: true});

module.exports = mongoose.model('Device', deviceSchema);
