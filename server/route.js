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

module.exports = function (app) {
  const health = healthRouter.default ? healthRouter.default : healthRouter;
  app.use('/api', health);
  app.use('/api', vehicleTagRouter);
  app.use('/api', authRouter);
  app.use('/api', userRouter);
  app.use('/api', vehicletagSaleRouter);
  app.use('/api', walletRouter);
  app.use('/', publicRouter);
};