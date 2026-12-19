#!/usr/bin/env node
/**
 * Imports data from the old PHP/MySQL system (an export from phpMyAdmin or
 * mysqldump) into a SQLite database of this system.
 *
 *   node scripts/import-legacy.js <export.sql> [--db data/legacy-test.db] [--password Test1234] [--dry-run]
 *
 * By default it writes to a separate database (data/legacy-test.db) so your
 * real data is untouched. Run the app on it with DB_PATH=./data/legacy-test.db.
 */
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const args = { file: null, db: 'data/legacy-test.db', password: null, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--db') args.db = argv[(i += 1)];
    else if (arg === '--password') args.password = argv[(i += 1)];
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (!args.file) args.file = arg;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.file) {
    console.log('Usage: node scripts/import-legacy.js <export.sql> [--db data/legacy-test.db] [--password NewPass123] [--dry-run]');
    process.exit(args.file ? 0 : 1);
  }

  // Must be set before the database module is loaded.
  process.env.DB_PATH = path.resolve(args.db);

  const { parseDump } = require('../src/importer/sqlDump');
  const { planImport, writeImport } = require('../src/importer/legacyImport');
  const config = require('../src/config');
  const { initDatabase } = require('../src/db');
  const { loadSettings } = require('../src/settings');
  const { ensureAdminAccount } = require('../src/bootstrap');

  const tables = parseDump(fs.readFileSync(args.file, 'utf8'));
  console.log(`Read ${Object.keys(tables).length} tables: ${Object.entries(tables).map(([t, rows]) => `${t} (${rows.length})`).join(', ')}`);

  const plan = planImport(tables, { password: args.password });
  console.log(`\nTo import: ${plan.companies.length} companies, ${plan.users.length} users, ${plan.clients.length} clients, ` +
    `${plan.documents.length} documents, ${plan.items.length} line items`);

  if (!args.dryRun) {
    config.ensureDirectories();
    await initDatabase();
    await loadSettings();
    await ensureAdminAccount();
    await writeImport(plan);
    console.log(`Imported into ${process.env.DB_PATH}`);
  } else {
    console.log('Dry run: nothing was written.');
  }

  if (plan.warnings.length) {
    console.log(`\nNotes (${plan.warnings.length}):`);
    [...new Set(plan.warnings)].forEach((w) => console.log(`  - ${w}`));
  }
}

main().catch((error) => {
  console.error(`Import failed: ${error.message}`);
  process.exit(1);
});
