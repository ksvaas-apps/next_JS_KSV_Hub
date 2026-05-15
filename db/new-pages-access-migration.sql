-- =============================================================================
-- Migration: Register 10 new pages and grant access to Admin & CA
-- Date     : 2026-05-12
-- Depends  : rbac-migration.sql must have been run first
--            (sysadmin._insert_grant function must exist)
-- Run in   : a single transaction
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- STEP 0 — Ensure the helper grant function exists
--   (Re-creates it idempotently in case rbac-migration.sql was not run)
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
-- STEP 1 — Register the 10 new form routes in sysadmin.form_t
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.form_t
  (form_name,                    form_route,                          form_desc,                                         form_menu,  menu_order, removed_flag, added_date)
VALUES
  -- Finance
  ('Processing Status',          '/finance/processing-status',        'Bank statement upload & processing pipeline',     'Finance',  8,  false, NOW()),
  ('Billing & Fees',             '/finance/billing',                  'Billable task and time tracking per client',      'Finance',  9,  false, NOW()),

  -- GST
  ('Filing Tracker',             '/gst/filing-tracker',               'GSTR-1, 2A, 2B and 3B filing status per period', 'GST',      6,  false, NOW()),

  -- Task
  ('Deadlines',                  '/task/deadlines',                   'Upcoming and overdue task deadline tracker',      'Task',     2,  false, NOW()),

  -- Client
  ('Communication Log',          '/client/communication-log',         'Client emails, calls and WhatsApp history',       'Client',   4,  false, NOW()),
  ('Document Checklist',         '/client/document-checklist',        'Client registrations, documents and services',    'Client',   5,  false, NOW()),

  -- HR
  ('Attendance & Leave',         '/hr/attendance',                    'Employee leave requests and approval register',   'HR',       2,  false, NOW()),

  -- Admin
  ('Permission Matrix',          '/admin/permission-matrix',          'Role and form permission matrix viewer',          'Admin',    5,  false, NOW()),
  ('Audit Log',                  '/admin/audit-log',                  'System activity and API call history',            'Admin',    6,  false, NOW()),
  ('Workload Report',            '/admin/workload',                   'Open tasks, overdue items and time per employee', 'Admin',    7,  false, NOW())

ON CONFLICT (form_route) DO UPDATE
  SET form_name   = EXCLUDED.form_name,
      form_desc   = EXCLUDED.form_desc,
      form_menu   = EXCLUDED.form_menu,
      menu_order  = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- STEP 2 — Grant 'admin' access to the Admin role for all 10 new pages
-- ---------------------------------------------------------------------------

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Admin', '/finance/processing-status',  'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/billing',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/filing-tracker',         'admin');
    PERFORM sysadmin._insert_grant('Admin', '/task/deadlines',             'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/communication-log',   'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/document-checklist',  'admin');
    PERFORM sysadmin._insert_grant('Admin', '/hr/attendance',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/permission-matrix',    'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/audit-log',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/workload',             'admin');
END $$;

-- ---------------------------------------------------------------------------
-- STEP 3 — Grant 'admin' access to the CA role for all 10 new pages
-- ---------------------------------------------------------------------------

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('CA', '/finance/processing-status',  'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/billing',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/filing-tracker',         'admin');
    PERFORM sysadmin._insert_grant('CA', '/task/deadlines',             'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/communication-log',   'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/document-checklist',  'admin');
    PERFORM sysadmin._insert_grant('CA', '/hr/attendance',              'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/permission-matrix',    'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/audit-log',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/workload',             'admin');
END $$;

COMMIT;
