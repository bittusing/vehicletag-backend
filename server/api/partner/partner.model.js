'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const PartnerApplicationSchema = new Schema(
  {
    program: { type: String, enum: ['referral', 'wholesale'], default: 'referral', index: true },
    name: { type: String, required: true, trim: true },
    businessName: { type: String, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    businessType: { type: String, trim: true },
    expectedMonthlyVolume: { type: String, trim: true },
    message: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    ip: String,
  },
  { timestamps: true }
);

module.exports = mongoose.models.PartnerApplication || mongoose.model('PartnerApplication', PartnerApplicationSchema);
