const mongoose = require('mongoose');

// The latest copy of one phone's alarms and manifestations.
const backupSchema = new mongoose.Schema(
  {
    userId: {type: String, required: true},
    deviceId: {type: String, required: true},
    alarms: {type: [mongoose.Schema.Types.Mixed], default: []},
    rituals: {type: [mongoose.Schema.Types.Mixed], default: []},
  },
  {timestamps: true},
);
backupSchema.index({userId: 1, deviceId: 1}, {unique: true});

module.exports = mongoose.model('Backup', backupSchema);
