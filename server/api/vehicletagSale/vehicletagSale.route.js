

'use strict';

const express = require('express');
const vehicletagSaleController = require('./vehicletagSale.controller');
const authService = require('../auth/auth.service');
const { joiValidate } = require('../../helpers/apiValidation.helper.js');
const { validateSaleCreate, validateSaleList ,validateSaleUpdate } = require('./vehicletagSale.validation.js');

const router = express.Router();
const base = '/v1';

// ==================== Admin Routes ====================

router.get(
    base + '/qr/saleList',
   // joiValidate(validateGenerateBulk),
    authService.isAuthenticated({ role: ['Affiliate'], permission: 'sales:read' }),
    vehicletagSaleController.saleList
);


router.post(
    base + '/qr/saleCreate',
   joiValidate(validateSaleCreate),
    authService.isAuthenticated({ role: ['Affiliate'], permission: 'sales:write' }),
    vehicletagSaleController.saleCreate
);

router.put(
    base + '/true/qr/saleUpdate/:id',
    joiValidate(validateSaleUpdate),
    authService.isAuthenticated({ role: ['Affiliate'], permission: 'sales:edit' }),
    vehicletagSaleController.saleUpdate
);

///////// make api for tag varify on add sale manually
router.get(
    base + '/qr/tagVarify/:tagId',
    //joiValidate(validateSaleList),
    authService.isAuthenticated({ role: ['Affiliate'], permission: 'sales:read' }),
    vehicletagSaleController.tagVarify
);


// qr/saleDetail/:id
router.get(
    base + '/qr/saleDetail/:id',
    //joiValidate(validateSaleList),
    authService.isAuthenticated({ role: ['Affiliate'], permission: 'sales:read' }),
    vehicletagSaleController.saleDetail
);

module.exports = router;