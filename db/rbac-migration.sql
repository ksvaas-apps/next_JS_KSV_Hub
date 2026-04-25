-- =============================================================================
-- RBAC Migration: Role-Based Access Control
-- Date     : 2026-04-23
-- Depends  : existing sysadmin.form_t, sysadmin.access_ctrl_mtrx_t,
--            hr.emp_role_map_t, common.lov_t (field_name = 'Role')
-- Run in   : a single transaction so any failure rolls everything back
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- STEP 1 — Add perm_level to access_ctrl_mtrx_t
--   'view'  : can see the page/form, all inputs are read-only
--   'edit'  : can modify and submit data
--   'admin' : edit + can manage settings / approve actions on that page
-- ---------------------------------------------------------------------------

ALTER TABLE sysadmin.access_ctrl_mtrx_t
  ADD COLUMN IF NOT EXISTS perm_level VARCHAR(10)
    NOT NULL DEFAULT 'view'
    CHECK (perm_level IN ('view', 'edit', 'admin'));

COMMENT ON COLUMN sysadmin.access_ctrl_mtrx_t.perm_level
  IS 'Permission level granted to the role on the form: view | edit | admin';

-- ---------------------------------------------------------------------------
-- STEP 2 — Add form_route to form_t
--   This is the canonical URL path used by the Next.js app to look up
--   permissions, e.g. "/finance/stmt-import".
--   Unique so we can upsert by route without needing to know form_id.
-- ---------------------------------------------------------------------------

ALTER TABLE sysadmin.form_t
  ADD COLUMN IF NOT EXISTS form_route VARCHAR(100) UNIQUE;

COMMENT ON COLUMN sysadmin.form_t.form_route
  IS 'Next.js route path used as lookup key, e.g. /finance/stmt-import';

-- ---------------------------------------------------------------------------
-- STEP 3 — Seed form_t with all current application pages
--   ON CONFLICT (form_route) DO UPDATE ensures idempotency — safe to re-run.
--   menu_order drives the order in navigation within each form_menu group.
-- ---------------------------------------------------------------------------

-- Advance the PK sequence past any existing rows to prevent duplicate key errors
-- (safe to run even on a fresh table — COALESCE handles the empty-table case)
SELECT setval(
  pg_get_serial_sequence('sysadmin.form_t', 'form_id'),
  COALESCE((SELECT MAX(form_id) FROM sysadmin.form_t), 0) + 1,
  false   -- false = next INSERT gets this value, not this value + 1
);

INSERT INTO sysadmin.form_t
  (form_name,                    form_route,                          form_desc,                                form_menu,       menu_order, removed_flag, added_date)
