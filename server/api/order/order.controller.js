'use strict';

const service = require('./order.service');

const fail = (res, error) => responseHandler.error(res, error, error.message || 'Failed', error.status || 400);

exports.products = (req, res) => responseHandler.success(res, service.getProducts(), 'OK', 200);

exports.referral = (req, res) =>
  service.validateReferral(req.params.code).then((r) => responseHandler.success(res, r, 'OK', 200)).catch((e) => fail(res, e));

exports.create = (req, res) =>
  service.createOrder(req.body, req.ip).then((r) => responseHandler.success(res, r, 'Order created', 201)).catch((e) => fail(res, e));

exports.verify = (req, res) =>
  service.verifyAndFulfil(req.body).then((r) => responseHandler.success(res, r, 'Payment verified', 200)).catch((e) => fail(res, e));

exports.webhook = (req, res) =>
  service
    .handleWebhook(req.rawBody, req.headers['x-razorpay-signature'], req.body)
    .then((r) => res.status(200).json(r))
    .catch((e) => res.status(e.status || 400).json({ message: e.message }));

exports.track = (req, res) =>
  service.track(req.query).then((r) => responseHandler.success(res, r, 'OK', 200)).catch((e) => fail(res, e));

exports.adminList = (req, res) =>
  service.adminList(req.query).then((r) => responseHandler.success(res, r, 'Orders fetched', 200)).catch((e) => fail(res, e));

exports.adminUpdate = (req, res) =>
  service.adminUpdateFulfilment(req.params.id, req.body).then((r) => responseHandler.success(res, r, 'Order updated', 200)).catch((e) => fail(res, e));

exports.partnerOrders = (req, res) =>
  service.partnerOrders(req.query, req.user).then((r) => responseHandler.success(res, r, 'Orders fetched', 200)).catch((e) => fail(res, e));
