const mongoose = require('mongoose');

const wakeEventSchema = new mongoose.Schema(
  {
    userId: {type: String, required: true},
    eventId: {type: String, required: true},
    type: {type: String, enum: ['completed', 'snoozed'], required: true},
    kind: {type: String, enum: ['alarm', 'manifestation'], required: true},
    alarmId: {type: String, default: ''},
    label: {type: String, default: ''},
    at: {type: Date, required: true},
  },
  {timestamps: true},
);
wakeEventSchema.index({userId: 1, eventId: 1}, {unique: true});

module.exports = mongoose.model('WakeEvent', wakeEventSchema);
