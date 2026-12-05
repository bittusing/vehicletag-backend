'use strict';

const Joi = require('joi');

const phone = Joi.string().pattern(/^[6-9]\d{9}$/).messages({ 'string.pattern.base': 'Enter a valid 10-digit Indian mobile number' });
// Indian registration: MH12AB1234 / DL1C1234 / BH-series 22BH1234AA (spaces and hyphens allowed)
const vehicleNo = Joi.string().trim().custom((v, h) => {
  const n = v.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(n) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(n) ? v : h.error('any.invalid');
}).messages({ 'any.invalid': 'Enter a valid vehicle number, e.g. MH12 AB 1234' });

exports.validateCreateOrder = {
  body: Joi.object({
    productType: Joi.string().valid('physical', 'digital').required(),
    customer: Joi.object({
      name: Joi.string().trim().min(2).max(80).required(),
      phone: phone.required(),
      email: Joi.string().email().allow('', null),
    }).required(),
    vehicle: Joi.object({
      number: vehicleNo.required(),
      type: Joi.string().valid('car', 'bike', 'scooter', 'auto', 'truck', 'other').default('car'),
    }).required(),
    shipping: Joi.object({
      address: Joi.string().trim().min(5).max(250),
      city: Joi.string().trim().max(80),
      state: Joi.string().trim().max(80),
      pincode: Joi.string().pattern(/^[1-9]\d{5}$/).messages({ 'string.pattern.base': 'Enter a valid 6-digit pincode' }),
    }).default({}),
    referralCode: Joi.string().trim().max(20).allow('', null),
  }),
};

exports.validateVerify = {
  body: Joi.object({
    orderNumber: Joi.string().required(),
    razorpay_order_id: Joi.string().required(),
    razorpay_payment_id: Joi.string().required(),
    razorpay_signature: Joi.string().required(),
  }),
};

exports.validateFulfilment = {
  body: Joi.object({
    fulfilmentStatus: Joi.string().valid('processing', 'shipped', 'delivered', 'ready', 'cancelled').required(),
    courier: Joi.string().allow('', null),
    trackingNumber: Joi.string().allow('', null),
    notes: Joi.string().allow('', null),
  }),
};
