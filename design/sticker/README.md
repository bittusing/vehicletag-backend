# VEHICLETAG sticker artwork

`sticker.html` is the master artwork (1182 x 592 units, render at 2x = 2364 x 1184 px).
Body classes switch variants: `nfc`, `qr`. `details.html` is the annotated presentation sheet.

The backend uses `server/public/stickerTemplate/qrsticker.png` (the blank white-box variant). If the
artwork or the website address printed on it changes, re-render that variant and replace the PNG.
Keep the QR box at x=1546,y=132 (373x374 units) so the QR placement in `server/utility/qrsticker.utils.js` stays valid.
Fonts: Jost + Montserrat (Google Fonts, OFL).
