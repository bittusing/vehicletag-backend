'use strict';
/**
 * Forgot-password for panel users (email OTP, 3 steps):
 *   POST /v1/forget-password/request-otp   { email }
 *   POST /v1/forget-password/verify-otp    { email, otp }
 *   POST /v1/forget-password/reset-password{ email, newPassword, confirmPassword }
 * Responses never reveal whether an email is registered. The OTP is stored hashed, expires in 10 min and
 * is locked after 5 wrong tries.
 */
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const Joi = require('joi');
const { joiValidate } = require('../../helpers/apiValidation.helper.js');
const rateLimit = require('../../middleware/rateLimit');
const UserModel = require('./user.model');
const { sendEmail } = require('../notification/email.service');
const config = require('../../config/environment');

const router = express.Router();
const base = '/v1/forget-password';
const TTL_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;

const hash = (otp) => crypto.createHash('sha256').update(String(otp) + (process.env.SESSION_SECRET || '')).digest('hex');
const emailField = Joi.string().email().lowercase().trim().required();
const findUser = (email) => UserModel.findOne({ email: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), isActive: { $ne: false } });
const fail = (res, msg, code = 400) => responseHandler.error(res, new Error(msg), msg, code);
const limiter = rateLimit.rateLimitByIp ? rateLimit.rateLimitByIp(8, 60) : (req, res, next) => next();

router.post(base + '/request-otp', limiter, joiValidate({ body: Joi.object({ email: emailField }) }), async (req, res) => {
  try {
    const user = await findUser(req.body.email);
    if (user) {
      const otp = String(crypto.randomInt(100000, 1000000));
      user.otp = hash(otp); user.otpExpiry = new Date(Date.now() + TTL_MS); user.otpAttempts = 0; user.otpVerified = false;
      await user.save();
      await sendEmail({
        to: user.email, subject: `${config.brandName || 'VEHICLETAG'} password reset code`,
        text: `Your password reset code is ${otp}. It is valid for 10 minutes. If you did not ask for it, ignore this email.`,
      });
    }
    return responseHandler.success(res, {}, 'If this email is registered, a code has been sent.', 200);
  } catch (e) { return fail(res, e.message); }
});

router.post(base + '/verify-otp', limiter, joiValidate({ body: Joi.object({ email: emailField, otp: Joi.string().length(6).required() }) }), async (req, res) => {
  try {
    const user = await findUser(req.body.email);
    if (!user || !user.otp || !user.otpExpiry || user.otpExpiry < new Date()) return fail(res, 'Code is invalid or expired');
    if (user.otpAttempts >= MAX_TRIES) return fail(res, 'Too many wrong attempts. Request a new code.', 429);
    if (hash(req.body.otp) !== user.otp) { user.otpAttempts += 1; await user.save(); return fail(res, 'Code is invalid or expired'); }
    user.otpVerified = true; user.otpExpiry = new Date(Date.now() + TTL_MS); await user.save();
    return responseHandler.success(res, {}, 'Code verified', 200);
  } catch (e) { return fail(res, e.message); }
});

router.post(base + '/reset-password', limiter, joiValidate({ body: Joi.object({
  email: emailField, newPassword: Joi.string().min(8).max(100).required(), confirmPassword: Joi.any().valid(Joi.ref('newPassword')).required().messages({ 'any.only': 'Passwords do not match' }),
}) }), async (req, res) => {
  try {
    const user = await findUser(req.body.email);
    if (!user || !user.otpVerified || !user.otpExpiry || user.otpExpiry < new Date()) return fail(res, 'Verify the code first');
    user.hashedPassword = await bcrypt.hash(req.body.newPassword, 10);
    user.otp = undefined; user.otpExpiry = undefined; user.otpAttempts = 0; user.otpVerified = false;
    await user.save();
    return responseHandler.success(res, {}, 'Password reset successful', 200);
  } catch (e) { return fail(res, e.message); }
});

module.exports = router;
