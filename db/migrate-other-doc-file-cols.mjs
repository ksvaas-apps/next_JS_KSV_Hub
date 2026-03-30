import pg from 'pg';
const { Client } = pg;
const c = new Client({ connectionString: 'postgresql://postgres:KSVapps501@db.ksvca.com:3501/ksv_db_dev' });
await c.connect();
console.log('Adding file columns to party.other_document_t ...');
await c.query(`
  ALTER TABLE party.other_document_t
    ADD COLUMN IF NOT EXISTS attach_path  VARCHAR(500),
    ADD COLUMN IF NOT EXISTS attach_url   VARCHAR(1000),
    ADD COLUMN IF NOT EXISTS attach_bkt   VARCHAR(100);
`);
console.log('Done.');
await c.end();
