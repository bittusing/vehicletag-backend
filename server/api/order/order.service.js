'use strict';

const crypto = require('crypto');
const config = require('../../config/environment');
const gateway = require('../payment/gateway');
const Order = require('./order.model');
const UserModel = require('../user/user.model');
const VehicleTag = require('../vehicletag/models/vehicleTag.model');
const VehicleTagUser = require('../vehicletag/models/vehicleTagUser.model');
const VehicleTagSale = require('../vehicletagSale/vehicletagSale.model');
const { encryptPhone } = require('../../utility/util');
const vehicletagService = require('../vehicletag/vehicletag.service');

const normVehicle = (v) => String(v || '').toUpperCase().replace(/[\s-]/g, '');
const last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);

const httpError = (message, status = 400) => {
  const e = new Error(message);
  e.status = status;
  return e;
};

const makeOrderNumber = () => {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `VT${ymd}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

const toPublic = async (order) => {
  const o = order.toObject ? order.toObject() : order;
  const out = {
    orderNumber: o.orderNumber,
    productType: o.productType,
    amount: o.amount,
    currency: o.currency,
    vehicleNumber: o.vehicle?.number,
    paymentStatus: o.payment?.status,
    fulfilmentStatus: o.fulfilmentStatus,
    courier: o.courier,
    trackingNumber: o.trackingNumber,
    createdAt: o.createdAt,
    tag: null,
  };
  if (o.payment?.status === 'paid' && o.productType === 'digital' && o.tag) {
    const tag = await VehicleTag.findById(o.tag).select('shortCode shortUrl qrUrl stickerUrl').lean();
    if (tag) out.tag = tag;
  }
  return out;
};

exports.getProducts = () => ({
  currency: config.shop.currency,
  products: [
    { type: 'physical', name: 'Physical Tag', price: config.shop.physicalPrice, shipping: config.shop.shippingCharge },
    { type: 'digital', name: 'Digital E-Tag', price: config.shop.digitalPrice, shipping: 0 },
  ],
  paymentEnabled: gateway.isConfigured(),
});

exports.validateReferral = async (code) => {
  if (!code) return { valid: false };
  const aff = await UserModel.findOne({ referralCode: String(code).toUpperCase(), role: 'Affiliate', isActive: true }).select('name companyName');
  return aff ? { valid: true, partner: aff.companyName || aff.name } : { valid: false };
};

exports.createOrder = async (body, ip) => {
  const { productType, customer, vehicle, shipping = {}, referralCode } = body;

  if (productType === 'physical') {
    for (const f of ['address', 'city', 'state', 'pincode']) {
      if (!shipping[f]) throw httpError(`Shipping ${f} is required for physical tags`);
    }
  }

  const vehicleNo = normVehicle(vehicle.number);
  const existingOwner = await VehicleTagUser.findOne({ 'vehicle.number': vehicleNo }).select('tags').lean();
  if (existingOwner && existingOwner.tags && existingOwner.tags.length > 0) {
    throw httpError('A tag is already registered for this vehicle number. Contact support if this is a mistake.', 409);
  }

  let affiliate = null;
  if (referralCode) {
    affiliate = await UserModel.findOne({ referralCode: String(referralCode).toUpperCase(), role: 'Affiliate', isActive: true });
  }

  const price = productType === 'physical' ? config.shop.physicalPrice : config.shop.digitalPrice;
  const shippingCharge = productType === 'physical' ? config.shop.shippingCharge : 0;
  const amount = price + shippingCharge;

  const orderNumber = makeOrderNumber();
  const gw = await gateway.createOrder({
    amount,
    receipt: orderNumber,
    notes: { productType, vehicle: vehicleNo },
  });

  const pct = affiliate ? (affiliate.commissionPercentage > 0 ? affiliate.commissionPercentage : config.affiliate.defaultCommissionPct) : 0;

  const order = await Order.create({
    orderNumber,
    productType,
    customer: { name: customer.name, phone: customer.phone, email: customer.email || undefined },
    vehicle: { number: vehicleNo, type: vehicle.type || 'car' },
    shipping: productType === 'physical' ? shipping : {},
    amount,
    shippingCharge,
    currency: config.shop.currency,
    referralCode: affiliate ? affiliate.referralCode : null,
    affiliate: affiliate ? affiliate._id : null,
    commissionAmount: affiliate ? Math.round((price * pct) / 100) : 0,
    payment: { provider: gw.provider, gatewayOrderId: gw.gatewayOrderId, status: 'created' },
    fulfilmentStatus: 'awaiting-payment',
    ip,
  });

  return {
    orderNumber: order.orderNumber,
    amount,
    currency: config.shop.currency,
    referralApplied: Boolean(affiliate),
    gateway: { provider: gw.provider, keyId: gw.keyId, gatewayOrderId: gw.gatewayOrderId, amount: gw.amount, currency: gw.currency },
  };
};

/**
 * Idempotent fulfilment. Safe to call from both the browser verify step and the webhook.
 * Payment is marked paid first; later steps never throw (money is already taken) —
 * failures are recorded on the order as `pending-tag` for an admin to resolve.
 */
exports.markPaidAndFulfil = async (order, paymentId) => {
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, 'payment.status': { $ne: 'paid' } },
    { $set: { 'payment.status': 'paid', 'payment.paymentId': paymentId, 'payment.paidAt': new Date() } },
    { new: true }
  );
  if (!claimed) return Order.findById(order._id); // already processed

  try {
    // 1. owner record
    let owner = await VehicleTagUser.findOne({ 'vehicle.number': claimed.vehicle.number });
    if (!owner) {
      owner = await VehicleTagUser.create({
        fullName: claimed.customer.name,
        phone: claimed.customer.phone,
        encryptedPhone: encryptPhone(claimed.customer.phone),
        email: claimed.customer.email,
        city: claimed.shipping?.city || undefined,
        vehicle: { number: claimed.vehicle.number, type: claimed.vehicle.type },
      });
    }

    // 2. allocate a tag from the generated pool (generate one on demand if pool is empty)
    const claimTag = () =>
      VehicleTag.findOneAndUpdate(
        { status: 'generated', assignedTo: null, ownerAssignedTo: null },
        {
          // Online purchase = payment-verified owner details, so the tag goes live immediately.
          $set: {
            status: 'activated',
            ownerAssignedTo: owner._id,
            activation: { activatedAt: new Date(), verifiedAt: new Date(), activatedBy: null },
          },
        },
        { sort: { createdAt: 1 }, new: true }
      );
    let tag = await claimTag();
    if (!tag) {
      await vehicletagService.generateBulk({ count: 5, batchName: 'online-orders' }, { _id: null });
      tag = await claimTag();
    }
    if (!tag) throw new Error('No tag available');

    await VehicleTagUser.updateOne({ _id: owner._id }, { $addToSet: { tags: tag._id } });

    // 3. affiliate commission -> sale record (feeds the existing wallet)
    let sale = null;
    if (claimed.affiliate) {
      sale = await VehicleTagSale.create({
        tag: tag._id,
        SalesPerson: claimed.affiliate,
        owner: owner._id,
        salesPersonRole: 'Affiliate',
        saleDate: new Date(),
        saleType: 'online',
        totalSaleAmount: claimed.amount,
        commisionAmountOfSalesPerson: claimed.commissionAmount,
        paymentStatus: 'completed',
        varificationStatus: 'completed',
        message: [{ message: `Online order ${claimed.orderNumber}` }],
        createdBy: claimed.affiliate,
        createdAt: new Date(),
      });
    }

    claimed.tag = tag._id;
    claimed.owner = owner._id;
    claimed.sale = sale ? sale._id : null;
    claimed.fulfilmentStatus = claimed.productType === 'digital' ? 'ready' : 'processing';
    await claimed.save();
  } catch (err) {
    if (global.logger && global.logger.error) global.logger.error(`Order ${claimed.orderNumber} fulfilment failed: ${err.message}`);
    await Order.updateOne({ _id: claimed._id }, { $set: { fulfilmentStatus: 'pending-tag', notes: `Auto-fulfilment failed: ${err.message}` } });
  }
  return Order.findById(claimed._id);
};

exports.verifyAndFulfil = async (body) => {
  const order = await Order.findOne({ orderNumber: body.orderNumber });
  if (!order) throw httpError('Order not found', 404);
  if (order.payment.gatewayOrderId !== body.razorpay_order_id) throw httpError('Payment does not match this order');

  const ok = gateway.verifyPayment({
    gatewayOrderId: body.razorpay_order_id,
    paymentId: body.razorpay_payment_id,
    signature: body.razorpay_signature,
  });
  if (!ok) throw httpError('Payment verification failed', 400);

  const done = await exports.markPaidAndFulfil(order, body.razorpay_payment_id);
  return toPublic(done);
};

exports.handleWebhook = async (rawBody, signature, event) => {
  if (!gateway.verifyWebhook(rawBody, signature)) throw httpError('Invalid signature', 401);
  const type = event?.event;
  if (type !== 'payment.captured' && type !== 'order.paid') return { ignored: true };

  const payment = event.payload?.payment?.entity;
  const gatewayOrderId = payment?.order_id || event.payload?.order?.entity?.id;
  if (!gatewayOrderId) return { ignored: true };

  const order = await Order.findOne({ 'payment.gatewayOrderId': gatewayOrderId });
  if (!order) return { ignored: true };
  await exports.markPaidAndFulfil(order, payment?.id || 'webhook');
  return { ok: true };
};

exports.track = async ({ orderNumber, phone }) => {
  const order = await Order.findOne({ orderNumber: String(orderNumber || '').toUpperCase() });
  if (!order || last10(order.customer.phone) !== last10(phone)) throw httpError('Order not found. Check order number and phone.', 404);
  return toPublic(order);
};

// ---------------- Admin / Partner ----------------

exports.adminList = async (query) => {
  const { page = 1, limit = 25, paymentStatus, fulfilmentStatus, search } = query;
  const q = {};
  if (paymentStatus) q['payment.status'] = paymentStatus;
  if (fulfilmentStatus) q.fulfilmentStatus = fulfilmentStatus;
  if (search) {
    const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ orderNumber: rx }, { 'customer.phone': rx }, { 'customer.name': rx }, { 'vehicle.number': rx }, { referralCode: rx }];
  }
  const skip = (Number(page) - 1) * Number(limit);
  const [items, total] = await Promise.all([
    Order.find(q).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).populate('tag', 'shortCode qrUrl stickerUrl').populate('affiliate', 'name companyName referralCode').lean(),
    Order.countDocuments(q),
  ]);
  return { items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) };
};

exports.adminUpdateFulfilment = async (id, body) => {
  const order = await Order.findById(id);
  if (!order) throw httpError('Order not found', 404);
  if (order.payment.status !== 'paid' && body.fulfilmentStatus !== 'cancelled') throw httpError('Order is not paid yet');
  order.fulfilmentStatus = body.fulfilmentStatus;
  if (body.courier !== undefined) order.courier = body.courier;
  if (body.trackingNumber !== undefined) order.trackingNumber = body.trackingNumber;
  if (body.notes !== undefined) order.notes = body.notes;
  await order.save();
  return order;
};

exports.partnerOrders = async (query, user) => {
  const { page = 1, limit = 25 } = query;
  const q = { affiliate: user._id, 'payment.status': 'paid' };
  const skip = (Number(page) - 1) * Number(limit);
  const [items, total] = await Promise.all([
    Order.find(q).sort({ createdAt: -1 }).skip(skip).limit(Number(limit))
      .select('orderNumber productType amount commissionAmount fulfilmentStatus createdAt customer.name vehicle.number').lean(),
    Order.countDocuments(q),
  ]);
  return { items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) };
};
