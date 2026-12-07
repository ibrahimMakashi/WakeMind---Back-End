const mongoose = require('mongoose');

// One row per Pub/Sub message already handled. Pub/Sub can deliver the same message twice.
const billingEventSchema = new mongoose.Schema(
  {
    messageId: {type: String, required: true, unique: true},
    type: {type: String, default: ''},
    receivedAt: {type: Date, default: Date.now},
  },
  {timestamps: false},
);

// Old rows are not needed after 90 days.
billingEventSchema.index({receivedAt: 1}, {expireAfterSeconds: 90 * 24 * 60 * 60});

module.exports = mongoose.model('BillingEvent', billingEventSchema);
