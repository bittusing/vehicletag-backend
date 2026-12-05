'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const EnquirySchema = new Schema(
  {
    source: { type: String, enum: ['contact', 'franchise'], default: 'contact', index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    city: { type: String, trim: true },
    subject: { type: String, trim: true },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ['new', 'in-progress', 'closed'], default: 'new', index: true },
    ip: String,
  },
  { timestamps: true }
);

module.exports = mongoose.models.Enquiry || mongoose.model('Enquiry', EnquirySchema);
