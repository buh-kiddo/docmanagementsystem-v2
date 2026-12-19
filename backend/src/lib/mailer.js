const { settings } = require('../settings');
const { HttpError } = require('./http');

const isEmailConfigured = () => {
  const { smtpHost, fromEmail } = settings().emailSettings || {};
  return Boolean(smtpHost && fromEmail);
};

/**
 * Sends one email through the SMTP server in the system settings.
 * Port 465 uses TLS from the start; other ports upgrade with STARTTLS when offered.
 */
async function sendMail({ to, cc, subject, text, attachments }) {
  if (!isEmailConfigured()) {
    throw new HttpError(503, 'Email is not set up yet. An admin can add the SMTP details under System settings.');
  }
  // Loaded on first use so the server still starts where email is never configured.
  const nodemailer = require('nodemailer');
  const email = settings().emailSettings;
  const port = Number(email.smtpPort) || 587;

  const transport = nodemailer.createTransport({
    host: email.smtpHost,
    port,
    secure: port === 465,
    auth: email.smtpUser ? { user: email.smtpUser, pass: email.smtpPassword } : undefined,
    connectionTimeout: 15000
  });

  return transport.sendMail({
    from: email.fromName ? { name: email.fromName, address: email.fromEmail } : email.fromEmail,
    to,
    cc: cc || undefined,
    subject,
    text,
    attachments
  });
}

module.exports = { sendMail, isEmailConfigured };
