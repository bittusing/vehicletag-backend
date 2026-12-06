'use strict';
/**
 * Vehicle-owner portal API (people who bought a tag). Separate from the admin/vendor auth:
 *   - one owner account per mobile number; every tag activated with that number shows up under it
 *   - sign-in = SMS code to the number, token is signed with its own secret and `typ:'owner'`
 *   - an owner can only ever read/change tags whose ownerAssignedTo is their own account
 * Endpoints (all under /api/v1/owner):
 *   POST /auth/request-otp {phone}            POST /auth/verify-otp {phone, otp}
 *   GET  /me                                  PATCH /me {fullName,email,city,emergencyContact,preferences}
 *   GET  /vehicles                            PATCH /vehicles/:shortCode {vehicle, paused}
 *   GET  /vehicles/:shortCode/history
 *   POST /vehicles/:shortCode/transfer/request {newPhone}   POST /vehicles/:shortCode/transfer/confirm {newPhone, otp, fullName}
 */
const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Joi = require('joi');
const { joiValidate } = require('../../helpers/apiValidation.helper.js');
const rateLimit = require('../../middleware/rateLimit');
const VehicleTag = require('../vehicletag/models/vehicleTag.model');
const VehicleTagUser = require('../vehicletag/models/vehicleTagUser.model');
const VehicleTagMessage = require('../vehicletag/models/vehicleTagMessage.model');
const notification = require('../notification/notification.service');
const { encryptPhone } = require('../../utility/util');

const router = express.Router();
const base = '/v1/owner';
const TTL_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;
const RESEND_MS = 30 * 1000;
const SESSION_DAYS = 30;

const secret = () => `${process.env.SESSION_SECRET || 'dev'}|owner`;
const hash = (otp) => crypto.createHash('sha256').update(String(otp) + secret()).digest('hex');
const newOtp = () => String(crypto.randomInt(100000, 1000000));
const fail = (res, msg, code = 400) => responseHandler.error(res, new Error(msg), msg, code);
const ok = (res, data, msg = 'OK') => responseHandler.success(res, data, msg, 200);
const limiter = (n, s) => (rateLimit.rateLimitByIp ? rateLimit.rateLimitByIp(n, s) : (req, res, next) => next());

const phoneField = Joi.string().pattern(/^[6-9]\d{9}$/).required().messages({ 'string.pattern.base': 'Enter a valid 10-digit mobile number' });
const vehicleNo = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const shapeTag = (t, fallback) => ({
  shortCode: t.shortCode,
  tagId: t.tagId,
  shortUrl: t.shortUrl,
  status: t.status,
  paused: !!t.paused,
  vehicle: (t.vehicle && t.vehicle.number ? t.vehicle : fallback) || {},
  scanCount: t.scanCount || 0,
  lastScanAt: t.lastScanAt || null,
  activatedAt: t.activation && t.activation.activatedAt,
});
const shapeOwner = (o) => ({
  fullName: o.fullName,
  phone: o.phone,
  email: o.email || '',
  city: o.city || '',
  emergencyContact: o.emergencyContact || {},
  preferences: o.preferences || {},
});

// ---- sign-in -------------------------------------------------------------------------------------------
router.post(base + '/auth/request-otp', limiter(5, 60), joiValidate({ body: Joi.object({ phone: phoneField }) }), async (req, res) => {
  try {
    const owner = await VehicleTagUser.findOne({ phone: req.body.phone, isActive: { $ne: false } }).select('+otpExpiry');
    if (owner) {
      const recent = owner.otpExpiry && owner.otpExpiry.getTime() - TTL_MS > Date.now() - RESEND_MS;
      if (!recent) {
        const otp = newOtp();
        owner.otpHash = hash(otp);
        owner.otpExpiry = new Date(Date.now() + TTL_MS);
        owner.otpAttempts = 0;
        await owner.save();
        await notification.sendCode({ phone: owner.phone, otp, purpose: 'sign-in' });
      }
    }
    // Same answer whether or not the number has a tag, so numbers cannot be probed.
    return ok(res, {}, 'If a VEHICLETAG is registered on this number, a code has been sent.');
  } catch (e) { return fail(res, e.message); }
});

