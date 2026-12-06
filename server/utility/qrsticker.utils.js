'use strict';

const fs = require('fs/promises');
const path = require('path');
const QRCode = require('qrcode');
const sharp = require('sharp');
const config = require('../config/environment');
const { uploadFileToS3 } = require('./s3Upload');

const DEFAULT_MARGIN = 1;
const DEFAULT_SCALE = 8;
const DEFAULT_DARK_COLOR = '#000000ff';
const DEFAULT_LIGHT_COLOR = '#ffffffff';

// Sticker template: 2364 x 1184 px (print size at 2x). The white QR box is at x=1546,y=132 (746 x 748).
const STICKER_TEMPLATE_PATH = path.join(config.root, 'server', 'public', 'stickerTemplate', 'qrsticker.png');
const ID_FONT_PATH = path.join(config.root, 'server', 'public', 'fonts', 'Jost.ttf');
const QR_POSITION = { x: 1648, y: 180, size: 542 };
const ID_CENTER = { x: 1919, y: 808 };

const ensureDirectory = async (dirPath) => {
  await fs.mkdir(dirPath, { recursive: true });
};

const generateQrBuffer = async (content) => {
  const options = config.qr || {};
  const margin = Number.isFinite(options.margin) ? options.margin : DEFAULT_MARGIN;
  const scale = Number.isFinite(options.scale) ? options.scale : DEFAULT_SCALE;
  const darkColor = options.darkColor || DEFAULT_DARK_COLOR;
  const lightColor = options.lightColor || DEFAULT_LIGHT_COLOR;

  return QRCode.toBuffer(content, {
    type: 'png',
    errorCorrectionLevel: 'H',
    margin,
    scale,
    color: {
      dark: darkColor,
      light: lightColor,
    },
  });
};

const saveLocal = async (buffer, fileName, subfolder = 'qr') => {
  const baseUploadsDir = path.join(config.root, 'uploads');
  const targetDir = path.join(baseUploadsDir, subfolder);
  await ensureDirectory(targetDir);
  await fs.writeFile(path.join(targetDir, fileName), buffer);

  const defaultAssetBase = `${(config.publicBaseUrl || '').replace(/\/$/, '')}/api/static`;
  const assetBase = (config.qr && config.qr.assetBaseUrl) || defaultAssetBase;
  return `${assetBase.replace(/\/$/, '')}/${subfolder}/${fileName}`;
};

const saveToS3 = async (buffer, fileName, subfolder = 'qr') => {
  return uploadFileToS3(
    {
      buffer,
      mimetype: 'image/png',
      originalname: fileName,
    },
    subfolder
  );
};

const persistQr = async (buffer, fileName, subfolder = 'qr') => {
  const storage = (config.qr && config.qr.storage) || (config.S3_BUCKET ? 's3' : 'local');

  if (storage === 's3') {
    try {
      return await saveToS3(buffer, fileName, subfolder);
    } catch (error) {
      console.error('Failed to upload to S3, falling back to local storage', error);
    }
  }

  return saveLocal(buffer, fileName, subfolder);
};

const STICKER_NFC_TEMPLATE_PATH = path.join(config.root, 'server', 'public', 'stickerTemplate', 'qrsticker-nfc.png');
const templateCache = {};
const loadTemplate = async (nfc) => {
  const key = nfc ? 'nfc' : 'plain';
  if (!templateCache[key]) templateCache[key] = await fs.readFile(nfc ? STICKER_NFC_TEMPLATE_PATH : STICKER_TEMPLATE_PATH);
  return templateCache[key];
};

const idLabel = async (shortCode) => {
  try {
    const img = await sharp({
      text: {
        text: `<span foreground="#111111" font_weight="600" letter_spacing="5000">ID  ${String(shortCode).toUpperCase()}</span>`,
        font: 'Jost 40',
        fontfile: ID_FONT_PATH,
        rgba: true,
        dpi: 72,
      },
    }).png().toBuffer({ resolveWithObject: true });
    return img;
  } catch (e) {
    return null; // sticker still prints fine without the ID line
  }
};

/**
 * Render the printable VEHICLETAG sticker (template + QR + tag ID) as a PNG buffer.
 * No files are stored: stickers are rendered on request, so a batch of thousands is just database rows.
 */
const renderSticker = async ({ shortCode, targetUrl, nfc = false }) => {
  if (!shortCode || !targetUrl) throw new Error('shortCode and targetUrl are required');
  // integer pixel per module keeps the QR crisp and reliably scannable
  const modules = QRCode.create(targetUrl, { errorCorrectionLevel: 'H' }).modules.size;
  const scale = Math.max(4, Math.floor(QR_POSITION.size / modules));
  const qr = await QRCode.toBuffer(targetUrl, {
    type: 'png', errorCorrectionLevel: 'H', margin: 0, scale,
    color: { dark: '#000000ff', light: '#ffffffff' },
  });
  const qrSize = modules * scale;
  const qrResized = qr;
  const qrLeft = QR_POSITION.x + Math.floor((QR_POSITION.size - qrSize) / 2);
  const qrTop = QR_POSITION.y + Math.floor((QR_POSITION.size - qrSize) / 2);
  const layers = [{ input: qrResized, left: qrLeft, top: qrTop }];
  const label = await idLabel(shortCode);
  if (label) {
    layers.push({
      input: label.data,
      left: Math.round(ID_CENTER.x - label.info.width / 2),
      top: Math.round(ID_CENTER.y - label.info.height / 2),
    });
  }
  return sharp(await loadTemplate(!!nfc)).composite(layers).png({ compressionLevel: 3 }).toBuffer();
};

const renderQrOnly = (targetUrl) => generateQrBuffer(targetUrl);

const publicBase = () => (config.publicBaseUrl || '').replace(/\/$/, '');
const stickerUrlFor = (shortCode) => `${publicBase()}/api/v1/tags/${shortCode}/sticker.png`;
const qrUrlFor = (shortCode) => `${publicBase()}/api/v1/tags/${shortCode}/qr.png`;

/** Kept for existing callers: returns the (dynamic) image URLs for a tag. Nothing is written to disk or S3. */
const generateQrImage = async ({ shortCode, targetUrl }) => {
  if (!shortCode) throw new Error('shortCode is required to generate QR');
  if (!targetUrl) throw new Error('targetUrl is required to generate QR');
  return { qrUrl: qrUrlFor(shortCode), stickerUrl: stickerUrlFor(shortCode), fileName: `sticker-${shortCode}.png` };
};

module.exports = {
  generateQrImage,
  renderSticker,
  renderQrOnly,
  stickerUrlFor,
  qrUrlFor,
};

