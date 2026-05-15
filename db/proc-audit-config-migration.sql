-- =============================================================================
-- Proc Audit Field Config Table + Change Log Table + RBAC
-- Date     : 2026-05-14
-- Depends  : rbac-migration.sql already applied
-- Safe to  : re-run (all statements are idempotent)
-- =============================================================================
--
-- Purpose:
--   Allow admins to select any application Form (sysadmin.form_t) and configure
--   which fields on that form should be tracked for changes.
--   When a tracked field changes, the system writes a row to proc_audit_log_t
--   capturing: form, record id, field, old value, new value, who, when.
--
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. proc_audit_field_config_t
--    One row per (form, field) — defines what to track.
--    form_id  → sysadmin.form_t   (which page/form)
--    field_name → the field identifier used in code (e.g. "amount", "status")
--    display_label → human-readable label shown in the audit viewer
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sysadmin.proc_audit_field_config_t (
  field_config_id   SERIAL        PRIMARY KEY,
  form_id           INTEGER,
  field_name        VARCHAR(255)  NOT NULL,
  display_label     VARCHAR(255)  NOT NULL,
  sort_order        INTEGER       NOT NULL DEFAULT 0,
  active_flag       BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by        INTEGER,
  created_date      TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_updated_by   INTEGER,
  last_updated_date TIMESTAMPTZ
);

-- Migrate old schema: drop ref_table, ensure form_id column and constraints exist
ALTER TABLE sysadmin.proc_audit_field_config_t
  DROP COLUMN IF EXISTS ref_table;

ALTER TABLE sysadmin.proc_audit_field_config_t
  ADD COLUMN IF NOT EXISTS form_id INTEGER;

DO $col$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proc_audit_field_config_t_form_id_fkey'
      AND conrelid = 'sysadmin.proc_audit_field_config_t'::regclass
  ) THEN
    ALTER TABLE sysadmin.proc_audit_field_config_t
      ADD CONSTRAINT proc_audit_field_config_t_form_id_fkey
      FOREIGN KEY (form_id) REFERENCES sysadmin.form_t(form_id);
  END IF;
END $col$;

DO $nn$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'sysadmin'
      AND table_name   = 'proc_audit_field_config_t'
      AND column_name  = 'form_id'
      AND is_nullable  = 'YES'
  ) THEN
    ALTER TABLE sysadmin.proc_audit_field_config_t
      ALTER COLUMN form_id SET NOT NULL;
  END IF;
END $nn$;

DO $uq$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_proc_audit_field'
      AND conrelid = 'sysadmin.proc_audit_field_config_t'::regclass
  ) THEN
    ALTER TABLE sysadmin.proc_audit_field_config_t
      ADD CONSTRAINT uq_proc_audit_field UNIQUE (form_id, field_name);
  END IF;
END $uq$;

COMMENT ON TABLE sysadmin.proc_audit_field_config_t IS
  'Configures which fields are tracked per application form in the change log. '
  'form_id references sysadmin.form_t.';

CREATE INDEX IF NOT EXISTS idx_proc_audit_field_config_form
  ON sysadmin.proc_audit_field_config_t (form_id);

-- ---------------------------------------------------------------------------
-- 2. proc_audit_log_t
--    One row per changed field per save action.
--    Captures who changed what, from what value, to what value, and when.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sysadmin.proc_audit_log_t (
  log_id            BIGSERIAL     PRIMARY KEY,
  form_id           INTEGER,
  record_id         VARCHAR(255),
  field_name        VARCHAR(255),
  old_value         TEXT,
  new_value         TEXT,
  changed_by        INTEGER,
  changed_at        TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  session_ref       VARCHAR(255),
  active_flag       BOOLEAN       NOT NULL DEFAULT TRUE
);

-- Ensure all required columns exist (idempotent for re-runs)
ALTER TABLE sysadmin.proc_audit_log_t
  ADD COLUMN IF NOT EXISTS form_id     INTEGER,
  ADD COLUMN IF NOT EXISTS record_id   VARCHAR(255),
  ADD COLUMN IF NOT EXISTS field_name  VARCHAR(255),
  ADD COLUMN IF NOT EXISTS changed_by  INTEGER;

