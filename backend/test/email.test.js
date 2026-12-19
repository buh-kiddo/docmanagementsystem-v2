const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { api, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

let hasNodemailer = true;
try {
  require.resolve('nodemailer');
} catch {
  hasNodemailer = false;
}

/** Minimal SMTP server that accepts every message and keeps it for inspection. */
function startFakeSmtp() {
  const messages = [];
  const server = net.createServer((socket) => {
    let inData = false;
    let buffer = '';
    let current = { to: [], data: '' };
    const reply = (line) => socket.write(`${line}\r\n`);
    reply('220 fake-smtp ready');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let index;
      while ((index = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push(current);
            current = { to: [], data: '' };
            reply('250 queued');
          } else {
            current.data += `${line}\n`;
          }
        } else if (/^(EHLO|HELO)/i.test(line)) reply('250 fake-smtp');
        else if (/^MAIL FROM/i.test(line)) reply('250 ok');
        else if (/^RCPT TO/i.test(line)) { current.to.push(line); reply('250 ok'); }
        else if (/^DATA/i.test(line)) { inData = true; reply('354 go ahead'); }
        else if (/^QUIT/i.test(line)) { reply('221 bye'); socket.end(); }
        else reply('250 ok');
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, messages })));
}

let ctx;
let smtp;
before(async () => {
  await startServer();
  ctx = await seed();
  smtp = await startFakeSmtp();
});
after(async () => {
  smtp.server.close();
  await stopServer();
});

test('without SMTP settings, emailing explains what is missing', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  const res = await api('POST', `/api/documents/${doc.id}/email`, { token: ctx.user, body: { to: 'client@example.com' } });
  assert.equal(res.status, 503);
  assert.match(res.data.message, /not set up/);
});

test('email addresses are checked', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  const res = await api('POST', `/api/documents/${doc.id}/email`, { token: ctx.user, body: { to: 'nope' } });
  assert.equal(res.status, 400);
});

test('a document is emailed with its PDF attached', { skip: !hasNodemailer && 'nodemailer is not installed' }, async () => {
  await api('PUT', '/api/admin/system-settings', {
    token: ctx.admin,
    body: { emailSettings: { smtpHost: '127.0.0.1', smtpPort: smtp.server.address().port, fromEmail: 'docs@galana.example', fromName: 'Galana' } }
  });
  const doc = (await createDocument(ctx.user, quotation())).data;
  const res = await api('POST', `/api/documents/${doc.id}/email`, {
    token: ctx.user, body: { to: 'client@example.com', cc: 'boss@example.com', message: 'Please find our quotation attached.' }
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));

  const message = smtp.messages.at(-1);
  assert.equal(message.to.length, 2);
  assert.match(message.data, /Please find our quotation attached/);
  assert.match(message.data, new RegExp(`filename=${doc.document_number}\\.pdf`));

  const log = (await api('GET', `/api/documents/${doc.id}/emails`, { token: ctx.user })).data;
  assert.equal(log[0].status, 'sent');

  const testEmail = await api('POST', '/api/admin/test-email', { token: ctx.admin, body: { to: 'admin@example.com' } });
  assert.equal(testEmail.status, 200);
});
