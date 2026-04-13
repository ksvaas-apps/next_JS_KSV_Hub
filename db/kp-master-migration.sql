-- =============================================================================
-- KP Master Migration: Shared Key Person (True Reuse)
-- =============================================================================
-- GOAL:
--   Extract the personal identity of a Key Person into a new party.kp_master_t
--   table so that one real person can be linked to multiple clients without
--   duplicating their data.
--
-- AFTER MIGRATION:
--   party.kp_master_t       → one row per real person (identity, docs, address)
--   common.location_t       → KP address via ref_table='kp_master_t'
--   common.attachment_t     → KP docs via ref_table='kp_master_t'
--   party.key_person_t      → becomes junction/link: client ↔ kp_master
--                             (personal columns KEPT for safety, drop later)
--
-- DEDUPLICATION RULES:
--   1. Match by PAN (non-null, trimmed) — highest confidence
--   2. Match by Aadhar (non-null, trimmed) — second
--   3. Match by lower(name) + dob — fallback
--   4. No match → individual master row (unmatchable KPs)
--   Oldest key_per_id always becomes the "source of truth" for personal data.
--
-- RUN ORDER: Steps 0–11 in sequence inside a transaction.
-- After Step 9 (verification), review & fix manually before Steps 10–11.
-- =============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 0: BACKUP — run BEFORE BEGIN so backups persist even on ROLLBACK
--
--   Three tables are modified by this migration:
--     • party.key_person_t   → ADD COLUMN kp_master_id, ALTER NOT NULL
--     • common.location_t    → UPDATE + DELETE rows where ref_table='key_person_t'
--     • common.attachment_t  → UPDATE rows where ref_table='key_person_t'
--
--   All backup tables are stored in a dedicated schema: migration_bkp
--   Created outside the transaction so they survive a ROLLBACK.
--   To restore: see RESTORE FROM BACKUP section at the bottom.
--   To drop backups when satisfied: DROP SCHEMA migration_bkp CASCADE;
-- ─────────────────────────────────────────────────────────────────────────────

-- Create dedicated backup schema
CREATE SCHEMA IF NOT EXISTS migration_bkp;
COMMENT ON SCHEMA migration_bkp IS
  'Backup tables created before kp_master_t migration (2026-04-12). Safe to drop after migration is confirmed stable.';

-- Backup: party.key_person_t (full copy)
CREATE TABLE migration_bkp.key_person_t AS
  SELECT * FROM party.key_person_t;

-- Backup: common.location_t — only KP-related rows (ref_table='key_person_t')
CREATE TABLE migration_bkp.location_t_kp AS
  SELECT * FROM common.location_t
  WHERE ref_table = 'key_person_t';

-- Backup: common.attachment_t — only KP-related rows (ref_table='key_person_t')
CREATE TABLE migration_bkp.attachment_t_kp AS
  SELECT * FROM common.attachment_t
  WHERE ref_table = 'key_person_t';

-- Verify backup counts before proceeding:
-- SELECT 'key_person_t'    AS tbl, COUNT(*) FROM migration_bkp.key_person_t
-- UNION ALL
-- SELECT 'location_t_kp',          COUNT(*) FROM migration_bkp.location_t_kp
-- UNION ALL
-- SELECT 'attachment_t_kp',        COUNT(*) FROM migration_bkp.attachment_t_kp;

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 1: Create kp_master_t
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS party.kp_master_t (
  kp_master_id       SERIAL        PRIMARY KEY,
  name               VARCHAR(255),
  father_name        VARCHAR(255),
  dob                DATE,
  gender             VARCHAR(20),
  aadhar             VARCHAR(15),   -- stored as text (leading zeros safe)
  pan                VARCHAR(10),   -- wider than 10 to handle dirty source data; clean up after migration
  pan_name           VARCHAR(255),
  ct_no              VARCHAR(20),
  ct_email           VARCHAR(255),
  created_by         INTEGER       NOT NULL DEFAULT -1,
  creation_date      TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_updated_by    INTEGER,
  last_updated_date  TIMESTAMPTZ
);

COMMENT ON TABLE party.kp_master_t IS
  'One row per real person. Personal identity shared across all client links.';

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 2: Populate kp_master_t — one row per unique real person
--
--   We group by PAN first (best identifier), then Aadhar.
--   For KPs with neither, each becomes its own master row.
--   The oldest key_per_id per group supplies the personal data.
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO party.kp_master_t
  (name, father_name, dob, gender, aadhar, pan, pan_name, ct_no, ct_email,
   created_by, creation_date)
