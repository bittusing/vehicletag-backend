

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
    authService.isAuthenticated({ role: ['Super Admin', 'Admin', 'Support Admin', 'Affiliate'] }),
    vehicletagSaleController.saleList
);


router.post(
    base + '/qr/saleCreate',
   joiValidate(validateSaleCreate),
    authService.isAuthenticated({ role: ['Super Admin', 'Admin', 'Support Admin', 'Affiliate'] }),
    vehicletagSaleController.saleCreate
);

router.put(
    base + '/true/qr/saleUpdate/:id',
    joiValidate(validateSaleUpdate),
    authService.isAuthenticated({ role: ['Super Admin', 'Admin', 'Support Admin', 'Affiliate'] }),
    vehicletagSaleController.saleUpdate
);

///////// make api for tag varify on add sale manually
router.get(
    base + '/qr/tagVarify/:tagId',
    //joiValidate(validateSaleList),
    authService.isAuthenticated({ role: ['Super Admin', 'Admin', 'Support Admin', 'Affiliate'] }),
    vehicletagSaleController.tagVarify
);


// qr/saleDetail/:id
router.get(
    base + '/qr/saleDetail/:id',
    //joiValidate(validateSaleList),
    authService.isAuthenticated({ role: ['Super Admin', 'Admin', 'Support Admin', 'Affiliate'] }),
    vehicletagSaleController.saleDetail
);

module.exports = router;