'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(process.cwd(), '.env') });

const env = process.env;
const parseList = (value) => (value ? value.split(',').map((item) => item.trim()).filter(Boolean) : []);

module.exports = {
  projectName: env.PROJECT_NAME || 'vehicletag-backend',
  ip: env.IP || '0.0.0.0',
  port: Number(env.PORT || 4000),
  logOnScreen: env.NODE_ENV !== 'production',
  root: process.cwd(),
  mongo: {
    uri: env.MONGO_URI || 'mongodb://localhost:27017/vehicletag',
    options: {},
  },
  seedDB: false,
  S3_REGION: env.S3_REGION,
  S3_BUCKET: env.S3_BUCKET,
  S3_ACCESS_KEY_ID: env.S3_ACCESS_KEY_ID,
  S3_SECRET_ACCESS_KEY: env.S3_SECRET_ACCESS_KEY,
  publicBaseUrl: env.PUBLIC_BASE_URL || 'http://localhost:4000',
  adminApiKey: env.ADMIN_API_KEY || '',
  allowedOrigins: parseList(env.ALLOWED_ORIGINS),
  storefrontUrl: env.STOREFRONT_URL || '',
  adminPanelUrl: env.ADMIN_PANEL_URL || 'http://localhost:5173',
  websiteUrl: env.WEBSITE_URL || 'http://localhost:3000',
  shop: {
    physicalPrice: Number(env.PRICE_PHYSICAL || 499),
    digitalPrice: Number(env.PRICE_DIGITAL || 299),
    shippingCharge: Number(env.SHIPPING_CHARGE || 0),
    currency: 'INR',
  },
  affiliate: {
    defaultCommissionPct: Number(env.AFFILIATE_DEFAULT_COMMISSION_PCT || 20),
  },
  payment: {
    // 'razorpay' (live) | 'mock' (dev only, never in production)
    provider: env.PAYMENT_PROVIDER || 'razorpay',
    razorpay: {
      keyId: env.RAZORPAY_KEY_ID || '',
      keySecret: env.RAZORPAY_KEY_SECRET || '',
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || '',
    },
  },
  launchCity: env.LAUNCH_CITY || 'Lucknow',
  brandName: env.BRAND_NAME || 'VEHICLETAG',
  emergencyNumber: env.EMERGENCY_NUMBER || '112',
  email: {
    host: env.EMAIL_HOST || '',
    port: Number(env.EMAIL_PORT || 587),
    user: env.EMAIL_USERNAME || '',
    pass: env.EMAIL_PASSWORD || '',
    from: env.EMAIL_FROM || env.EMAIL_USERNAME || '',
  },
  support: {
    helpUrl: env.SUPPORT_HELP_URL || '',
    whatsapp: env.SUPPORT_WHATSAPP_URL || 'https://wa.me/919315857918',
    dashboardUrl: env.SUPPORT_DASHBOARD_URL || '',
    orderUrl: env.SUPPORT_ORDER_URL || '',
    shopUrl: env.SUPPORT_SHOP_URL || '',
    email: env.SUPPORT_EMAIL || 'Info@digivist.in',
  },
  qr: {
    storage: env.QR_STORAGE_DRIVER || '',
    assetBaseUrl: env.QR_ASSET_BASE_URL || '',
    margin: Number(env.QR_MARGIN),
    scale: Number(env.QR_SCALE),
    darkColor: env.QR_DARK_COLOR || '',
    lightColor: env.QR_LIGHT_COLOR || '',
  },
  notification: {
    smsProvider: env.SMS_PROVIDER || (env.SMS_API_URL && env.SMS_AUTH_KEY ? 'digicoders' : 'none'),
    whatsappProvider: env.WHATSAPP_PROVIDER || 'none',
    otpTtlMinutes: Number(env.OTP_TTL_MINUTES || 10),
    // DigiCoders-style HTTP gateway (sendhttp.php). Every message must match an approved DLT template.
    digicoders: {
      url: env.SMS_API_URL || '',
      authKey: env.SMS_AUTH_KEY || '',
      sender: env.SMS_SENDER || '',
      route: env.SMS_ROUTE || '4',
      templateId: env.SMS_DLT_TEMPLATE_ID || '',
      // Text of the approved OTP template; {otp} is replaced. MUST equal the DLT-approved text, or the operator drops it.
      otpTemplate: env.SMS_OTP_TEMPLATE || 'Your OTP Code is {otp}. Do not share it with anyone. From ConnectingHeart . #TeamDigiCoders',
      alertTemplateId: env.SMS_ALERT_TEMPLATE_ID || '',
    },
    twilio: {
      accountSid: env.TWILIO_ACCOUNT_SID || '',
      authToken: env.TWILIO_AUTH_TOKEN || '',
      messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID || '',
      phoneNumber: env.TWILIO_PHONE_NUMBER || '',
    },
    gupshup: {
      appName: env.GUPSHUP_APP_NAME || '',
      apiKey: env.GUPSHUP_API_KEY || '',
    },
  },
};

