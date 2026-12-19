const os = require('os');
const path = require('path');
const fs = require('fs');
const assert = require('node:assert/strict');

// Each test file runs in its own process with a throw-away database and uploads folder.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-test-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'test.db'),
  UPLOADS_DIR: path.join(tmp, 'uploads'),
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'AdminPass123',
  JWT_SECRET: 'test-secret-'.padEnd(48, 'x')
});

const { start } = require('../server');
const { closeDatabase } = require('../src/db');

let server;
let baseUrl;

async function startServer() {
  server = await start({ port: 0 });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

async function stopServer() {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await closeDatabase();
  try {
    // Windows can hold a file for a moment after it is closed, so retry briefly.
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (err) {
    // A leftover temp folder is not a test failure; the OS clears its temp folder.
    console.warn(`Could not remove ${tmp}: ${err.code}`);
  }
}

async function api(method, url, { token, body, form } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${url}`, { method, headers, body: payload });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const data = isJson ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}

async function login(username, password) {
  const res = await api('POST', '/api/login', { body: { username, password } });
  assert.equal(res.status, 200, `login ${username}: ${JSON.stringify(res.data)}`);
  return res.data.token;
}

function formData(fields, file) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  if (file) form.append(file.field, new Blob([file.content]), file.name);
  return form;
}

/** Admin, two companies and their staff: the setup most tests need. */
async function seed() {
  const admin = await login('admin', 'AdminPass123');

  const createCompany = async (name, settings) => {
    const res = await api('POST', '/api/companies', { token: admin, form: formData({ name, settings: settings || {} }) });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return res.data;
  };
  const createUser = async (username, role, companyId) => {
    const res = await api('POST', '/api/users', {
      token: admin, body: { username, password: 'Password123', role, companyId }
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return res.data;
  };

  const galana = await createCompany('Galana Test', { currency: 'KES', taxPin: 'p051234567x' });
  const ecoflow = await createCompany('Eco-Flow Test');
  const users = {
    manager: await createUser('mary', 'manager', galana.id),
    user: await createUser('john', 'user', galana.id),
    outsider: await createUser('otto', 'manager', ecoflow.id)
  };

  return {
    admin,
    galana,
    ecoflow,
    users,
    manager: await login('mary', 'Password123'),
    user: await login('john', 'Password123'),
    outsider: await login('otto', 'Password123')
  };
}

const quotation = (overrides = {}) => ({
  title: 'Lighting quote',
  type: 'Quotation',
  items: [{ description: 'Chandelier', quantity: 2, unit_price: 1000, tax_rate: 16, discount_rate: 10 }],
  ...overrides
});

async function createDocument(token, fields, file) {
  return api('POST', '/api/documents', { token, form: formData(fields, file) });
}

module.exports = { api, login, formData, seed, startServer, stopServer, quotation, createDocument };
