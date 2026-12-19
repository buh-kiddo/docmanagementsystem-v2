const { v4: uuidv4 } = require('uuid');
const { all, run } = require('../db');
const { settings } = require('../settings');
const { placeholders } = require('./values');
const { sendMail, isEmailConfigured } = require('./mailer');

/**
 * Notifies each user once (the actor is skipped). Also emails them when
 * email notifications are switched on and the user has an address.
 */
async function notify(userIds, { type, message, documentId = null, taskId = null, actorId = null }) {
  const recipients = [...new Set(userIds.filter((id) => id && id !== actorId))];
  if (recipients.length === 0) return;

  for (const userId of recipients) {
    await run(
      'INSERT INTO notifications (id, user_id, type, message, document_id, task_id) VALUES (?, ?, ?, ?, ?, ?)',
      [uuidv4(), userId, type, message, documentId, taskId]
    );
  }

  if (!settings().emailSettings?.notifyByEmail || !isEmailConfigured()) return;

  const users = await all(
    `SELECT email FROM users WHERE status = 'active' AND email IS NOT NULL AND email != '' AND id IN (${placeholders(recipients)})`,
    recipients
  );
  for (const { email } of users) {
    sendMail({ to: email, subject: message, text: `${message}\n\nOpen the Document Management System to see the details.` })
      .catch((error) => console.error(`Notification email to ${email} failed:`, error.message));
  }
}

/** Active managers of a company, for messages that go to "the managers". */
const companyManagers = async (companyId) =>
  (await all("SELECT id FROM users WHERE company_id = ? AND role = 'manager' AND status = 'active'", [companyId]))
    .map((u) => u.id);

module.exports = { notify, companyManagers };