VALUES
  -- Overview
  ('Dashboard',                  '/dashboard',                        'Main overview dashboard',               'Overview',      1,  false, NOW()),

  -- Finance
  ('Fin Institutions',           '/finance/institutions',             'Financial institution master data',     'Finance',       1,  false, NOW()),
  ('Fin Accounts',               '/finance/accounts',                 'Financial accounts management',         'Finance',       2,  false, NOW()),
  ('Statement Import',           '/finance/stmt-import',              'Import bank statements',                'Finance',       3,  false, NOW()),
  ('Statement Error Mgmt',       '/finance/stmt-errors',              'Manage statement import errors',        'Finance',       4,  false, NOW()),
  ('Statement Validation',       '/finance/stmt-validation',          'Validate imported statements',          'Finance',       5,  false, NOW()),
  ('Loan Repayment Error Mgmt',  '/finance/rpmt-errors',              'Manage loan repayment errors',          'Finance',       6,  false, NOW()),
  ('Loan Repayment Validation',  '/finance/rpmt-validation',          'Validate loan repayments',              'Finance',       7,  false, NOW()),

  -- GST
  ('GST Invoices',               '/gst/invoices',                     'GST invoice management',                'GST',           1,  false, NOW()),
  ('GST Verification',           '/gst/verification',                 'Verify GST filings',                    'GST',           2,  false, NOW()),
  ('GST Reconciliation',         '/gst/reconciliation',               'GST reconciliation',                    'GST',           3,  false, NOW()),
  ('Credit Ledger',              '/gst/credit-ledger',                'GST credit ledger',                     'GST',           4,  false, NOW()),
  ('Pending Documents',          '/gst/pending-documents',            'GST pending document follow-up tracker', 'GST',          5,  false, NOW()),

  -- Task
  ('Task',                       '/task',                             'Task management',                       'Task',          1,  false, NOW()),

  -- Client
  ('Client Management',          '/client/client-management',         'Manage client master data',             'Client',        1,  false, NOW()),
  ('Client Assignment',          '/client/client-assignment',         'Assign clients to employees',           'Client',        2,  false, NOW()),
  ('Client Requirements',        '/client/requirements',              'Client service requirements',           'Client',        3,  false, NOW()),

  -- Admin
  ('Signup Approvals',           '/admin/signup-approvals',           'Approve new user signups',              'Admin',         1,  false, NOW()),
  ('LOV Management',             '/admin/lov-management',             'Manage list-of-values',                 'Admin',         2,  false, NOW()),
  ('View Report',                '/admin/view-report',                'System activity report',                'Admin',         3,  false, NOW()),
  ('Employee Deactivation',      '/admin/employee-deactivation',      'End-date and deactivate employee accounts', 'Admin',     4,  false, NOW()),

  -- Communication
  ('Mail Dashboard',             '/communication/mails',              'View and manage all emails',            'Communication', 1,  false, NOW()),
  ('Unassigned Mails',           '/communication/unassigned-mails',   'Assign incoming emails to staff',       'Communication', 2,  false, NOW()),
  ('Call Dashboard',             '/communication/calls',              'View and manage call logs',             'Communication', 3,  false, NOW()),

  -- Utilities
  ('XML Converter',              '/utilities/xml-converter',          'Convert data to GST XML format',        'Utilities',     1,  false, NOW()),
  ('Trade Name Extractor',       '/utilities/trade-name-extractor',   'Extract trade names from documents',    'Utilities',     2,  false, NOW())

ON CONFLICT (form_route) DO UPDATE
  SET form_name   = EXCLUDED.form_name,
      form_desc   = EXCLUDED.form_desc,
      form_menu   = EXCLUDED.form_menu,
      menu_order  = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- STEP 4 — Helper view: resolve user → roles → form permissions in one query
--   The app uses this via GraphQL to load a user's full permission set.
--   Drop-and-replace pattern so it can be re-run safely.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW sysadmin.user_permissions_v AS
SELECT
    ut.user_id,
    ut.employee_id,
    ft.form_id,
    ft.form_route,
    ft.form_name,
    ft.form_menu,
    ft.menu_order,
    -- Highest perm_level wins when a user has multiple roles granting the same form
    MAX(acm.perm_level) AS perm_level
FROM sysadmin.user_t          ut
JOIN hr.emp_role_map_t        erm  ON erm.emp_id      = ut.employee_id
                                  AND erm.active_flag  = true
                                  AND (erm.start_date IS NULL OR erm.start_date <= CURRENT_DATE)
                                  AND (erm.end_date   IS NULL OR erm.end_date   >= CURRENT_DATE)
JOIN sysadmin.access_ctrl_mtrx_t acm ON acm.role_id   = erm.role_id
                                  AND acm.active_flag  = true
                                  AND (acm.start_date IS NULL OR acm.start_date <= CURRENT_DATE)
                                  AND (acm.end_date   IS NULL OR acm.end_date   >= CURRENT_DATE)
JOIN sysadmin.form_t          ft   ON ft.form_id       = acm.form_id
                                  AND (ft.removed_flag IS NULL OR ft.removed_flag = false)
WHERE ut.active_flag = true
  AND (ut.end_date IS NULL OR ut.end_date >= CURRENT_DATE)
GROUP BY ut.user_id, ut.employee_id, ft.form_id, ft.form_route, ft.form_name, ft.form_menu, ft.menu_order;

