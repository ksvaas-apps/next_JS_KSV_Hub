-- =============================================================================
-- Process Verification & Audit Trail Tables  (schema: sysadmin)
-- =============================================================================
-- Generic multi-level verification system usable across any process:
--   - GST Invoice verification   (ref_table = 'inv_processing.invoice_t')
--   - Bank Statement verification (ref_table = 'fins.statement_t')
--   - Any future process          (just use a new ref_table value)
--
-- Run ONCE against your PostgreSQL database.
-- =============================================================================


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. VERIFICATION CONFIG
--    Defines how many levels each process requires, and the label for each level.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sysadmin.proc_verification_config_t (
  ref_table          VARCHAR(255) PRIMARY KEY,
  required_levels    SMALLINT     NOT NULL DEFAULT 2,
  level_labels       JSONB        NOT NULL DEFAULT '{}',
  -- e.g. {"1": "Data Verified", "2": "Final Approval"}
  active_flag        BOOLEAN      NOT NULL DEFAULT TRUE,
  created_by         INTEGER      NOT NULL DEFAULT -1,
  created_date       TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

COMMENT ON TABLE sysadmin.proc_verification_config_t IS
  'Configuration for multi-level verification per process/table. '
  'required_levels = how many levels must be completed before is_processed = true.';

-- Seed initial configs
INSERT INTO sysadmin.proc_verification_config_t
  (ref_table, required_levels, level_labels)
VALUES
  (
    'inv_processing.invoice_t',
    2,
    '{"1": "Data Verified", "2": "Final Approval"}'
  ),
  (
    'fins.statement_t',
    2,
    '{"1": "Statement Check", "2": "Reconciliation Approval"}'
  )
ON CONFLICT (ref_table) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. VERIFICATION LOG
--    One row per (process record, level) — records who completed each level.
--    UNIQUE constraint ensures a level can only be completed once per record.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sysadmin.proc_verification_t (
  verification_id    SERIAL       PRIMARY KEY,
  ref_table          VARCHAR(255) NOT NULL,
  ref_id             TEXT         NOT NULL,
  verification_level SMALLINT     NOT NULL,  -- 1, 2, 3 ...
  verified_by        INTEGER      NOT NULL,  -- FK to sysadmin user id
  verified_at        TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  remarks            TEXT,
  active_flag        BOOLEAN      NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_proc_verification UNIQUE (ref_table, ref_id, verification_level)
);

CREATE INDEX IF NOT EXISTS idx_proc_verification_ref
  ON sysadmin.proc_verification_t (ref_table, ref_id);

COMMENT ON TABLE sysadmin.proc_verification_t IS
  'Tracks who completed each verification level for any process record. '
  'verified_by references the sysadmin user id.';


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. AUDIT TRAIL
--    One row per changed field, per save/submit action.
--    Captures old value, new value, who changed it, and at which level.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sysadmin.proc_audit_t (
  audit_id           SERIAL       PRIMARY KEY,
  ref_table          VARCHAR(255) NOT NULL,
  ref_id             INTEGER      NOT NULL,
  verification_level SMALLINT     NOT NULL,  -- level active when change was made
  field_name         VARCHAR(255) NOT NULL,
  old_value          TEXT,
  new_value          TEXT,
  changed_by         INTEGER      NOT NULL,  -- FK to sysadmin user id
  changed_at         TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  active_flag        BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_proc_audit_ref
  ON sysadmin.proc_audit_t (ref_table, ref_id);

CREATE INDEX IF NOT EXISTS idx_proc_audit_changed_by
  ON sysadmin.proc_audit_t (changed_by);

COMMENT ON TABLE sysadmin.proc_audit_t IS
  'Field-level audit trail for any process record. '
  'Records every field change with before/after values, who changed it, and at which verification level.';


-- ─────────────────────────────────────────────────────────────────────────────
-- 4. ALTER PROCESS TABLES
--    Add current_verification_level to each process table.
--    0 = not yet verified, 1 = L1 done, 2 = fully approved, etc.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE inv_processing.invoice_t
  ADD COLUMN IF NOT EXISTS current_verification_level SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE fins.statement_t
  ADD COLUMN IF NOT EXISTS current_verification_level SMALLINT NOT NULL DEFAULT 0;


-- ─────────────────────────────────────────────────────────────────────────────
-- 5. BACKFILL
--    Invoices already marked is_processed = true get level = required_levels (2).
-- ─────────────────────────────────────────────────────────────────────────────

-- Invoices already approved get level = 2
UPDATE inv_processing.invoice_t
  SET current_verification_level = 2
WHERE is_processed = TRUE
  AND current_verification_level = 0;

-- Bank statements already processed get level = 2
-- (adjust the is_processed column name if different in fins.statement_t)
UPDATE fins.statement_t
  SET current_verification_level = 2
WHERE is_processed = TRUE
  AND current_verification_level = 0;


-- ─────────────────────────────────────────────────────────────────────────────
-- SUMMARY
-- ─────────────────────────────────────────────────────────────────────────────
--
--  sysadmin.proc_verification_config_t  — how many levels per process
--  sysadmin.proc_verification_t         — who verified each level
--  sysadmin.proc_audit_t                — field-by-field change log
--
--  ref_table values to use in code:
--    inv_processing.invoice_t   — GST Invoices
--    fins.statement_t           — Bank Statements
--
--  Workflow (example: 2-level GST invoice):
--
--    current_verification_level = 0  →  Edit form  →  "Submit for Data Verification"
--      writes: proc_audit_t (changed fields) + proc_verification_t (level 1)
--      updates: current_verification_level = 1
--
--    current_verification_level = 1  →  Edit form  →  "Submit for Final Approval"
--      writes: proc_audit_t (changed fields) + proc_verification_t (level 2)
--      updates: current_verification_level = 2, is_processed = true
--
--    current_verification_level = 2  →  View-only card (no editing)
--
--  To add a 3rd level later: update proc_verification_config_t.required_levels = 3
--  and add a label — zero schema changes needed.
--
-- =============================================================================
