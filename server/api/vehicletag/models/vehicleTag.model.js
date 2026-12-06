'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const ActivationSchema = new Schema(
  {
    activatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    activatedAt: { type: Date },
    activatedIp: { type: String },
    verifiedAt: { type: Date },
    lastMessageAt: { type: Date },
  },
  { _id: false }
);

const TagVehicleSchema = new Schema(
  {
    number: { type: String, trim: true, uppercase: true },
    type: { type: String, default: 'car' },
    brand: { type: String, trim: true },
    model: { type: String, trim: true },
    color: { type: String, trim: true },
  },
  { _id: false }
);

const VehicleTagSchema = new Schema(
  {
    tagId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    shortCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    qrUrl: {
      type: String,
      required: true,
    },
    stickerUrl: {
      type: String,
      default: null,
    },
    shortUrl: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['generated', 'assigned', 'activated', 'archived'],
      default: 'generated',
      index: true,
    },
    batchName: {
      type: String,
      default: null,
    },
    // assignedTo: {
    //   type: Schema.Types.ObjectId,
    //   ref: 'VehicleTagUser',
    //   default: null,
    // },
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: 'User',   // affiliate user id ko assign karne ke liye
      default: null,
    },
    ownerAssignedTo: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleTagUser',   // owner user id ko assign karne ke liye
      default: null,
    },
    activation: {
      type: ActivationSchema,
      default: undefined,
    },
    // The vehicle this sticker is on. Lives on the tag (not the owner) so one owner can hold many vehicles.
    vehicle: {
      type: TagVehicleSchema,
      default: undefined,
    },
    // Owner can pause a tag: the scan page then shows "temporarily unavailable" instead of contact options.
    paused: { type: Boolean, default: false },
    // Sticker variant: true = printed with the NFC badge/icon (the buyer also gets an NFC chip tag).
    nfc: { type: Boolean, default: false },
    lastScanAt: { type: Date },
    scanCount: { type: Number, default: 0 },
  },
  {
    timestamps: true,
  }
);

VehicleTagSchema.index({ status: 1, batchName: 1 });
VehicleTagSchema.index({ createdAt: -1 });
VehicleTagSchema.index({ ownerAssignedTo: 1 });

module.exports = mongoose.models.VehicleTag || mongoose.model('VehicleTag', VehicleTagSchema);