SELECT
  name, father_name, dob, gender,
  aadhar::text,           -- cast bigint → text
  pan, pan_name, ct_no, ct_email,
  COALESCE(created_by, -1), COALESCE(creation_date, CURRENT_TIMESTAMP)
FROM (
  SELECT DISTINCT ON (grp_key)
    name, father_name, dob, gender, aadhar, pan, pan_name, ct_no, ct_email,
    created_by, creation_date,
    CASE
      WHEN NULLIF(trim(pan), '')    IS NOT NULL THEN 'pan:'  || upper(trim(pan))
      WHEN aadhar                  IS NOT NULL THEN 'aad:'  || aadhar::text
      ELSE                                          'id:'   || key_per_id::text
    END AS grp_key
  FROM party.key_person_t
  ORDER BY grp_key, key_per_id ASC   -- oldest row wins
) sub;

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 3: Add kp_master_id FK column to key_person_t (nullable for now)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE party.key_person_t
  ADD COLUMN IF NOT EXISTS kp_master_id INTEGER
    REFERENCES party.kp_master_t(kp_master_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 4: Map each key_person_t row → its kp_master_t row
--   Pass 1: Match by PAN
--   Pass 2: Match by Aadhar (for rows not yet mapped)
--   Pass 3: Match by name + dob (for rows not yet mapped)
--   Pass 4: Any remaining unmatched rows get individual master rows (safety net)
-- ─────────────────────────────────────────────────────────────────────────────

-- Pass 1: PAN
UPDATE party.key_person_t kp
SET kp_master_id = m.kp_master_id
FROM party.kp_master_t m
WHERE kp.kp_master_id IS NULL
  AND NULLIF(trim(kp.pan), '') IS NOT NULL
  AND upper(trim(kp.pan)) = upper(trim(m.pan));

-- Pass 2: Aadhar
UPDATE party.key_person_t kp
SET kp_master_id = m.kp_master_id
FROM party.kp_master_t m
WHERE kp.kp_master_id IS NULL
  AND kp.aadhar IS NOT NULL
  AND kp.aadhar = m.aadhar::bigint;

-- Pass 3: name + dob
UPDATE party.key_person_t kp
SET kp_master_id = m.kp_master_id
FROM party.kp_master_t m
WHERE kp.kp_master_id IS NULL
  AND kp.dob IS NOT NULL
  AND kp.dob = m.dob
  AND lower(trim(kp.name)) = lower(trim(m.name));

-- Pass 4: safety net — insert an individual master for any still-unmapped row
-- (These are KPs with no PAN, no Aadhar, and no name+dob match)
INSERT INTO party.kp_master_t
  (name, father_name, dob, gender, aadhar, pan, pan_name, ct_no, ct_email,
   created_by, creation_date)
SELECT
  name, father_name, dob, gender,
  aadhar::text, pan, pan_name, ct_no, ct_email,
  COALESCE(created_by, -1), COALESCE(creation_date, CURRENT_TIMESTAMP)
FROM party.key_person_t
WHERE kp_master_id IS NULL;

-- Now assign those newly-created master rows
UPDATE party.key_person_t kp
SET kp_master_id = m.kp_master_id
FROM party.kp_master_t m
WHERE kp.kp_master_id IS NULL
  AND lower(trim(kp.name)) = lower(trim(m.name))
  AND (kp.dob = m.dob OR (kp.dob IS NULL AND m.dob IS NULL));

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 5: Re-point KP addresses in common.location_t to kp_master_t
--
--   KP addresses are already stored in common.location_t with
--   ref_table='key_person_t' and ref_id=key_per_id.
--   We only need to UPDATE ref_table → 'kp_master_t' and ref_id → kp_master_id.
--
--   When multiple key_person_t rows share the same kp_master_id (same person,
--   different clients), we keep ONLY the oldest address and delete the rest
--   to avoid duplicate location rows for the same master.
-- ─────────────────────────────────────────────────────────────────────────────

-- 5a. Update the canonical (oldest) address row per kp_master_id
UPDATE common.location_t loc
SET
  ref_table = 'kp_master_t',
  ref_id    = kp.kp_master_id
FROM party.key_person_t kp
WHERE loc.ref_table = 'key_person_t'
  AND loc.ref_id    = kp.key_per_id
  AND kp.kp_master_id IS NOT NULL
  -- Only update the address from the oldest key_per_id for this master
  AND kp.key_per_id = (
    SELECT MIN(k2.key_per_id)
    FROM party.key_person_t k2
    WHERE k2.kp_master_id = kp.kp_master_id
  );

-- 5b. Delete duplicate address rows that still point to secondary key_per_ids
--   (same person, different client — now redundant since master row covers them)
DELETE FROM common.location_t
WHERE ref_table = 'key_person_t'
  AND ref_id IN (
    SELECT kp.key_per_id
    FROM party.key_person_t kp
    WHERE kp.kp_master_id IS NOT NULL
      -- Not the oldest — already handled by 5a above
      AND kp.key_per_id != (
        SELECT MIN(k2.key_per_id)
        FROM party.key_person_t k2
        WHERE k2.kp_master_id = kp.kp_master_id
      )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 6: Migrate attachments from ref_table='key_person_t'  →  'kp_master_t'
--
--   Per kp_master_id, keep only ONE attachment per attachment_type_id
--   (most recent wins — highest attachment_id).
--   Duplicate attachments (same type, different client's KP row) are left
--   untouched with their old ref_id; only the canonical one per type is moved.
-- ─────────────────────────────────────────────────────────────────────────────

-- First: identify the canonical attachment per (kp_master_id, type)
-- This is the newest attachment_id among all key_per_ids that share a master.
--
-- We update ref_table + ref_id to point to kp_master_t on those canonical rows.
UPDATE common.attachment_t att
SET
  ref_table = 'kp_master_t',
  ref_id    = kp.kp_master_id
FROM party.key_person_t kp
WHERE att.ref_table = 'key_person_t'
  AND att.ref_id    = kp.key_per_id
  AND kp.kp_master_id IS NOT NULL
  -- Only update the LATEST attachment per (master, type) to avoid duplicates
  AND att.attachment_id = (
    SELECT MAX(a2.attachment_id)
    FROM common.attachment_t a2
    JOIN party.key_person_t k2 ON k2.key_per_id = a2.ref_id
    WHERE a2.ref_table = 'key_person_t'
      AND k2.kp_master_id = kp.kp_master_id
      AND a2.attachment_type_id = att.attachment_type_id
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 7: Enforce kp_master_id NOT NULL on key_person_t
-- ─────────────────────────────────────────────────────────────────────────────

-- First, verify Step 4 caught everything (should return 0 rows):
-- SELECT key_per_id, name, pan, aadhar FROM party.key_person_t WHERE kp_master_id IS NULL;

ALTER TABLE party.key_person_t
  ALTER COLUMN kp_master_id SET NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 8: Add useful index for lookup queries
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_kp_master_pan    ON party.kp_master_t (upper(pan))    WHERE pan    IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_kp_master_aadhar ON party.kp_master_t (aadhar)         WHERE aadhar IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_key_person_master ON party.key_person_t (kp_master_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 9: VERIFICATION QUERIES — run these BEFORE committing
--
--   Uncomment and run each to validate migration quality.
-- ─────────────────────────────────────────────────────────────────────────────

-- 9a. Any unmapped KP rows? (should be 0 after Step 4+7)
-- SELECT key_per_id, name, pan, aadhar FROM party.key_person_t WHERE kp_master_id IS NULL;

-- 9b. KP master rows shared across multiple clients (the whole point!)
-- SELECT kp_master_id, name, pan, aadhar, COUNT(*) AS client_count
-- FROM party.key_person_t
-- GROUP BY kp_master_id, name, pan, aadhar
-- HAVING COUNT(*) > 1
-- ORDER BY client_count DESC;

-- 9c. Addresses migrated — should match count of distinct KP masters that had addresses
-- SELECT COUNT(*) FROM common.location_t WHERE ref_table = 'kp_master_t';

-- 9d. Attachments migrated — check counts by type
-- SELECT attachment_type_id, COUNT(*)
-- FROM common.attachment_t
-- WHERE ref_table = 'kp_master_t'
-- GROUP BY attachment_type_id;

-- 9e. Orphaned attachments still pointing to old key_person_t KP rows
--   (These are the "duplicate" documents from secondary clients — safe to review)
-- SELECT att.attachment_id, att.ref_id, kp.name, kp.kp_master_id
-- FROM common.attachment_t att
-- JOIN party.key_person_t kp ON kp.key_per_id = att.ref_id
-- WHERE att.ref_table = 'key_person_t';

-- 9f. Duplicate PANs in master (should be 0)
-- SELECT pan, COUNT(*) FROM party.kp_master_t WHERE pan IS NOT NULL GROUP BY pan HAVING COUNT(*) > 1;

-- 9g. Duplicate Aadhars in master (should be 0)
-- SELECT aadhar, COUNT(*) FROM party.kp_master_t WHERE aadhar IS NOT NULL GROUP BY aadhar HAVING COUNT(*) > 1;

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 10: Add UNIQUE constraints on master identity columns (optional but recommended)
-- Only run AFTER Step 9 confirms no duplicates.
-- ─────────────────────────────────────────────────────────────────────────────

-- ALTER TABLE party.kp_master_t ADD CONSTRAINT uq_kp_master_pan    UNIQUE (pan)    WHERE pan    IS NOT NULL;
-- ALTER TABLE party.kp_master_t ADD CONSTRAINT uq_kp_master_aadhar UNIQUE (aadhar) WHERE aadhar IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- STEP 11: OPTIONAL CLEANUP — Drop personal columns from key_person_t
--
--   DO NOT run until the application is fully updated to use kp_master_t.
--   Kept as comments intentionally.
-- ─────────────────────────────────────────────────────────────────────────────

-- ALTER TABLE party.key_person_t
--   DROP COLUMN name,
--   DROP COLUMN father_name,
--   DROP COLUMN dob,
--   DROP COLUMN gender,
--   DROP COLUMN aadhar,
--   DROP COLUMN pan,
--   DROP COLUMN pan_name,
--   DROP COLUMN ct_no,
--   DROP COLUMN ct_email;

-- No separate kp_address_t table to drop — addresses were already in common.location_t.

-- ─────────────────────────────────────────────────────────────────────────────
-- Commit (or ROLLBACK if any step above failed)
-- ─────────────────────────────────────────────────────────────────────────────
COMMIT;

-- ─────────────────────────────────────────────────────────────────────────────
-- RESTORE FROM BACKUP (run only if something went wrong AFTER commit)
--
--   The transaction protects Steps 1–11 inside BEGIN/COMMIT.
--   If you need to undo after committing, use these restore scripts:
-- ─────────────────────────────────────────────────────────────────────────────

-- Restore party.key_person_t
-- DELETE FROM party.key_person_t;
-- INSERT INTO party.key_person_t SELECT * FROM migration_bkp.key_person_t;

-- Restore common.location_t KP rows
-- (update rows that were changed back to ref_table='key_person_t')
-- UPDATE common.location_t loc
-- SET ref_table = bkp.ref_table, ref_id = bkp.ref_id
-- FROM migration_bkp.location_t_kp bkp
-- WHERE loc.address_id = bkp.address_id;
-- -- Re-insert any rows that were deleted in Step 5b:
-- INSERT INTO common.location_t
--   SELECT * FROM migration_bkp.location_t_kp
--   WHERE address_id NOT IN (SELECT address_id FROM common.location_t);

-- Restore common.attachment_t KP rows
-- UPDATE common.attachment_t att
-- SET ref_table = bkp.ref_table, ref_id = bkp.ref_id
-- FROM migration_bkp.attachment_t_kp bkp
-- WHERE att.attachment_id = bkp.attachment_id;

-- Drop kp_master_t and revert key_person_t column
-- ALTER TABLE party.key_person_t DROP COLUMN IF EXISTS kp_master_id;
-- DROP TABLE IF EXISTS party.kp_master_t;

-- ─────────────────────────────────────────────────────────────────────────────
-- DROP BACKUPS — only after migration is confirmed stable in production
--   Single command drops the entire backup schema and all tables inside it.
-- ─────────────────────────────────────────────────────────────────────────────
-- DROP SCHEMA migration_bkp CASCADE;

-- =============================================================================
-- POST-MIGRATION: Hasura Actions Required
-- =============================================================================
--
-- 1. Track new table:
--      party.kp_master_t
--
-- 2. Add relationships on kp_master_t:
--      Array  fk_kp_links     → party.key_person_t  (kp_master_id)
--      Array  fk_kp_address   → common.location_t   (ref_table='kp_master_t', ref_id)
--      Array  fk_kp_docs      → common.attachment_t (ref_table='kp_master_t', ref_id)
--
-- 3. Add relationship on key_person_t:
--      Object fk_kp_master    → party.kp_master_t   (kp_master_id)
--
-- 4. Update permissions on kp_master_t (mirror key_person_t permissions).
--
-- 5. No new tables for addresses — common.location_t rows are re-pointed in Step 5.
-- =============================================================================

SELECT * from party.kp_master_t