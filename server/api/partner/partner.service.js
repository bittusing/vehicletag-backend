'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../../config/environment');
const PartnerApplication = require('./partner.model');
const UserModel = require('../user/user.model');
const Order = require('../order/order.model');
const VehicleTag = require('../vehicletag/models/vehicleTag.model');

const httpError = (message, status = 400) => {
  const e = new Error(message);
  e.status = status;
  return e;
};

const genCode = () => `VT${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`;

const uniqueReferralCode = async () => {
  for (let i = 0; i < 8; i += 1) {
    const code = genCode();
    // eslint-disable-next-line no-await-in-loop
    if (!(await UserModel.exists({ referralCode: code }))) return code;
  }
  throw new Error('Could not allocate referral code');
};

exports.apply = async (body, ip) => {
  const dup = await PartnerApplication.findOne({ email: body.email, status: 'pending' });
  if (dup) throw httpError('You already have an application under review. We will contact you soon.', 409);
  const app = await PartnerApplication.create({ ...body, ip });
  return { id: app._id, status: app.status };
};

exports.adminList = async (query) => {
  const { page = 1, limit = 25, status } = query;
  const q = status ? { status } : {};
  const skip = (Number(page) - 1) * Number(limit);
  const [items, total] = await Promise.all([
    PartnerApplication.find(q).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
    PartnerApplication.countDocuments(q),
  ]);
  return { items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) };
};

exports.approve = async (id, body, admin) => {
  const app = await PartnerApplication.findById(id);
  if (!app) throw httpError('Application not found', 404);
  if (app.status === 'approved') throw httpError('Already approved');

  if (await UserModel.exists({ $or: [{ email: app.email }, { phone: app.phone }] })) {
    throw httpError('A user with this email or phone already exists');
  }

  const tempPassword = body.password || crypto.randomBytes(6).toString('base64url');
  const hashedPassword = await bcrypt.hash(tempPassword, 10);
  const user = await UserModel.create({
    name: app.name,
    email: app.email,
    phone: app.phone,
    hashedPassword,
    role: 'Affiliate',
    isActive: true,
    companyName: app.businessName,
    city: app.city,
    state: app.state,
    commissionPercentage: body.commissionPercentage ?? config.affiliate.defaultCommissionPct,
    referralCode: await uniqueReferralCode(),
    createdBy: admin._id,
  });

  app.status = 'approved';
  app.user = user._id;
  app.reviewedBy = admin._id;
  app.reviewedAt = new Date();
  await app.save();

  // Temp password is returned ONCE so the admin can share it; it is never stored in plain text.
  return { applicationId: app._id, userId: user._id, email: user.email, referralCode: user.referralCode, tempPassword };
};

exports.reject = async (id, body, admin) => {
  const app = await PartnerApplication.findById(id);
  if (!app) throw httpError('Application not found', 404);
  app.status = 'rejected';
  app.reviewedBy = admin._id;
  app.reviewedAt = new Date();
  if (body.reason) app.message = `${app.message || ''}\n[Rejected] ${body.reason}`.trim();
  await app.save();
  return app;
};

/** Partner's own profile, referral link and headline numbers. */
exports.me = async (user) => {
  let u = await UserModel.findById(user._id);
  if (!u.referralCode) {
    u.referralCode = await uniqueReferralCode();
    await u.save();
  }

  const [orderAgg, tagCounts] = await Promise.all([
    Order.aggregate([
      { $match: { affiliate: u._id, 'payment.status': 'paid' } },
      { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$amount' }, commission: { $sum: '$commissionAmount' } } },
    ]),
    VehicleTag.aggregate([
      { $match: { assignedTo: u._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const o = orderAgg[0] || { orders: 0, revenue: 0, commission: 0 };
  const tags = tagCounts.reduce((acc, t) => ({ ...acc, [t._id]: t.count }), {});
  const site = config.websiteUrl.replace(/\/$/, '');

  return {
    profile: {
      name: u.name, email: u.email, phone: u.phone, companyName: u.companyName,
      city: u.city, state: u.state, commissionPercentage: u.commissionPercentage || config.affiliate.defaultCommissionPct,
    },
    referralCode: u.referralCode,
    referralLink: `${site}/buy?ref=${u.referralCode}`,
    onlineOrders: { count: o.orders, revenue: o.revenue, commission: o.commission },
    tagInventory: { total: Object.values(tags).reduce((a, b) => a + b, 0), byStatus: tags },
  };
};
