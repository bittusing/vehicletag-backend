'use strict';

const express = require('express');
const controller = require('./order.controller');
const authService = require('../auth/auth.service');
const rateLimit = require('../../middleware/rateLimit');
const { joiValidate } = require('../../helpers/apiValidation.helper');
const { validateCreateOrder, validateVerify, validateFulfilment } = require('./order.validation');

const router = express.Router();
const base = '/v1';
const adminRoles = ['Super Admin', 'Admin', 'Support Admin'];

// ---- Public storefront ----
router.get(base + '/shop/products', controller.products);
router.get(base + '/shop/referral/:code', rateLimit.rateLimitByIp(20, 60), controller.referral);
router.post(base + '/shop/orders', rateLimit.rateLimitByIp(10, 60), joiValidate(validateCreateOrder), controller.create);
router.post(base + '/shop/orders/verify', rateLimit.rateLimitByIp(20, 60), joiValidate(validateVerify), controller.verify);
router.get(base + '/shop/orders/track', rateLimit.rateLimitByIp(15, 60), controller.track);

// ---- Payment gateway webhook (signature verified in service) ----
router.post(base + '/shop/webhook/razorpay', controller.webhook);

// ---- Admin ----
router.get(base + '/admin/orders', authService.isAuthenticated({ permission: 'orders:read' }), controller.adminList);
router.patch(base + '/admin/orders/:id', joiValidate(validateFulfilment), authService.isAuthenticated({ permission: 'orders:edit' }), controller.adminUpdate);

// ---- Partner ----
router.get(base + '/partner/orders', authService.isAuthenticated({ role: ['Affiliate'] }), controller.partnerOrders);

module.exports = router;
