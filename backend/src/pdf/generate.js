const fs = require('fs');
const path = require('path');
const { get } = require('../db');
const { signaturePath } = require('../lib/uploads');
const { chromeArgs } = require('../config');
const { renderDocumentHtml } = require('./template');

const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

/** Embeds an image in the HTML so the PDF needs no network access. */
function imageAsDataUri(file) {
  const mime = file && IMAGE_TYPES[path.extname(file).toLowerCase()];
  if (!mime || !fs.existsSync(file)) return null;
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

/** Name, date and (if uploaded) signature image of a user, for the PDF's signature block. */
async function signatureFor(label, userId, date) {
  const user = userId ? await get('SELECT username, signature_file FROM users WHERE id = ?', [userId]) : null;
  return {
    label,
    name: user?.username || '',
    date,
    image: imageAsDataUri(signaturePath(user?.signature_file))
  };
}

async function renderDocumentPdf({ document, company, client, logoFile, signatures = [] }) {
  const html = renderDocumentHtml({ document, company, client, logoDataUri: imageAsDataUri(logoFile), signatures });

  // Loaded on first use: the browser engine is only needed for PDFs.
  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: true, args: chromeArgs });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (request) => (request.url().startsWith('data:') ? request.continue() : request.abort()));

    await page.setContent(html, { waitUntil: 'load' });
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

module.exports = { renderDocumentPdf, signatureFor, imageAsDataUri };
