/**
 * One-time bootstrap for a fresh database: creates the first Super Admin.
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' [ADMIN_NAME=..] [ADMIN_PHONE=..] node scripts/create-super-admin.js
 * Does nothing if a user with that email already exists. Reads MONGO_URI from server/config/.env.
 */
require('dotenv').config({ path: require('path').join(__dirname, '../server/config/.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

(async () => {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Super Admin', ADMIN_PHONE = '9000000000' } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required');
  if (ADMIN_PASSWORD.length < 10) throw new Error('Use a password of at least 10 characters');
  await mongoose.connect(process.env.MONGO_URI);
  const User = require('../server/api/user/user.model');
  const existing = await User.findOne({ email: ADMIN_EMAIL });
  if (existing) { console.log('User already exists:', ADMIN_EMAIL); return; }
  await User.create({
    name: ADMIN_NAME, email: ADMIN_EMAIL, phone: ADMIN_PHONE, role: 'Super Admin',
    hashedPassword: await bcrypt.hash(ADMIN_PASSWORD, 10), isActive: true,
  });
  console.log('Super Admin created:', ADMIN_EMAIL);
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
