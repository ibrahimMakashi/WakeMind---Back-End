const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema(
  {
    userId: {type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true},
    productId: {type: String, required: true},
    basePlanId: {type: String, required: true},
    plan: {type: String, enum: ['monthly', 'quarterly', 'yearly'], required: true},
    // One purchase can belong to one account only.
    purchaseToken: {type: String, required: true, unique: true},
    linkedPurchaseToken: {type: String, default: ''},
    state: {
      type: String,
      enum: ['active', 'canceled', 'grace', 'on_hold', 'paused', 'pending', 'expired', 'replaced'],
      required: true,
    },
    startedAt: {type: Date, default: null},
    expiresAt: {type: Date, default: null},
    autoRenewing: {type: Boolean, default: false},
    acknowledged: {type: Boolean, default: false},
    lastVerifiedAt: {type: Date, default: Date.now},
  },
  {timestamps: true},
);

module.exports = mongoose.model('Subscription', subscriptionSchema);
