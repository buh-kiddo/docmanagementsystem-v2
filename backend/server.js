const config = require('./src/config');
const { initDatabase } = require('./src/db');
const { loadSettings } = require('./src/settings');
const { ensureAdminAccount } = require('./src/bootstrap');
const { createApp } = require('./src/app');

async function start({ port = config.port } = {}) {
  config.ensureDirectories();
  await initDatabase();
  await loadSettings();
  await ensureAdminAccount();

  const app = createApp();
  return new Promise((resolve) => {
    const server = app.listen(port, () => resolve(server));
  });
}

if (require.main === module) {
  start()
    .then((server) => console.log(`Server running on http://localhost:${server.address().port}`))
    .catch((error) => {
      console.error('Server failed to start:', error);
      process.exit(1);
    });
}

module.exports = { start };
