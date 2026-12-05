/**
 * Operator tool: set a new password for a panel user (use when email OTP is not configured).
 *   RESET_EMAIL=user@example.com NEW_PASSWORD='...' node scripts/reset-password.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../server/config/.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

(async () => {
  const { RESET_EMAIL, NEW_PASSWORD } = process.env;
  if (!RESET_EMAIL || !NEW_PASSWORD) throw new Error('RESET_EMAIL and NEW_PASSWORD are required');
  if (NEW_PASSWORD.length < 8) throw new Error('Use at least 8 characters');
  await mongoose.connect(process.env.MONGO_URI);
  const User = require('../server/api/user/user.model');
  const user = await User.findOne({ email: new RegExp(`^${RESET_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (!user) throw new Error('No user with that email');
  user.hashedPassword = await bcrypt.hash(NEW_PASSWORD, 10);
  user.otp = undefined; user.otpExpiry = undefined; user.otpAttempts = 0; user.otpVerified = false;
  await user.save();
  console.log('Password updated for', user.email);
})().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
