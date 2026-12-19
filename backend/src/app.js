const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const config = require('./config');
const { settings } = require('./settings');
const { HttpError } = require('./lib/http');
const { securityHeaders } = require('./middleware/security');
const { get } = require('./db');

const authRoutes = require('./routes/auth');
const companyRoutes = require('./routes/companies');
const userRoutes = require('./routes/users');
const clientRoutes = require('./routes/clients');
const documentRoutes = require('./routes/documents');
const adminRoutes = require('./routes/admin');
const approvalRoutes = require('./routes/approvals');
const taskRoutes = require('./routes/tasks');
const notificationRoutes = require('./routes/notifications');
const reportRoutes = require('./routes/reports');

const VERSION = require('../package.json').version;

function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? `File is too large. The limit is ${settings().maxFileSize} MB.`
      : err.message;
    return res.status(400).json({ message });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid request body' });

  console.error(err);
  return res.status(500).json({ message: 'Something went wrong on the server' });
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(securityHeaders);
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '25mb' }));

  // Logos are public because they appear on printed documents. Attachments
  // are never served statically; see GET /api/documents/:id/file.
  app.use('/uploads/logos', express.static(config.logosDir, { dotfiles: 'deny' }));

  app.use('/api', authRoutes);
  app.use('/api/companies', companyRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/approvals', approvalRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/admin', adminRoutes);

  app.get('/api', (req, res) => res.json({ name: 'Document Management System API', version: VERSION }));

  // For uptime checks by hosting platforms; reveals nothing but up or down.
  app.get('/api/health', (req, res) => {
    get('SELECT 1 AS ok')
      .then(() => res.json({ status: 'ok' }))
      .catch(() => res.status(503).json({ status: 'unavailable' }));
  });
  app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

  if (fs.existsSync(config.frontendBuildDir)) {
    app.use(express.static(config.frontendBuildDir));
    app.get('*', (req, res) => res.sendFile(path.join(config.frontendBuildDir, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
