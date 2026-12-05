'use strict';
const nodemailer = require('nodemailer');
const config = require('../../config/environment');
const log = (level, msg) => { const l = global.logger; if (l && l[level]) l[level](msg); else console.log(msg); };

exports.emailEnabled = () => Boolean(config.email.host && config.email.user && config.email.pass);

exports.sendEmail = async ({ to, subject, text }) => {
  if (!exports.emailEnabled()) { log('warn', `Email not configured; not sent: "${subject}"`); return { sent: false, reason: 'not-configured' }; }
  try {
    const transporter = nodemailer.createTransport({
      host: config.email.host, port: config.email.port, secure: config.email.port === 465,
      auth: { user: config.email.user, pass: config.email.pass },
    });
    await transporter.sendMail({ from: `"${config.brandName || 'VEHICLETAG'}" <${config.email.from}>`, to, subject, text });
    return { sent: true };
  } catch (e) {
    log('error', `Email send failed: ${e.message}`);
    return { sent: false, reason: 'error' };
  }
};
