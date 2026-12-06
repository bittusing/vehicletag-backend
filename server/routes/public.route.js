'use strict';

const express = require('express');
const publicController = require('../controllers/public.controller');

const Joi = require('joi');
const { joiValidate } = require('../helpers/apiValidation.helper.js');
const rateLimit = require('../middleware/rateLimit');
const vehicletagService = require('../api/vehicletag/vehicletag.service');
const { validateRequestOtp, validateConfirmActivation } = require('../api/vehicletag/vehicletag.validation');

const router = express.Router();

// ---- Customer self-setup from the scan page (phone OTP is mandatory, enforced in the service) ----
const SELF = { role: 'Self', _id: null, fullName: 'Customer (self-setup)', phone: '' };
const withCode = (req, res, next) => { req.body = { ...(req.body || {}), shortCode: String(req.params.shortCode || '').toLowerCase() }; next(); };
const limit = (n) => (rateLimit.rateLimitByIp ? rateLimit.rateLimitByIp(n, 60) : (req, res, next) => next());
router.post('/r/:shortCode/setup/request-otp', limit(5), withCode, joiValidate(validateRequestOtp), (req, res) =>
  vehicletagService.requestOtp({ ...req.body, ip: req.ip }, SELF)
    .then(() => responseHandler.success(res, {}, 'A code has been sent to your mobile number.', 200))
    .catch((e) => responseHandler.error(res, e, e.message || 'Failed', 400)));
router.post('/r/:shortCode/setup/confirm', limit(5), withCode, joiValidate(validateConfirmActivation), (req, res) =>
  vehicletagService.confirmActivation({ ...req.body, ip: req.ip }, SELF)
    .then(() => responseHandler.success(res, {}, 'Your VEHICLETAG is now active.', 200))
    .catch((e) => responseHandler.error(res, e, e.message || 'Failed', 400)));

router.get('/', (req, res) => {
  res.status(200).json({
    message: 'VehicleTag backend is running. Scan a VehicleTag QR or NFC tag to contact a vehicle owner.',
  });
});
router.get('/r/:shortCode', publicController.renderTagPage);
router.post('/r/:shortCode/message', publicController.handleTagMessage);
router.post('/r/:shortCode/call-request', publicController.handleCallRequest);

router.get('/owner', publicController.renderOwnerPortal);
router.get('/thanks', publicController.renderThankYou);
router.get('/privacy', publicController.renderPrivacy);
router.get('/terms', publicController.renderTerms);

module.exports = router;