router.post(base + '/auth/verify-otp', limiter(8, 60), joiValidate({ body: Joi.object({ phone: phoneField, otp: Joi.string().length(6).required() }) }), async (req, res) => {
  try {
    const owner = await VehicleTagUser.findOne({ phone: req.body.phone, isActive: { $ne: false } }).select('+otpHash +otpExpiry +otpAttempts');
    if (!owner || !owner.otpHash || !owner.otpExpiry || owner.otpExpiry < new Date()) return fail(res, 'Code is invalid or expired');
    if (owner.otpAttempts >= MAX_TRIES) return fail(res, 'Too many wrong attempts. Request a new code.', 429);
    if (hash(req.body.otp) !== owner.otpHash) { owner.otpAttempts += 1; await owner.save(); return fail(res, 'Code is invalid or expired'); }
    owner.otpHash = undefined; owner.otpExpiry = undefined; owner.otpAttempts = 0; owner.lastLoginAt = new Date();
    await owner.save();
    const token = jwt.sign({ sub: String(owner._id), typ: 'owner' }, secret(), { expiresIn: `${SESSION_DAYS}d` });
    return ok(res, { token, owner: shapeOwner(owner) }, 'Signed in');
  } catch (e) { return fail(res, e.message); }
});

// ---- everything below needs an owner token ---------------------------------------------------------------
const ownerAuth = async (req, res, next) => {
  try {
    const raw = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const payload = jwt.verify(raw, secret());
    if (payload.typ !== 'owner') throw new Error('bad token');
    const owner = await VehicleTagUser.findOne({ _id: payload.sub, isActive: { $ne: false } }).select('+otpHash +otpExpiry +otpAttempts');
    if (!owner) throw new Error('no owner');
    req.owner = owner;
    return next();
  } catch (e) { return fail(res, 'Please sign in again', 401); }
};
router.use(base, ownerAuth);

const ownTag = (req) => VehicleTag.findOne({ shortCode: String(req.params.shortCode || '').toLowerCase(), ownerAssignedTo: req.owner._id, status: 'activated' });

router.get(base + '/me', async (req, res) => {
  const tags = await VehicleTag.find({ ownerAssignedTo: req.owner._id, status: 'activated' }).sort({ 'activation.activatedAt': -1 }).lean();
  return ok(res, { owner: shapeOwner(req.owner), vehicles: tags.map((t) => shapeTag(t, req.owner.vehicle && req.owner.vehicle.toObject ? req.owner.vehicle.toObject() : req.owner.vehicle)) });
});

router.patch(base + '/me', joiValidate({ body: Joi.object({
  fullName: Joi.string().trim().min(2).max(80),
  email: Joi.string().email().allow('').lowercase(),
  city: Joi.string().trim().max(60).allow(''),
  emergencyContact: Joi.object({ name: Joi.string().trim().max(80).allow(''), phone: Joi.string().pattern(/^[6-9]\d{9}$/).allow('') }),
  preferences: Joi.object({ sms: Joi.boolean(), whatsapp: Joi.boolean(), call: Joi.boolean() }),
}).min(1) }), async (req, res) => {
  try {
    const o = req.owner;
    ['fullName', 'email', 'city'].forEach((k) => { if (req.body[k] !== undefined) o[k] = req.body[k] || undefined; });
    if (req.body.emergencyContact) o.emergencyContact = req.body.emergencyContact;
    if (req.body.preferences) o.preferences = { ...(o.preferences && o.preferences.toObject ? o.preferences.toObject() : o.preferences), ...req.body.preferences };
    await o.save();
    return ok(res, { owner: shapeOwner(o) }, 'Saved');
  } catch (e) { return fail(res, e.message); }
});

router.get(base + '/vehicles', async (req, res) => {
  const tags = await VehicleTag.find({ ownerAssignedTo: req.owner._id, status: 'activated' }).sort({ 'activation.activatedAt': -1 }).lean();
  return ok(res, { vehicles: tags.map((t) => shapeTag(t, req.owner.vehicle && req.owner.vehicle.toObject ? req.owner.vehicle.toObject() : req.owner.vehicle)) });
});