DO $log_fk$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proc_audit_log_t_form_id_fkey'
      AND conrelid = 'sysadmin.proc_audit_log_t'::regclass
  ) THEN
    ALTER TABLE sysadmin.proc_audit_log_t
      ADD CONSTRAINT proc_audit_log_t_form_id_fkey
      FOREIGN KEY (form_id) REFERENCES sysadmin.form_t(form_id);
  END IF;
END $log_fk$;

COMMENT ON TABLE sysadmin.proc_audit_log_t IS
  'Change log for audited fields. Each row records one field change: '
  'old value → new value, who made it, and when. '
  'form_id + record_id identify the edited record. '
  'changed_by references sysadmin.user_t.user_id.';

CREATE INDEX IF NOT EXISTS idx_proc_audit_log_form_rec
  ON sysadmin.proc_audit_log_t (form_id, record_id);

CREATE INDEX IF NOT EXISTS idx_proc_audit_log_changed_by
  ON sysadmin.proc_audit_log_t (changed_by);

CREATE INDEX IF NOT EXISTS idx_proc_audit_log_changed_at
  ON sysadmin.proc_audit_log_t (changed_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Add ref_table column to form_t (maps a form to its underlying DB table
--    so the audit-config UI can offer a column-name dropdown instead of
--    free-text entry when adding fields to track).
-- ---------------------------------------------------------------------------

ALTER TABLE sysadmin.form_t
  ADD COLUMN IF NOT EXISTS ref_table VARCHAR(255);

COMMENT ON COLUMN sysadmin.form_t.ref_table IS
  'Optional schema-qualified DB table (schema.table_name) that this form '
  'primarily operates on. Used by the proc-audit-config page to populate '
  'a column dropdown for field_name selection.';

-- ---------------------------------------------------------------------------
-- 4. Register the config page itself in sysadmin.form_t
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.form_t
  (form_name,             form_route,                   form_desc,                                              form_menu,  menu_order,  removed_flag,  added_date)
VALUES
  ('Proc Audit Config',   '/admin/proc-audit-config',   'Configure pages and fields for process audit logging', 'Admin',    95,          false,         NOW())
ON CONFLICT (form_route) DO UPDATE
  SET form_name    = EXCLUDED.form_name,
      form_desc    = EXCLUDED.form_desc,
      form_menu    = EXCLUDED.form_menu,
      menu_order   = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- 5. Helper function (idempotent, re-created safely)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION sysadmin._insert_grant(
    p_role_value   TEXT,
    p_form_route   TEXT,
    p_perm_level   TEXT
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_role_id  INTEGER;
    v_form_id  INTEGER;
BEGIN
    SELECT lov_id INTO v_role_id
    FROM   common.lov_t
    WHERE  field_name  = 'Role'
      AND  value       = p_role_value
      AND  active_flag = true
    LIMIT 1;

    IF v_role_id IS NULL THEN
        RAISE NOTICE 'Skipping grant: role "%" not found in common.lov_t', p_role_value;
        RETURN;
    END IF;

    SELECT form_id INTO v_form_id
    FROM   sysadmin.form_t
    WHERE  form_route = p_form_route
    LIMIT 1;

    IF v_form_id IS NULL THEN
        RAISE NOTICE 'Skipping grant: form route "%" not found in sysadmin.form_t', p_form_route;
        RETURN;
    END IF;

    INSERT INTO sysadmin.access_ctrl_mtrx_t
        (role_id, form_id, perm_level, active_flag, start_date, creation_date)
    VALUES
        (v_role_id, v_form_id, p_perm_level, true, CURRENT_DATE, NOW())
    ON CONFLICT DO NOTHING;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Access grants — Admin and CA only (system configuration page)
-- ---------------------------------------------------------------------------

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Admin', '/admin/proc-audit-config', 'admin');
    PERFORM sysadmin._insert_grant('CA',    '/admin/proc-audit-config', 'admin');
END $$;

COMMIT;
