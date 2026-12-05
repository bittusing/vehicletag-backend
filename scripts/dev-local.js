'use strict';

/**
 * Local development runner (no Atlas / S3 / payment keys needed).
 *  - starts a persistent local MongoDB (replica set, needed for transactions) in ./.devdb
 *  - seeds a demo Super Admin and a demo Affiliate (partner)
 *  - forces QR storage to local disk and the payment gateway to `mock`
 * Never used in production.
 */
const path = require('path');
const fs = require('fs');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

(async () => {
  const root = path.join(__dirname, '..');
  const dbPath = path.join(root, '.devdb');
  fs.mkdirSync(dbPath, { recursive: true });

  const rs = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger', dbName: 'vehicletag' },
    instanceOpts: [{ port: 27117, dbPath, storageEngine: 'wiredTiger' }],
  });

  const port = process.env.PORT || '4100';
  const web = process.env.WEBSITE_URL || 'http://localhost:3100';
  Object.assign(process.env, {
    MONGO_URI: rs.getUri('vehicletag'),
    NODE_ENV: 'development',
    PORT: port,
    S3_BUCKET: '',
    S3_ACCESS_KEY_ID: '',
    S3_SECRET_ACCESS_KEY: '',
    QR_STORAGE_DRIVER: 'local',
    ADMIN_PANEL_URL: process.env.ADMIN_PANEL_URL || 'http://localhost:5180',
    PUBLIC_BASE_URL: `http://localhost:${port}`,
    WEBSITE_URL: web,
    ALLOWED_ORIGINS: [web, 'http://localhost:3000', 'http://localhost:3100', 'http://localhost:5173', 'http://localhost:5180'].join(','),
    NO_EMAIL: 'true',
    SESSION_SECRET: process.env.SESSION_SECRET || 'dev-session-secret-change-me-0123456789',
    REFRESH_SECRET: process.env.REFRESH_SECRET || 'dev-refresh-secret-change-me-0123456789',
    PHONE_ENCRYPTION_SECRET: process.env.PHONE_ENCRYPTION_SECRET || 'dev-phone-secret-change-me-0123456789abcdef',
    JWT_TOKEN_EXPIRES_IN: process.env.JWT_TOKEN_EXPIRES_IN || '1d',
    JWT_REFRESH_TOKEN_EXPIRES_IN: process.env.JWT_REFRESH_TOKEN_EXPIRES_IN || '7d',
  });

  process.chdir(root);
  require(path.join(root, 'server/app.js'));

  // seed demo users once the connection is up
  const mongoose = require('mongoose');
  await new Promise((r) => (mongoose.connection.readyState === 1 ? r() : mongoose.connection.once('open', r)));
  const bcrypt = require('bcryptjs');
  const User = require('../server/api/user/user.model');
  // earlier builds seeded '.local' addresses which fail email validation
  await User.deleteMany({ email: /@vehicletag\.local$/ });
  const seed = async (q, data, plain) => {
    if (await User.exists(q)) return;
    await User.create({ ...data, hashedPassword: await bcrypt.hash(plain, 10), isActive: true });
    console.log(`[seed] ${data.role}: ${data.email} / ${plain}`);
  };
  await seed({ email: 'admin@vehicletag.in' }, { name: 'Demo Admin', email: 'admin@vehicletag.in', phone: '9000000000', role: 'Super Admin' }, 'Admin@12345');
  await seed({ email: 'partner@vehicletag.in' }, {
    name: 'Demo Partner', email: 'partner@vehicletag.in', phone: '9000000001', role: 'Affiliate',
    companyName: 'Demo Auto Accessories', city: 'Pune', state: 'Maharashtra', commissionPercentage: 20, referralCode: 'VTDEMO01',
  }, 'Partner@12345');
  // tags created by earlier builds point at stored images; stickers are now rendered on request
  const Tag = require('../server/api/vehicletag/models/vehicleTag.model');
  const { stickerUrlFor, qrUrlFor } = require('../server/utility/qrsticker.utils');
  for (const t of await Tag.find({}).select('shortCode').lean()) {
    await Tag.updateOne({ _id: t._id }, { stickerUrl: stickerUrlFor(t.shortCode), qrUrl: qrUrlFor(t.shortCode) });
  }
  console.log(`\nVEHICLETAG backend (local) → http://localhost:${port}/api/v1   |   health: /api/health\n`);
})().catch((e) => { console.error(e); process.exit(1); });
