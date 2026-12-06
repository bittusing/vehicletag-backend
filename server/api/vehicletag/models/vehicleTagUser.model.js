'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const ContactPreferenceSchema = new Schema(
  {
    sms: { type: Boolean, default: true },
    whatsapp: { type: Boolean, default: true },
    call: { type: Boolean, default: true },
  },
  { _id: false }
);

const VehicleSchema = new Schema(
  {
    number: { type: String },
    type: { type: String, default: 'car' },
    brand: { type: String },
    model: { type: String },
    color: { type: String },
  },
  { _id: false }
);

const VehicleTagUserSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      unique: true, // one owner account per mobile number; all of its vehicles hang off it
    },
    encryptedPhone: {
      type: String,
      default: null,
      index: false,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      index: true,
    },
    // Legacy: the vehicle now lives on each VehicleTag. Kept only so old records stay readable.
    vehicle: {
      type: VehicleSchema,
      default: undefined,
    },
    emergencyContact: {
      name: { type: String, trim: true },
      phone: { type: String, trim: true },
    },
    otpHash: { type: String, select: false },
    otpExpiry: { type: Date, select: false },
    otpAttempts: { type: Number, default: 0, select: false },
    lastLoginAt: { type: Date },
    city: {
      type: String,
      default: null,
    },
    preferences: {
      type: ContactPreferenceSchema,
      default: () => ({}),
    },
    tags: [
      {
        type: Schema.Types.ObjectId,
        ref: 'VehicleTag',
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);


module.exports =
  mongoose.models.VehicleTagUser || mongoose.model('VehicleTagUser', VehicleTagUserSchema);