COMMENT ON VIEW sysadmin.user_permissions_v
  IS 'Resolves user_id → roles → form permissions. Expose via Hasura for use in the Next.js app.';

-- ---------------------------------------------------------------------------
-- STEP 5 — Sample access grants
--   ⚠ These use the role names from common.lov_t (field_name = 'Role').
--   Adjust the value strings in the sub-selects to match your actual LOV data.
--   The INSERT is wrapped in DO $$ blocks to skip gracefully if a role LOV
--   entry does not exist yet, rather than aborting the whole migration.
-- ---------------------------------------------------------------------------

-- Helper: insert one grant row only when the role LOV exists
-- Usage:  PERFORM sysadmin._insert_grant(role_name, form_route, perm_level);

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

-- ── Admin: full access to every form ────────────────────────────────────────

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Admin', '/dashboard',                        'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/institutions',             'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/accounts',                 'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/stmt-import',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/stmt-errors',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/stmt-validation',          'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/rpmt-errors',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/rpmt-validation',          'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/invoices',                     'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/verification',                 'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/reconciliation',               'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/credit-ledger',                'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/pending-documents',           'admin');
    PERFORM sysadmin._insert_grant('Admin', '/task',                             'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/client-management',         'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/client-assignment',         'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/requirements',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/signup-approvals',           'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/lov-management',             'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/view-report',                'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/employee-deactivation',      'admin');
    PERFORM sysadmin._insert_grant('Admin', '/communication/mails',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/communication/unassigned-mails',   'admin');
    PERFORM sysadmin._insert_grant('Admin', '/communication/calls',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/utilities/xml-converter',          'admin');
    PERFORM sysadmin._insert_grant('Admin', '/utilities/trade-name-extractor',   'admin');
END $$;

-- ── CA: full access (identical to Admin) ─────────────────────────────────────

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('CA', '/dashboard',                           'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/institutions',                'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/accounts',                    'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/stmt-import',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/stmt-errors',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/stmt-validation',             'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/rpmt-errors',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/rpmt-validation',             'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/invoices',                        'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/verification',                    'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/reconciliation',                  'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/credit-ledger',                   'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/pending-documents',              'admin');
    PERFORM sysadmin._insert_grant('CA', '/task',                                'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/client-management',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/client-assignment',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/requirements',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/signup-approvals',              'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/lov-management',                'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/view-report',                   'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/employee-deactivation',         'admin');
    PERFORM sysadmin._insert_grant('CA', '/communication/mails',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/communication/unassigned-mails',      'admin');
    PERFORM sysadmin._insert_grant('CA', '/communication/calls',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/utilities/xml-converter',             'admin');
    PERFORM sysadmin._insert_grant('CA', '/utilities/trade-name-extractor',      'admin');
END $$;

-- ── Audit Manager: full access everywhere EXCEPT Admin tab (view-report only) -

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Audit Manager', '/dashboard',                        'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/institutions',             'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/accounts',                 'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/stmt-import',              'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/stmt-errors',              'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/stmt-validation',          'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/rpmt-errors',              'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/rpmt-validation',          'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/invoices',                     'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/verification',                 'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/reconciliation',               'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/credit-ledger',                'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/pending-documents',           'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/task',                             'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/client/client-management',         'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/client/client-assignment',         'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/client/requirements',              'admin');
    -- Admin tab: view-report only; signup-approvals and lov-management are NOT granted
    PERFORM sysadmin._insert_grant('Audit Manager', '/admin/view-report',                'view');
    PERFORM sysadmin._insert_grant('Audit Manager', '/communication/mails',              'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/communication/unassigned-mails',   'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/communication/calls',              'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/utilities/xml-converter',          'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/utilities/trade-name-extractor',   'admin');
END $$;

-- ── Team Lead: full access everywhere EXCEPT Admin tab (view-report only) ────

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Team Lead', '/dashboard',                        'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/institutions',             'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/accounts',                 'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/stmt-import',              'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/stmt-errors',              'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/stmt-validation',          'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/rpmt-errors',              'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/rpmt-validation',          'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/invoices',                     'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/verification',                 'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/reconciliation',               'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/credit-ledger',                'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/pending-documents',           'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/task',                             'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/client/client-management',         'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/client/client-assignment',         'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/client/requirements',              'admin');
    -- Admin tab: view-report only; signup-approvals and lov-management are NOT granted
    PERFORM sysadmin._insert_grant('Team Lead', '/admin/view-report',                'view');
    PERFORM sysadmin._insert_grant('Team Lead', '/communication/mails',              'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/communication/unassigned-mails',   'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/communication/calls',              'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/utilities/xml-converter',          'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/utilities/trade-name-extractor',   'admin');
END $$;

-- ── Data Entry: task, invoices, stmt work only ───────────────────────────────

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Data Entry', '/dashboard',                   'view');
    PERFORM sysadmin._insert_grant('Data Entry', '/task',                        'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/gst/invoices',                'edit');  -- Invoice Management
    PERFORM sysadmin._insert_grant('Data Entry', '/gst/verification',            'edit');  -- Invoice Validation
    PERFORM sysadmin._insert_grant('Data Entry', '/finance/stmt-import',         'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/finance/stmt-errors',         'edit');  -- Stmt Error Mgt
    PERFORM sysadmin._insert_grant('Data Entry', '/finance/stmt-validation',     'edit');  -- Stmt Verification
END $$;

-- ── Email Admin: mail dashboard only ─────────────────────────────────────────

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Email Admin', '/dashboard',                  'view');
    PERFORM sysadmin._insert_grant('Email Admin', '/communication/mails',        'edit');
END $$;

-- ── Relationship Manager ──────────────────────────────────────────────────────
-- Task, invoices, stmt work (edit) + full Communication tab (edit)
-- Client Management and Client Assignment: view only

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Relationship Manager', '/dashboard',                        'view');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/task',                             'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/invoices',                     'edit');  -- Invoice Management
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/verification',                 'edit');  -- Invoice Validation
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/pending-documents',            'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/finance/stmt-import',              'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/finance/stmt-errors',              'edit');  -- Stmt Error Mgt
    PERFORM sysadmin._insert_grant('Relationship Manager', '/finance/stmt-validation',          'edit');  -- Stmt Verification
    PERFORM sysadmin._insert_grant('Relationship Manager', '/communication/mails',              'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/communication/unassigned-mails',   'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/communication/calls',              'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/client/client-management',         'view');  -- view only
    PERFORM sysadmin._insert_grant('Relationship Manager', '/client/client-assignment',         'view');  -- view only
END $$;

-- ---------------------------------------------------------------------------
-- STEP 6 — Verify: quick sanity check (shows in psql output)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    v_form_count   INTEGER;
    v_grant_count  INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_form_count  FROM sysadmin.form_t WHERE removed_flag IS DISTINCT FROM true;
    SELECT COUNT(*) INTO v_grant_count FROM sysadmin.access_ctrl_mtrx_t WHERE active_flag = true;
    RAISE NOTICE '=== RBAC Migration complete: % forms, % active grants ===', v_form_count, v_grant_count;
END $$;

COMMIT;

-- =============================================================================
-- POST-MIGRATION: Expose view to Hasura
-- Run these in Hasura Console → Data → SQL, or via Hasura Metadata API:
--
--   1. Track table: sysadmin.form_t            (if not already tracked)
--   2. Track table: sysadmin.access_ctrl_mtrx_t
--   3. Track view:  sysadmin.user_permissions_v
--      → Set permission: allow SELECT for the hasura role used by the app
--
-- GraphQL query the app will use to load permissions:
--
--   query UserPermissions($userId: Int!) {
--     sysadmin_user_permissions_v(where: { user_id: { _eq: $userId } }) {
--       form_route
--       perm_level
--     }
--   }
--
-- =============================================================================

-- CLEANUP: drop helper function (no longer needed at runtime)
DROP FUNCTION IF EXISTS sysadmin._insert_grant(TEXT, TEXT, TEXT);
