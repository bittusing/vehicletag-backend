'use strict';

const Joi = require('joi');

const phone = Joi.string().pattern(/^[6-9]\d{9}$/).messages({ 'string.pattern.base': 'Enter a valid 10-digit Indian mobile number' });

exports.validateApply = {
  body: Joi.object({
    program: Joi.string().valid('referral', 'wholesale').default('referral'),
    name: Joi.string().trim().min(2).max(80).required(),
    businessName: Joi.string().trim().max(120).allow('', null),
    phone: phone.required(),
    email: Joi.string().email().required(),
    city: Joi.string().trim().max(80).allow('', null),
    state: Joi.string().trim().max(80).allow('', null),
    businessType: Joi.string().trim().max(80).allow('', null),
    expectedMonthlyVolume: Joi.string().trim().max(40).allow('', null),
    message: Joi.string().trim().max(1000).allow('', null),
  }),
};

exports.validateApprove = {
  body: Joi.object({
    commissionPercentage: Joi.number().min(0).max(60).default(20),
    password: Joi.string().min(8).max(64).optional(),
  }),
};

exports.validateReject = {
  body: Joi.object({ reason: Joi.string().allow('', null) }),
};
