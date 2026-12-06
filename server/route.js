/**
 * Main application routes
 */

'use strict';

const healthRouter = require('./routes/health.route');
const vehicleTagRouter = require('./api/vehicletag/vehicletag.route');
const publicRouter = require('./routes/public.route');
const authRouter = require('./api/auth/auth.route');
const userRouter = require('./api/user/user.route');
const vehicletagSaleRouter = require('./api/vehicletagSale/vehicletagSale.route');
const walletRouter = require('./api/wallet/wallet.route');
const orderRouter = require('./api/order/order.route');
const partnerRouter = require('./api/partner/partner.route');
const enquiryRouter = require('./api/enquiry/enquiry.route');
const staffRouter = require('./api/staff/staff.route');
const stickerRouter = require('./api/vehicletag/sticker.route');
const ownerRouter = require('./api/owner/owner.route');
const passwordResetRouter = require('./api/user/passwordReset.route');

module.exports = function (app) {
  const health = healthRouter.default ? healthRouter.default : healthRouter;
  app.use('/api', health);
  app.use('/api', vehicleTagRouter);
  app.use('/api', authRouter);
  app.use('/api', userRouter);
  app.use('/api', vehicletagSaleRouter);
  app.use('/api', walletRouter);
  app.use('/api', orderRouter);
  app.use('/api', partnerRouter);
  app.use('/api', enquiryRouter);
  app.use('/api', staffRouter);
  app.use('/api', stickerRouter);
  app.use('/api', passwordResetRouter);
  app.use('/api', ownerRouter);
  app.use('/', publicRouter);
};