import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { ROOT_DIR } from '../src/config.js';
import { dbConfig } from '../src/db.js';

async function main() {
  const schemaPath = path.join(ROOT_DIR, 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  const conn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.changeUser({ database: dbConfig.database });
    await conn.query(sql);

    // Idempotent column upgrades for existing databases
    const [colRows] = await conn.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'design_refs' AND COLUMN_NAME = 'attachments'`,
      [dbConfig.database]
    );
    if (!colRows[0]?.cnt) {
      await conn.query(`ALTER TABLE design_refs ADD COLUMN attachments JSON NULL AFTER screenshot_image`);
      console.log('[migrate] Added design_refs.attachments JSON column.');
    }

    const [projGalRows] = await conn.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'gallery'`,
      [dbConfig.database]
    );
    if (!projGalRows[0]?.cnt) {
      await conn.query(`ALTER TABLE projects ADD COLUMN gallery JSON NULL AFTER cover_image`);
      console.log('[migrate] Added projects.gallery JSON column.');
    }

    const [techStackRows] = await conn.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'site_profile' AND COLUMN_NAME = 'tech_stack'`,
      [dbConfig.database]
    );
    if (!techStackRows[0]?.cnt) {
      await conn.query(`ALTER TABLE site_profile ADD COLUMN tech_stack JSON NULL AFTER experiences`);
      console.log('[migrate] Added site_profile.tech_stack JSON column.');
    }

    const [achRows] = await conn.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'site_profile' AND COLUMN_NAME = 'achievements'`,
      [dbConfig.database]
    );
    if (!achRows[0]?.cnt) {
      await conn.query(`ALTER TABLE site_profile ADD COLUMN achievements JSON NULL AFTER tech_stack`);
      console.log('[migrate] Added site_profile.achievements JSON column.');
    }

    const [swProjColRows] = await conn.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'spec_workspaces' AND COLUMN_NAME = 'project_id'`,
      [dbConfig.database]
    );
    if (!swProjColRows[0]?.cnt) {
      await conn.query(
        `ALTER TABLE spec_workspaces
           ADD COLUMN project_id BIGINT UNSIGNED NULL AFTER id,
           ADD INDEX idx_spec_workspaces_project (project_id),
           ADD CONSTRAINT fk_sw_project FOREIGN KEY (project_id) REFERENCES spec_projects(id) ON DELETE SET NULL`
      );
      console.log('[migrate] Added spec_workspaces.project_id FK column.');
    }

    console.log(`[migrate] MySQL database '${dbConfig.database}' and schema applied successfully.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[migrate] Failed:', err);
  process.exitCode = 1;
});
