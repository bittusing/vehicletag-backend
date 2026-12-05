'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const OrderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    productType: { type: String, enum: ['physical', 'digital'], required: true },

    customer: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true, index: true },
      email: { type: String, trim: true, lowercase: true },
    },
    vehicle: {
      number: { type: String, required: true, uppercase: true, trim: true },
      type: { type: String, enum: ['car', 'bike', 'scooter', 'auto', 'truck', 'other'], default: 'car' },
    },
    shipping: {
      address: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      pincode: { type: String, trim: true },
    },

    amount: { type: Number, required: true, min: 0 },
    shippingCharge: { type: Number, default: 0 },
    currency: { type: String, default: 'INR' },

    // Referral / affiliate attribution
    referralCode: { type: String, uppercase: true, default: null, index: true },
    affiliate: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    commissionAmount: { type: Number, default: 0 },

    payment: {
      provider: { type: String, default: null },
      gatewayOrderId: { type: String, default: null, index: true },
      paymentId: { type: String, default: null },
      status: { type: String, enum: ['created', 'paid', 'failed'], default: 'created', index: true },
      paidAt: { type: Date, default: null },
    },

    fulfilmentStatus: {
      type: String,
      enum: ['awaiting-payment', 'pending-tag', 'processing', 'shipped', 'delivered', 'ready', 'cancelled'],
      default: 'awaiting-payment',
      index: true,
    },
    courier: { type: String, default: null },
    trackingNumber: { type: String, default: null },

    tag: { type: Schema.Types.ObjectId, ref: 'VehicleTag', default: null },
    owner: { type: Schema.Types.ObjectId, ref: 'VehicleTagUser', default: null },
    sale: { type: Schema.Types.ObjectId, ref: 'VehicleTagSale', default: null },

    ip: { type: String },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

OrderSchema.index({ createdAt: -1 });

module.exports = mongoose.models.Order || mongoose.model('Order', OrderSchema);