router.patch(base + '/vehicles/:shortCode', joiValidate({ body: Joi.object({
  vehicle: Joi.object({
    number: Joi.string().trim().min(4).max(14),
    type: Joi.string().valid('car', 'bike', 'scooter', 'auto', 'truck', 'bus', 'other'),
    brand: Joi.string().trim().max(40).allow(''),
    model: Joi.string().trim().max(40).allow(''),
    color: Joi.string().trim().max(30).allow(''),
  }),
  paused: Joi.boolean(),
}).min(1) }), async (req, res) => {
  try {
    const tag = await ownTag(req);
    if (!tag) return fail(res, 'Vehicle not found', 404);
    if (req.body.vehicle) {
      const cur = tag.vehicle ? tag.vehicle.toObject() : {};
      const next = { ...cur, ...req.body.vehicle };
      if (req.body.vehicle.number) next.number = vehicleNo(req.body.vehicle.number);
      tag.vehicle = next;
    }
    if (req.body.paused !== undefined) tag.paused = req.body.paused;
    await tag.save();
    return ok(res, { vehicle: shapeTag(tag) }, 'Saved');
  } catch (e) { return fail(res, e.message); }
});

router.get(base + '/vehicles/:shortCode/history', async (req, res) => {
  const tag = await ownTag(req);
  if (!tag) return fail(res, 'Vehicle not found', 404);
  const msgs = await VehicleTagMessage.find({ tag: tag._id }).sort({ createdAt: -1 }).limit(50).lean();
  return ok(res, {
    scanCount: tag.scanCount || 0,
    lastScanAt: tag.lastScanAt || null,
    messages: msgs.map((m) => ({
      at: m.createdAt, channel: m.channel, message: m.message || '',
      reason: m.meta && (m.meta.get ? m.meta.get('reasonLabel') : m.meta.reasonLabel) || '',
    })),
  });
});

// ---- transfer a vehicle to someone else's number --------------------------------------------------------
const transferState = new Map(); // `${ownerId}:${shortCode}` -> { phone, hash, exp, tries }  (single-process, short lived)
router.post(base + '/vehicles/:shortCode/transfer/request', limiter(5, 60), joiValidate({ body: Joi.object({ newPhone: phoneField }) }), async (req, res) => {
  try {
    const tag = await ownTag(req);
    if (!tag) return fail(res, 'Vehicle not found', 404);
    if (req.body.newPhone === req.owner.phone) return fail(res, 'That is already your number');
    const otp = newOtp();
    transferState.set(`${req.owner._id}:${tag.shortCode}`, { phone: req.body.newPhone, hash: hash(otp), exp: Date.now() + TTL_MS, tries: 0 });
    await notification.sendCode({ phone: req.body.newPhone, otp, purpose: 'vehicle transfer' });
    return ok(res, {}, 'A code has been sent to the new number.');
  } catch (e) { return fail(res, e.message); }
});

router.post(base + '/vehicles/:shortCode/transfer/confirm', limiter(8, 60), joiValidate({ body: Joi.object({
  newPhone: phoneField, otp: Joi.string().length(6).required(), fullName: Joi.string().trim().min(2).max(80),
}) }), async (req, res) => {
  try {
    const tag = await ownTag(req);
    if (!tag) return fail(res, 'Vehicle not found', 404);
    const key = `${req.owner._id}:${tag.shortCode}`;
    const st = transferState.get(key);
    if (!st || st.exp < Date.now() || st.phone !== req.body.newPhone) return fail(res, 'Code is invalid or expired');
    if (st.tries >= MAX_TRIES) return fail(res, 'Too many wrong attempts. Request a new code.', 429);
    if (hash(req.body.otp) !== st.hash) { st.tries += 1; return fail(res, 'Code is invalid or expired'); }
    transferState.delete(key);

    let target = await VehicleTagUser.findOne({ phone: req.body.newPhone });
    if (!target) {
      target = await VehicleTagUser.create({
        fullName: req.body.fullName || 'Vehicle owner', phone: req.body.newPhone, encryptedPhone: encryptPhone(req.body.newPhone),
      });
    }
    await VehicleTagUser.updateOne({ _id: req.owner._id }, { $pull: { tags: tag._id } });
    await VehicleTagUser.updateOne({ _id: target._id }, { $addToSet: { tags: tag._id } });
    tag.ownerAssignedTo = target._id;
    tag.paused = false;
    await tag.save();
    return ok(res, {}, 'Vehicle transferred');
  } catch (e) { return fail(res, e.message); }
});

module.exports = router;
