'use strict';

const Joi = require('joi');

const phone = Joi.string().pattern(/^[+]?[\d\s-]{10,15}$/);
const vehicleNo = Joi.string().trim().pattern(/^[A-Za-z0-9\s-]{4,15}$/);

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
      pincode: Joi.string().pattern(/^\d{6}$/),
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
