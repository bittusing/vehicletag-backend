'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const VehicleTagMessageSchema = new Schema(
  {
    tag: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleTag',
      required: true,
      index: true,
    },
    channel: {
      type: String,
      enum: ['message', 'call-request'],
      default: 'message',
      index: true,
    },
    message: {
      type: String,
      required: function () {
        return this.channel === 'message';
      },
      minlength: 10,
      maxlength: 500,
    },
    senderIpHash: {
      type: String,
      required: true,
    },
    userAgent: {
      type: String,
    },
    meta: {
      type: Map,
      of: String,
      default: () => ({}),
    },
    delivered: {
      type: Boolean,
      default: false,
    },
    deliveredAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

VehicleTagMessageSchema.index({ createdAt: -1 });

module.exports =
  mongoose.models.VehicleTagMessage ||
  mongoose.model('VehicleTagMessage', VehicleTagMessageSchema);

