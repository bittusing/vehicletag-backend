'use strict';

/**
 * Owner notifications. Never throws: a failed SMS must not break the visitor's request.
 *  - SMS_PROVIDER=twilio  -> sends an SMS (needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and
 *                            TWILIO_MESSAGING_SERVICE_SID or TWILIO_PHONE_NUMBER)
 *  - anything else        -> only logs (development)
 */
const config = require('../../config/environment');
const { decryptPhone } = require('../../utility/util');

const log = (level, msg) => {
  const l = global.logger;
  if (l && typeof l[level] === 'function') l[level](msg);
  else console.log(`[notify:${level}] ${msg}`);
};

const ownerPhone = (owner) => {
  try {
    if (owner && owner.encryptedPhone) return decryptPhone(owner.encryptedPhone);
  } catch (e) {
    log('warn', `Could not decrypt owner phone: ${e.message}`);
  }
  return owner ? owner.phone : null;
};

const toE164 = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits ? `+${digits}` : null;
};

let twilioClient = null;
const getTwilio = () => {
  const { accountSid, authToken } = config.notification.twilio;
  if (!accountSid || !authToken) return null;
  if (!twilioClient) twilioClient = require('twilio')(accountSid, authToken);
  return twilioClient;
};

const sendDigicoders = async (to, body, templateId) => {
  const c = config.notification.digicoders;
  const params = new URLSearchParams({
    authkey: c.authKey, mobiles: to.replace(/\D/g, ''), message: body, sender: c.sender,
    route: c.route, country: '91', DLT_TE_ID: templateId,
  });
  const res = await fetch(`${c.url}?${params.toString()}`, { method: 'GET', signal: AbortSignal.timeout(10000) });
  const text = (await res.text()).trim();
  const failed = !res.ok || /error|invalid|fail/i.test(text);
  if (failed) log('warn', `SMS gateway rejected the message (HTTP ${res.status}): ${text.slice(0, 120)}`);
  return { sent: !failed, reason: failed ? 'gateway-error' : undefined };
};

const sendSms = async (rawPhone, body, { sensitive = false, templateId } = {}) => {
  const to = toE164(rawPhone);
  if (!to) return { sent: false, reason: 'no-phone' };

  if (config.notification.smsProvider === 'digicoders') {
    const c = config.notification.digicoders;
    const tid = templateId || (sensitive ? c.templateId : c.alertTemplateId);
    if (!c.url || !c.authKey || !tid) {
      log('info', `SMS skipped (no approved DLT template for this message type) to ${to.slice(0, -4)}****`);
      return { sent: false, reason: 'no-template' };
    }
    return sendDigicoders(to, body, tid);
  }

  if (config.notification.smsProvider !== 'twilio') {
    // Codes are only echoed to the log outside production, so a dev can sign in without an SMS provider.
    const shown = sensitive && process.env.NODE_ENV === 'production' ? '[hidden]' : body;
    log('info', `SMS (not sent, provider=${config.notification.smsProvider}) to ${to.slice(0, -4)}****: ${shown}`);
    return { sent: false, reason: 'provider-disabled' };
  }
  const client = getTwilio();
  const { messagingServiceSid, phoneNumber } = config.notification.twilio;
  if (!client || (!messagingServiceSid && !phoneNumber)) {
    log('warn', 'SMS provider is twilio but credentials/sender are incomplete');
    return { sent: false, reason: 'not-configured' };
  }
  await client.messages.create({
    to,
    body,
    ...(messagingServiceSid ? { messagingServiceSid } : { from: phoneNumber }),
  });
  return { sent: true };
};

const vehicleOf = (tag, owner) => (tag && tag.vehicle && tag.vehicle.number) || (owner && owner.vehicle && owner.vehicle.number) || (tag && tag.shortCode) || 'your vehicle';

exports.notifyOwner = async ({ tag, owner, kind, meta = {} }) => {
  try {
    const brand = config.brandName || 'VEHICLETAG';
    const reason = meta.reasonLabel || 'Someone wants to reach you';
    const lines = [
      kind === 'call-request' ? `${brand}: call-back requested for ${vehicleOf(tag, owner)}.` : `${brand}: someone scanned ${vehicleOf(tag, owner)}.`,
      reason,
    ];
    if (meta.note) lines.push(`Note: ${meta.note}`);
    if (meta.callbackPhone) lines.push(`Call back: ${meta.callbackPhone}`);
    return await sendSms(ownerPhone(owner), lines.join(' '));
  } catch (error) {
    log('error', `Owner notification failed: ${error.message}`);
    return { sent: false, reason: 'error' };
  }
};

/** True when real SMS can be sent (used to decide whether the activation OTP step is enforced). */
exports.smsEnabled = () => {
  if (config.notification.smsProvider === 'digicoders') {
    const c = config.notification.digicoders;
    return Boolean(c.url && c.authKey && c.templateId);
  }
  const { accountSid, authToken, messagingServiceSid, phoneNumber } = config.notification.twilio || {};
  return config.notification.smsProvider === 'twilio' && Boolean(accountSid && authToken && (messagingServiceSid || phoneNumber));
};

const otpText = (otp) => config.notification.digicoders.otpTemplate.replace('{otp}', otp);

exports.sendOtp = async ({ phone, otp }) => {
  try {
    if (config.notification.smsProvider === 'digicoders') return await sendSms(phone, otpText(otp), { sensitive: true });
    return await sendSms(phone, `${config.brandName || 'VEHICLETAG'}: your tag activation code is ${otp}. Valid for 10 minutes. Do not share it.`);
  } catch (error) {
    log('error', `OTP SMS failed: ${error.message}`);
    return { sent: false, reason: 'error' };
  }
};

/** Owner-portal login / transfer codes. `purpose` is a short phrase, e.g. "login". */
exports.sendCode = async ({ phone, otp, purpose = 'login' }) => {
  try {
    if (config.notification.smsProvider === 'digicoders') return await sendSms(phone, otpText(otp), { sensitive: true });
    return await sendSms(phone, `${config.brandName || 'VEHICLETAG'}: your ${purpose} code is ${otp}. Valid for ${config.notification.otpTtlMinutes || 10} minutes. Do not share it.`, { sensitive: true });
  } catch (error) {
    log('error', `Code SMS failed: ${error.message}`);
    return { sent: false, reason: 'error' };
  }
};
