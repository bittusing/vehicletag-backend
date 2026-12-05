
/**
 * Express configuration
 */

'use strict';

const express = require('express');
const cors = require('cors');
const compression = require('compression');
const bodyParser = require('body-parser');
const methodOverride = require('method-override');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const path = require('path');
const config = require('./environment');

const allowedOrigins = (config.allowedOrigins && config.allowedOrigins.length > 0)
  ? config.allowedOrigins
  : [
      // 'http://localhost:3000',
      'http://localhost:5173',
      // 'http://localhost:9000',
      // 'https://vehicletag.in',
      // 'http://13.204.228.115',
      'http://localhost:3000',
      'https://vehicletag.in',
      'https://www.vehicletag.in',
      'https://app.vehicletag.in',
      'https://admin.vehicletag.in',
      // 'https://vehicletagdashboard.vercel.app'
    ];

// The server's own origin (e.g. the public scan page posting its message form to itself) is always allowed
const ownOrigins = [config.publicBaseUrl].filter(Boolean).map((u) => u.replace(/\/+$/, ''));

module.exports = function (app) {
  // Security headers
  app.use(helmet({
    contentSecurityPolicy: false,
  }));

  // CORS configuration
  app.use(cors({
    origin: function (origin, callback) {
      // allow requests with no origin like mobile apps or curl
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin) || ownOrigins.includes(origin)) {
        return callback(null, true);
      }
      // not allowed: omit CORS headers (browser blocks it) instead of crashing the request with a stack trace
      return callback(null, false);
    },
    credentials: true,
  }));

  app.use('/api/static', express.static(path.join(config.root, 'uploads')));
  app.use('/api/temp', express.static(path.join(config.root, 'temp')));
  app.use('/assets', express.static(path.join(__dirname, '../', 'public')));
  app.use(compression());
  app.use(bodyParser.urlencoded({ extended: true }));
  app.use(bodyParser.json({
    limit: '10mb',
    verify: function (req, res, buf) {
      req.rawBody = buf; // get rawBody
    }
  }));

  app.use(methodOverride());
  app.use(cookieParser());
};

