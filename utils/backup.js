const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

async function createDatabaseBackup(trigger = 'manual') {
  try {
    if (mongoose.connection.readyState !== 1) return null;

    const backupDir = process.env.BACKUP_DIR
      ? path.resolve(process.env.BACKUP_DIR)
      : path.join(__dirname, '..', 'backups');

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

module.exports = { createDatabaseBackup };
