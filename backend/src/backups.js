const fs = require('fs');
const path = require('path');
const { run } = require('./db');
const { backupsDir } = require('./config');
const { settings } = require('./settings');

// dms-YYYYMMDD-HHMMSS.db, with -2, -3... when several are made in the same second.
const BACKUP_NAME = /^dms-(\d{8}-\d{6})(?:-(\d+))?\.db$/;
const CHECK_INTERVAL_MS = 15 * 60 * 1000;

const stamp = (date = new Date()) => date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

const sortKey = (name) => {
  const [, when, count] = name.match(BACKUP_NAME);
  return `${when}-${String(count || 1).padStart(4, '0')}`;
};

/** Database backups, newest first. */
function listBackups() {
  if (!fs.existsSync(backupsDir)) return [];
  return fs.readdirSync(backupsDir)
    .filter((name) => BACKUP_NAME.test(name))
    .map((name) => {
      const stats = fs.statSync(path.join(backupsDir, name));
      return { name, size: stats.size, createdAt: stats.mtime.toISOString() };
    })
    .sort((a, b) => sortKey(b.name).localeCompare(sortKey(a.name)));
}

/** Keeps the newest `keep` backups and deletes the rest. */
function pruneBackups(keep) {
  for (const backup of listBackups().slice(keep)) {
    fs.unlinkSync(path.join(backupsDir, backup.name));
  }
}

/**
 * Copies the whole database into data/backups with VACUUM INTO, which gives
 * a consistent copy while the app keeps running.
 */
async function createBackup() {
  fs.mkdirSync(backupsDir, { recursive: true });
  const base = `dms-${stamp()}`;
  let name = `${base}.db`;
  for (let n = 2; fs.existsSync(path.join(backupsDir, name)); n += 1) name = `${base}-${n}.db`;
  const file = path.join(backupsDir, name);
  await run('VACUUM INTO ?', [file]);
  pruneBackups(settings().autoBackup?.keep || 14);
  return listBackups().find((b) => b.name === name);
}

/** Full path of a backup, or null when the name is not one of ours. */
const backupPath = (name) => (BACKUP_NAME.test(name) && fs.existsSync(path.join(backupsDir, name)) ? path.join(backupsDir, name) : null);

/** Takes a backup whenever the newest one is older than the configured interval. */
function startBackupSchedule() {
  const check = async () => {
    const { enabled, intervalHours } = settings().autoBackup || {};
    if (!enabled) return;
    const latest = listBackups()[0];
    const age = latest ? Date.now() - new Date(latest.createdAt).getTime() : Infinity;
    if (age < intervalHours * 3600 * 1000) return;
    try {
      const backup = await createBackup();
      console.log(`Automatic backup saved: ${backup.name}`);
    } catch (error) {
      console.error('Automatic backup failed:', error.message);
    }
  };

  const timer = setInterval(check, CHECK_INTERVAL_MS);
  timer.unref();
  setTimeout(check, 30 * 1000).unref();
  return timer;
}

module.exports = { createBackup, listBackups, backupPath, startBackupSchedule };
