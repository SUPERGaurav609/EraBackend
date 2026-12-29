const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const CONFIG_PATH = path.join(__dirname, '..', 'backup-config.json');

function getBackupDir() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      if (cfg.backupDir && cfg.backupDir.trim()) {
        return path.resolve(cfg.backupDir.trim());
      }
    }
  } catch {
    // ignore
  }
  return process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : path.join(__dirname, '..', 'backups');
}

function setBackupDir(dirPath) {
  const clean = String(dirPath || '').trim();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify({ backupDir: clean }, null, 2), 'utf8');
  return getBackupDir();
}

function listBackups() {
  const dir = getBackupDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('era-backup-') && f.endsWith('.json'))
    .sort()
    .reverse()
    .slice(0, 20);
}

async function createDatabaseBackup(trigger = 'manual') {
  try {
    if (mongoose.connection.readyState !== 1) return null;

    const backupDir = getBackupDir();
    fs.mkdirSync(backupDir, { recursive: true });

    const collections = await mongoose.connection.db.listCollections().toArray();
    const dump = {
      timestamp: new Date().toISOString(),
      trigger,
      database: mongoose.connection.name,
      collections: {}
    };

    for (const col of collections) {
      dump.collections[col.name] = await mongoose.connection.db
        .collection(col.name)
        .find({})
        .toArray();
    }

    const safeTime = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `era-backup-${trigger}-${safeTime}.json`;
    const filePath = path.join(backupDir, fileName);

    fs.writeFileSync(filePath, JSON.stringify(dump, null, 2), 'utf8');
    return filePath;
  } catch (err) {
    console.error('Database backup failed:', err.message);
    return null;
  }
}

module.exports = { createDatabaseBackup, getBackupDir, setBackupDir, listBackups };
