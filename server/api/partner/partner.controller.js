'use strict';

const service = require('./partner.service');

const fail = (res, error) => responseHandler.error(res, error, error.message || 'Failed', error.status || 400);

exports.apply = (req, res) =>
  service.apply(req.body, req.ip).then((r) => responseHandler.success(res, r, 'Application received', 201)).catch((e) => fail(res, e));

exports.adminList = (req, res) =>
  service.adminList(req.query).then((r) => responseHandler.success(res, r, 'Applications fetched', 200)).catch((e) => fail(res, e));

exports.approve = (req, res) =>
  service.approve(req.params.id, req.body, req.user).then((r) => responseHandler.success(res, r, 'Partner approved', 200)).catch((e) => fail(res, e));

exports.reject = (req, res) =>
  service.reject(req.params.id, req.body, req.user).then((r) => responseHandler.success(res, r, 'Application rejected', 200)).catch((e) => fail(res, e));

exports.me = (req, res) =>
  service.me(req.user).then((r) => responseHandler.success(res, r, 'OK', 200)).catch((e) => fail(res, e));
