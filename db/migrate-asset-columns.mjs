import pg from 'pg';
const { Client } = pg;

const client = new Client({ connectionString: 'postgresql://postgres:KSVapps501@db.ksvca.com:3501/ksv_db_dev' });
await client.connect();

try {
  const res = await client.query(`
    ALTER TABLE party.client_asset_t
      ADD COLUMN IF NOT EXISTS purchase_from VARCHAR(50),
      ADD COLUMN IF NOT EXISTS gstn VARCHAR(15)
  `);
  console.log('Done:', res.command);

  // Verify
  const cols = await client.query(`
    SELECT column_name, data_type, character_maximum_length
    FROM information_schema.columns
    WHERE table_schema = 'party' AND table_name = 'client_asset_t'
      AND column_name IN ('purchase_from', 'gstn')
    ORDER BY column_name
  `);
  console.log('Columns added:');
  cols.rows.forEach(r => console.log(' -', r.column_name, r.data_type, r.character_maximum_length ?? ''));
} finally {
  await client.end();
}
