const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { logosDir, filesDir, signaturesDir, uploadsDir } = require('../config');
const { settings } = require('../settings');
const { badRequest } = require('./http');

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

/** Random, filesystem-safe name that keeps a readable hint of the original. */
function storedName(originalName = 'file') {
  const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '');
  const stem = path.basename(originalName, path.extname(originalName))
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'file';
  return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${stem}${ext}`;
}

function uploader(directory, field, allowedExtensions) {
  return (req, res, next) => {
    const allowed = allowedExtensions();
    multer({
      storage: multer.diskStorage({
        destination: directory,
        filename: (_req, file, cb) => cb(null, storedName(file.originalname))
      }),
      limits: { fileSize: settings().maxFileSize * 1024 * 1024, files: 1 },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (allowed.includes(ext)) cb(null, true);
        else cb(badRequest(`${ext || 'Files without an extension'} not allowed. Allowed: ${allowed.join(', ')}`));
      }
    }).single(field)(req, res, next);
  };
}

const uploadLogo = uploader(logosDir, 'logo', () => IMAGE_EXTENSIONS);
const uploadSignature = uploader(signaturesDir, 'signature', () => IMAGE_EXTENSIONS);
const uploadAttachment = uploader(filesDir, 'file', () => settings().allowedFileTypes);

/** Deletes a stored upload. Paths outside the uploads folder are ignored. */
function removeUpload(filePath) {
  if (!filePath) return;
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(uploadsDir) + path.sep)) return;
  fs.unlink(resolved, () => {});
}

const logoPath = (logo) => (logo ? path.join(logosDir, path.basename(logo)) : null);
const signaturePath = (file) => (file ? path.join(signaturesDir, path.basename(file)) : null);

module.exports = { uploadLogo, uploadAttachment, uploadSignature, removeUpload, logoPath, signaturePath };
