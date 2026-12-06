'use strict';

/**
 * Printable stickers.
 *   GET /v1/tags/:shortCode/sticker.png   public – the VEHICLETAG sticker with this tag's QR + ID
 *   GET /v1/tags/:shortCode/qr.png        public – plain QR
 *   GET /v1/admin/tags/export?batchName=  tags:read – ZIP of sticker PNGs (+ tags.csv) or CSV only (&format=csv)
 */
const express = require('express');
const { ZipArchive } = require('archiver');
const authService = require('../auth/auth.service');
const VehicleTag = require('./models/vehicleTag.model');
const config = require('../../config/environment');
const { renderSticker, renderQrOnly } = require('../../utility/qrsticker.utils');

const router = express.Router();
const base = '/v1';
const scanUrl = (code) => `${(config.publicBaseUrl || '').replace(/\/$/, '')}/r/${code}`;
const CODE_RE = /^[a-z0-9]{6,16}$/;

router.get(base + '/tags/:shortCode/sticker.png', async (req, res) => {
  try {
    const code = String(req.params.shortCode || '').toLowerCase();
    if (!CODE_RE.test(code)) return res.status(404).end();
    const tag = await VehicleTag.findOne({ shortCode: code }).select('shortCode nfc').lean();
    if (!tag) return res.status(404).end();
    const png = await renderSticker({ shortCode: code, targetUrl: scanUrl(code), nfc: tag.nfc });
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    if (req.query.download) res.set('Content-Disposition', `attachment; filename="VEHICLETAG-${code}.png"`);
    return res.send(png);
  } catch (e) {
    return res.status(500).end();
  }
});

router.get(base + '/tags/:shortCode/qr.png', async (req, res) => {
  try {
    const code = String(req.params.shortCode || '').toLowerCase();
    if (!CODE_RE.test(code)) return res.status(404).end();
    const tag = await VehicleTag.findOne({ shortCode: code }).select('shortCode').lean();
    if (!tag) return res.status(404).end();
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    return res.send(await renderQrOnly(scanUrl(code)));
  } catch (e) {
    return res.status(500).end();
  }
});

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

router.get(base + '/admin/tags/export', authService.isAuthenticated({ permission: 'tags:read' }), async (req, res) => {
  try {
    const { batchName, status, format = 'zip' } = req.query;
    if (!batchName && !status) return responseHandler.error(res, new Error('batchName or status is required'), 'Choose a batch to export', 400);
    const q = {};
    if (batchName) q.batchName = batchName;
    if (status) q.status = status;
    const tags = await VehicleTag.find(q).sort({ createdAt: 1, _id: 1 }).populate('assignedTo', 'name').lean();
    if (!tags.length) return responseHandler.error(res, new Error('No tags found'), 'No tags found for this selection', 404);
    if (tags.length > 5000) return responseHandler.error(res, new Error('Too many tags'), 'Export up to 5000 tags at a time', 400);

    const rows = [['No', 'Tag ID (print this)', 'Status', 'Batch', 'Scan link', 'Assigned to', 'Created', 'NFC']]
      .concat(tags.map((t, i) => [i + 1, t.shortCode.toUpperCase(), t.status, t.batchName || '', scanUrl(t.shortCode), t.assignedTo?.name || '', new Date(t.createdAt).toISOString(), t.nfc ? 'Yes' : 'No']));
    const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const safe = String(batchName || status).replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40);

    if (format === 'csv') {
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="VEHICLETAG-${safe}.csv"` });
      return res.send(csv);
    }

    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="VEHICLETAG-stickers-${safe}.zip"` });
    const zip = new ZipArchive({ zlib: { level: 1 } });
    zip.on('error', () => res.end());
    zip.pipe(res);
    zip.append(csv, { name: 'tags.csv' });
    for (let i = 0; i < tags.length; i++) {
      const png = await renderSticker({ shortCode: tags[i].shortCode, targetUrl: scanUrl(tags[i].shortCode), nfc: tags[i].nfc });
      zip.append(png, { name: `${String(i + 1).padStart(4, '0')}-${tags[i].shortCode.toUpperCase()}.png` });
    }
    return zip.finalize();
  } catch (e) {
    if (!res.headersSent) return responseHandler.error(res, e, e.message || 'Export failed', 400);
    return res.end();
  }
});

module.exports = router;
