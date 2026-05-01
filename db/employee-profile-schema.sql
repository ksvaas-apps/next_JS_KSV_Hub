-- =============================================================================
-- Employee Profile Management - Schema & RBAC
-- Creates: hr.emp_change_request_t (approval workflow for employee self-edits)
-- Adds:    'Family' contact type to Employee Contact Type LOV
-- Registers: /hr/employee-profile form
-- Grants:  Admin/CA → 'admin' (direct save); all other roles → 'edit' (approval)
-- Safe to re-run (idempotent).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Add 'Family' contact type if not present
-- ---------------------------------------------------------------------------
INSERT INTO common.lov_t (field_name, value, active_flag, creation_date, created_by)
VALUES ('Employee Contact Type', 'Family', true, NOW(), 1)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Employee profile change-request table
--    Stores pending edits submitted by employees before admin/CA approval.
--    Also used as an audit log once approved/rejected.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hr.emp_change_request_t (
    request_id        SERIAL PRIMARY KEY,
    employee_id       INTEGER      NOT NULL REFERENCES hr.employee_t(employee_id),
    section           VARCHAR(20)  NOT NULL CHECK (section IN ('profile','contact','address','qualification')),
    action            VARCHAR(10)  NOT NULL CHECK (action IN ('upsert','delete')),
    ref_id            INTEGER,                     -- NULL for new records, existing PK for updates/deletes
    change_data       JSONB        NOT NULL,        -- proposed field values
    status            VARCHAR(10)  NOT NULL DEFAULT 'pending'
                                   CHECK (status IN ('pending','approved','rejected')),
    requested_by      INTEGER      NOT NULL,
    requested_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    reviewed_by       INTEGER,
    reviewed_at       TIMESTAMPTZ,
    reviewer_remarks  TEXT,
    created_by        INTEGER,
    creation_date     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_updated_by   INTEGER,
    last_updated_date TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_change_req_emp_id  ON hr.emp_change_request_t (employee_id);
CREATE INDEX IF NOT EXISTS idx_emp_change_req_status  ON hr.emp_change_request_t (status);
CREATE INDEX IF NOT EXISTS idx_emp_change_req_req_by  ON hr.emp_change_request_t (requested_by);

-- ---------------------------------------------------------------------------
-- 3. Register the form
-- ---------------------------------------------------------------------------
INSERT INTO sysadmin.form_t
  (form_name, form_route, form_desc, form_menu, menu_order, removed_flag, added_date)
VALUES
  ('Employee Profile', '/hr/employee-profile',
   'View and edit employee profile data; employee edits require admin/CA approval',
   'HR', 1, false, NOW())
ON CONFLICT (form_route) DO UPDATE
  SET form_name  = EXCLUDED.form_name,
      form_desc  = EXCLUDED.form_desc,
      form_menu  = EXCLUDED.form_menu,
      menu_order = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- 4. Helper: insert grant by role value
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sysadmin._emp_profile_grant(p_role_value TEXT, p_perm_level TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_role_id INTEGER;
    v_form_id INTEGER;
BEGIN
    SELECT lov_id INTO v_role_id
    FROM   common.lov_t
    WHERE  field_name = 'Role' AND value = p_role_value AND active_flag = true
    LIMIT  1;
    IF v_role_id IS NULL THEN
        RAISE NOTICE 'Skipping: role "%" not found', p_role_value;
        RETURN;
    END IF;

    SELECT form_id INTO v_form_id
    FROM   sysadmin.form_t
    WHERE  form_route = '/hr/employee-profile'
    LIMIT  1;
    IF v_form_id IS NULL THEN
        RAISE NOTICE 'Skipping: form /hr/employee-profile not found';
        RETURN;
    END IF;

    INSERT INTO sysadmin.access_ctrl_mtrx_t
        (role_id, form_id, perm_level, active_flag, start_date, creation_date)
    VALUES (v_role_id, v_form_id, p_perm_level, true, CURRENT_DATE, NOW())
    ON CONFLICT DO NOTHING;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Access grants
--    Admin / CA  → 'admin'  (direct save, can approve/reject requests)
--    All others  → 'edit'   (can submit change requests, view own profile)
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._emp_profile_grant('Admin',                'admin');
    PERFORM sysadmin._emp_profile_grant('CA',                   'admin');
    PERFORM sysadmin._emp_profile_grant('Audit Manager',        'edit');
    PERFORM sysadmin._emp_profile_grant('Team Lead',            'edit');
    PERFORM sysadmin._emp_profile_grant('Audit Executive',      'edit');
    PERFORM sysadmin._emp_profile_grant('Artcle Assitent',      'edit');
    PERFORM sysadmin._emp_profile_grant('Data Entry',           'edit');
    PERFORM sysadmin._emp_profile_grant('Developer',            'edit');
    PERFORM sysadmin._emp_profile_grant('App Designer',         'edit');
    PERFORM sysadmin._emp_profile_grant('Email Admin',          'edit');
    PERFORM sysadmin._emp_profile_grant('Relationship Manager', 'edit');
END $$;

-- ---------------------------------------------------------------------------
-- 6. Cleanup helper
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS sysadmin._emp_profile_grant(TEXT, TEXT);

-- ---------------------------------------------------------------------------
-- 7. Verify
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM   sysadmin.access_ctrl_mtrx_t acm
    JOIN   sysadmin.form_t ft ON ft.form_id = acm.form_id
    WHERE  ft.form_route = '/hr/employee-profile'
      AND  acm.active_flag = true;
    RAISE NOTICE '=== /hr/employee-profile grants inserted: % rows ===', v_count;
END $$;

COMMIT;
