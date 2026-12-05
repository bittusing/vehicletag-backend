'use strict';

/**
 * Payment gateway abstraction. Razorpay is implemented against its REST API (no SDK needed).
 * `mock` provider exists for local development only and is refused in production.
 */
const crypto = require('crypto');
const config = require('../../config/environment');

const RZP_BASE = 'https://api.razorpay.com/v1';

const provider = () => config.payment.provider;

const isConfigured = () => {
  if (provider() === 'mock') return process.env.NODE_ENV !== 'production';
  const { keyId, keySecret } = config.payment.razorpay;
  return Boolean(keyId && keySecret);
};

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Create a gateway order. `amount` is in rupees. */
exports.createOrder = async ({ amount, receipt, notes = {} }) => {
  if (!isConfigured()) {
    const err = new Error('Payment gateway is not configured yet');
    err.status = 503;
    throw err;
  }
  const paise = Math.round(amount * 100);

  if (provider() === 'mock') {
    return { provider: 'mock', gatewayOrderId: `mock_${crypto.randomBytes(8).toString('hex')}`, amount: paise, currency: config.shop.currency, keyId: 'mock' };
  }

  const { keyId, keySecret } = config.payment.razorpay;
  const res = await fetch(`${RZP_BASE}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
    },
    body: JSON.stringify({ amount: paise, currency: config.shop.currency, receipt, notes }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.description || 'Could not create payment order');
    err.status = 502;
    throw err;
  }
  return { provider: 'razorpay', gatewayOrderId: data.id, amount: data.amount, currency: data.currency, keyId };
};

/** Verify the signature the checkout returns to the browser. */
exports.verifyPayment = ({ gatewayOrderId, paymentId, signature }) => {
  if (provider() === 'mock') {
    return process.env.NODE_ENV !== 'production' && signature === 'mock';
  }
  const { keySecret } = config.payment.razorpay;
  if (!keySecret) return false;
  const expected = crypto.createHmac('sha256', keySecret).update(`${gatewayOrderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
};

/** Verify webhook authenticity using the raw request body. */
exports.verifyWebhook = (rawBody, signature) => {
  const { webhookSecret } = config.payment.razorpay;
  if (!webhookSecret || !rawBody) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
};

exports.isConfigured = isConfigured;
exports.provider = provider;
