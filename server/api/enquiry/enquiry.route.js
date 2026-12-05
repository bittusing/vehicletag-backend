'use strict';

const express = require('express');
const Joi = require('joi');
const Enquiry = require('./enquiry.model');
const authService = require('../auth/auth.service');
const rateLimit = require('../../middleware/rateLimit');
const { joiValidate } = require('../../helpers/apiValidation.helper');

const router = express.Router();
const base = '/v1';
const adminRoles = ['Super Admin', 'Admin', 'Support Admin'];

const createSchema = {
  body: Joi.object({
    source: Joi.string().valid('contact', 'franchise').default('contact'),
    name: Joi.string().trim().min(2).max(80).required(),
    email: Joi.string().email().allow('', null),
    phone: Joi.string().pattern(/^[6-9]\d{9}$/).messages({ 'string.pattern.base': 'Enter a valid 10-digit Indian mobile number' }).allow('', null),
    city: Joi.string().trim().max(80).allow('', null),
    subject: Joi.string().trim().max(150).allow('', null),
    message: Joi.string().trim().min(5).max(2000).required(),
  }).or('email', 'phone'),
};

router.post(base + '/enquiries', rateLimit.rateLimitByIp(5, 60), joiValidate(createSchema), async (req, res) => {
  try {
    await Enquiry.create({ ...req.body, ip: req.ip });
    return responseHandler.success(res, { received: true }, 'Thanks! We will get back to you soon.', 201);
  } catch (e) {
    return responseHandler.error(res, e, e.message || 'Failed', 400);
  }
});

router.get(base + '/admin/enquiries', authService.isAuthenticated({ permission: 'enquiries:read' }), async (req, res) => {
  try {
    const { page = 1, limit = 25, status, source } = req.query;
    const q = {};
    if (status) q.status = status;
    if (source) q.source = source;
    const skip = (Number(page) - 1) * Number(limit);
    const [items, total] = await Promise.all([
      Enquiry.find(q).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
      Enquiry.countDocuments(q),
    ]);
    return responseHandler.success(res, { items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) }, 'OK', 200);
  } catch (e) {
    return responseHandler.error(res, e, e.message || 'Failed', 400);
  }
});

router.patch(
  base + '/admin/enquiries/:id',
  joiValidate({ body: Joi.object({ status: Joi.string().valid('new', 'in-progress', 'closed').required() }) }),
  authService.isAuthenticated({ permission: 'enquiries:edit' }),
  async (req, res) => {
    try {
      const doc = await Enquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
      if (!doc) return responseHandler.error(res, null, 'Enquiry not found', 404);
      return responseHandler.success(res, doc, 'Updated', 200);
    } catch (e) {
      return responseHandler.error(res, e, e.message || 'Failed', 400);
    }
  }
);

module.exports = router;
