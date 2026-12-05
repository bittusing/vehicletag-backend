'use strict';

/**
 * Real numbers for the admin / partner overview. Shape matches AdminDashboardSummary in the admin panel.
 * Affiliates only ever see their own tags, sales and messages.
 */
const VehicleTag = require('./models/vehicleTag.model');
const VehicleTagUser = require('./models/vehicleTagUser.model');
const VehicleTagMessage = require('./models/vehicleTagMessage.model');
const VehicleTagSale = require('../vehicletagSale/vehicletagSale.model');
const Order = require('../order/order.model');
const User = require('../user/user.model');
const { STAFF_ROLES } = require('../../config/permissions');

const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const sum = (arr, k) => arr.reduce((a, b) => a + (b[k] || 0), 0);

exports.getSummary = async (query, user) => {
  const isAffiliate = user.role === 'Affiliate';
  const today = startOfDay();
  const yesterday = new Date(today.getTime() - 86400000);
  const sixMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 5, 1);

  const tagFilter = isAffiliate ? { assignedTo: user._id } : {};
  const saleFilter = isAffiliate ? { SalesPerson: user._id } : {};
  const completedSale = { ...saleFilter, paymentStatus: 'completed', varificationStatus: 'completed' };

  const myTagIds = isAffiliate ? (await VehicleTag.find(tagFilter).select('_id').lean()).map((t) => t._id) : null;
  const msgFilter = isAffiliate ? { tag: { $in: myTagIds } } : {};

  // direct (non-partner) paid web orders; partner orders already create a sale record
  const orderFilter = { 'payment.status': 'paid', $or: [{ affiliate: null }, { affiliate: { $exists: false } }] };

  const [byStatus, generatedToday, assignedToday, activatedToday, sales, pendingPayments, orders, msgTotal, msgUnread, msg24, owners, staffCount] = await Promise.all([
    VehicleTag.aggregate([{ $match: tagFilter }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    VehicleTag.countDocuments({ ...tagFilter, createdAt: { $gte: today } }),
    VehicleTag.countDocuments({ ...tagFilter, status: 'assigned', updatedAt: { $gte: today } }),
    VehicleTag.countDocuments({ ...tagFilter, status: 'activated', 'activation.activatedAt': { $gte: today } }),
    VehicleTagSale.find(completedSale).select('totalSaleAmount commisionAmountOfSalesPerson saleType salesPersonRole saleDate SalesPerson tag owner createdAt').lean(),
    VehicleTagSale.countDocuments({ ...saleFilter, paymentStatus: 'pending' }),
    isAffiliate ? [] : Order.find(orderFilter).select('amount payment.paidAt createdAt').lean(),
    VehicleTagMessage.countDocuments(msgFilter),
    VehicleTagMessage.countDocuments({ ...msgFilter, delivered: false }),
    VehicleTagMessage.countDocuments({ ...msgFilter, createdAt: { $gte: new Date(Date.now() - 86400000) } }),
    isAffiliate ? 0 : VehicleTagUser.countDocuments({ isActive: true }),
    isAffiliate ? 0 : User.countDocuments({ role: { $in: STAFF_ROLES } }),
  ]);

  const st = Object.fromEntries(byStatus.map((s) => [s._id, s.n]));
  const total = sum(byStatus, 'n');
  const day = (d) => startOfDay(d).getTime();
  const when = (o) => new Date(o.saleDate || o.createdAt || o.payment?.paidAt);
  const rev = (arr, from, to) => arr.filter((o) => { const t = when(o).getTime(); return t >= from && t < to; });

  const saleRev = (s) => s.totalSaleAmount || 0;
  const todayMs = today.getTime(), yMs = yesterday.getTime();
  const allRevenue = [...sales.map(saleRev), ...orders.map((o) => o.amount || 0)];
  const todayRows = [...rev(sales, todayMs, Infinity), ...rev(orders, todayMs, Infinity)];
  const yRows = [...rev(sales, yMs, todayMs), ...rev(orders, yMs, todayMs)];
  const rowAmt = (o) => (o.totalSaleAmount !== undefined ? o.totalSaleAmount : o.amount) || 0;
  const totalSales = sales.length + orders.length;
  const totalRevenue = allRevenue.reduce((a, b) => a + b, 0);

  const affiliateSales = sales.filter((s) => s.salesPersonRole === 'Affiliate');
  const offlineSales = sales.filter((s) => s.salesPersonRole !== 'Affiliate');
  const channels = [
    { label: 'Online store', value: orders.length, amount: sum(orders, 'amount') },
    { label: 'Partners', value: affiliateSales.length, amount: affiliateSales.reduce((a, s) => a + saleRev(s), 0) },
    { label: 'Offline / Admin', value: offlineSales.length, amount: offlineSales.reduce((a, s) => a + saleRev(s), 0) },
  ];

  // 6-month trend
  const months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(today.getFullYear(), today.getMonth() - i, 1); months.push({ from: d, to: new Date(d.getFullYear(), d.getMonth() + 1, 1), label: d.toLocaleString('en-IN', { month: 'short' }) }); }
  const [gen, act, msgs] = await Promise.all([
    VehicleTag.find({ ...tagFilter, createdAt: { $gte: sixMonthsAgo } }).select('createdAt').lean(),
    VehicleTag.find({ ...tagFilter, status: 'activated', 'activation.activatedAt': { $gte: sixMonthsAgo } }).select('activation.activatedAt').lean(),
    VehicleTagMessage.find({ ...msgFilter, createdAt: { $gte: sixMonthsAgo } }).select('createdAt').lean(),
  ]);
  const inM = (arr, f, m) => arr.filter((x) => { const t = new Date(f(x)).getTime(); return t >= m.from.getTime() && t < m.to.getTime(); }).length;
  const trends = months.map((m) => ({
    label: m.label,
    tagsGenerated: inM(gen, (x) => x.createdAt, m),
    tagsActivated: inM(act, (x) => x.activation.activatedAt, m),
    messagesReceived: inM(msgs, (x) => x.createdAt, m),
  }));

  // recent lists
  const [recentTags, recentSalesDocs] = await Promise.all([
    VehicleTag.find({ ...tagFilter, status: 'activated' }).sort({ 'activation.activatedAt': -1 }).limit(8).populate('ownerAssignedTo', 'fullName vehicle.number').lean(),
    VehicleTagSale.find(saleFilter).sort({ createdAt: -1 }).limit(8).populate('tag', 'shortCode').populate('owner', 'fullName').populate('SalesPerson', 'name').lean(),
  ]);
  const recentActivations = recentTags.map((t) => ({
    title: 'Tag activated',
    description: `${t.shortCode}${t.ownerAssignedTo ? ` · ${t.ownerAssignedTo.fullName || ''} ${t.ownerAssignedTo.vehicle?.number || ''}` : ''}`.trim(),
    shortCode: t.shortCode,
    occurredAt: t.activation?.activatedAt || t.updatedAt,
    status: 'completed',
  }));
  const recentSales = recentSalesDocs.map((s) => ({
    saleId: String(s._id), shortCode: s.tag?.shortCode, buyerName: s.owner?.fullName, affiliateName: s.SalesPerson?.name,
    saleType: s.saleType, amount: s.totalSaleAmount || 0, status: s.paymentStatus, date: s.saleDate || s.createdAt,
  }));

  // partner leaderboard (admin only)
  let affiliateLeaders = [];
  if (!isAffiliate) {
    const agg = await VehicleTagSale.aggregate([
      { $match: { paymentStatus: 'completed', varificationStatus: 'completed', SalesPerson: { $ne: null }, salesPersonRole: 'Affiliate' } },
      { $group: { _id: '$SalesPerson', sales: { $sum: 1 }, amount: { $sum: '$totalSaleAmount' }, commission: { $sum: '$commisionAmountOfSalesPerson' } } },
      { $sort: { amount: -1 } }, { $limit: 5 },
    ]);
    const users = await User.find({ _id: { $in: agg.map((a) => a._id) } }).select('name').lean();
    const nameOf = Object.fromEntries(users.map((u) => [String(u._id), u.name]));
    affiliateLeaders = await Promise.all(agg.map(async (a) => {
      const [totalTags, activatedTags] = await Promise.all([
        VehicleTag.countDocuments({ assignedTo: a._id }),
        VehicleTag.countDocuments({ assignedTo: a._id, status: 'activated' }),
      ]);
      return { partnerId: String(a._id), name: nameOf[String(a._id)] || 'Partner', totalTags, activatedTags, salesAmount: a.amount, commissionAmount: a.commission, conversionRate: totalTags ? Math.round((activatedTags / totalTags) * 100) : 0 };
    }));
  }

  return {
    totals: {
      tags: { total, generated: st.generated || 0, assigned: st.assigned || 0, activated: st.activated || 0, archived: st.archived || 0 },
      messages: { total: msgTotal, unread: msgUnread, last24h: msg24 },
      activations: { total: (st.assigned || 0) + (st.activated || 0), pending: st.assigned || 0, completed: st.activated || 0 },
      users: { total: owners + staffCount, admins: staffCount, owners },
      sales: {
        totalSales, totalRevenue, averageOrderValue: totalSales ? Math.round(totalRevenue / totalSales) : 0,
        revenueToday: todayRows.reduce((a, o) => a + rowAmt(o), 0), revenueYesterday: yRows.reduce((a, o) => a + rowAmt(o), 0),
        salesYesterday: yRows.length, pendingPayments,
        onlineSales: orders.length, offlineSales: offlineSales.length, affiliateSales: affiliateSales.length,
      },
    },
    tagHealth: { generatedToday, assignedToday, activatedToday, pendingActivation: st.assigned || 0 },
    salesChannels: channels,
    trends,
    recentActivations,
    affiliateLeaders,
    recentSales,
  };
};
