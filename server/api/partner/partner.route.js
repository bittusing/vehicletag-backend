'use strict';

const express = require('express');
const controller = require('./partner.controller');
const authService = require('../auth/auth.service');
const rateLimit = require('../../middleware/rateLimit');
const { joiValidate } = require('../../helpers/apiValidation.helper');
const { validateApply, validateApprove, validateReject } = require('./partner.validation');

const router = express.Router();
const base = '/v1';
const adminRoles = ['Super Admin', 'Admin', 'Support Admin'];

// Public: partner / wholesale application
router.post(base + '/partner/apply', rateLimit.rateLimitByIp(5, 60), joiValidate(validateApply), controller.apply);

// Partner (Affiliate) self
router.get(base + '/partner/me', authService.isAuthenticated({ role: ['Affiliate'] }), controller.me);

// Admin
router.get(base + '/admin/partner-applications', authService.isAuthenticated({ permission: 'partners:read' }), controller.adminList);
router.post(base + '/admin/partner-applications/:id/approve', joiValidate(validateApprove), authService.isAuthenticated({ permission: 'partners:edit' }), controller.approve);
router.post(base + '/admin/partner-applications/:id/reject', joiValidate(validateReject), authService.isAuthenticated({ permission: 'partners:edit' }), controller.reject);

module.exports = router;
