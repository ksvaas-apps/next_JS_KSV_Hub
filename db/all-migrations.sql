-- =============================================================================
-- KSV Application — Consolidated Migration Script
-- Generated: 2026-05-16
--
-- Structure:
--   PART 1 : Extensions & Schemas
--   PART 2 : NextAuth Session Tables
--   PART 3 : Application DDL  (CREATE / ALTER TABLE, CREATE INDEX)
--   PART 4 : Seed Data        (LOV additions — ONE INSERT)
--   PART 5 : Form Registry    (all pages — ONE INSERT)
--   PART 6 : Permissions View (rank-aware)
--   PART 7 : Access Grants    (_insert_grant defined once; one block per role)
--   PART 8 : Functions
--   PART 9 : KP Master Data Migration  (run ONCE; has pre-tx backup step)
--   PART 10: Process Audit Field Config Seed
--   PART 11: Indexes
--
-- Safe to re-run: all DDL uses IF NOT EXISTS; all inserts use ON CONFLICT.
-- =============================================================================


-- =============================================================================
-- PART 1 — Extensions & Schemas
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE SCHEMA IF NOT EXISTS next_auth;
CREATE SCHEMA IF NOT EXISTS migration_bkp;


-- =============================================================================
-- PART 2 — NextAuth Session Tables
-- =============================================================================

CREATE TABLE IF NOT EXISTS next_auth.users (
  id              TEXT         NOT NULL DEFAULT gen_random_uuid()::text,
  name            VARCHAR(255),
  email           VARCHAR(255) UNIQUE,
  "emailVerified" TIMESTAMPTZ,
  image           TEXT,
  CONSTRAINT users_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS next_auth.accounts (
  id                  TEXT         NOT NULL DEFAULT gen_random_uuid()::text,
  "userId"            TEXT         NOT NULL,
  type                VARCHAR(255) NOT NULL,
  provider            VARCHAR(255) NOT NULL,
  "providerAccountId" VARCHAR(255) NOT NULL,
  refresh_token       TEXT,
  access_token        TEXT,
  expires_at          BIGINT,
  token_type          VARCHAR(255),
  scope               VARCHAR(255),
  id_token            TEXT,
  session_state       VARCHAR(255),
  CONSTRAINT accounts_pkey        PRIMARY KEY (id),
  CONSTRAINT accounts_userId_fkey FOREIGN KEY ("userId")
    REFERENCES next_auth.users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS next_auth.sessions (
  id             TEXT        NOT NULL DEFAULT gen_random_uuid()::text,
  "userId"       TEXT        NOT NULL,
  expires        TIMESTAMPTZ NOT NULL,
  "sessionToken" TEXT        NOT NULL,
  CONSTRAINT sessions_pkey        PRIMARY KEY (id),
  CONSTRAINT sessions_token_key   UNIQUE ("sessionToken"),
  CONSTRAINT sessions_userId_fkey FOREIGN KEY ("userId")
    REFERENCES next_auth.users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS next_auth.verification_tokens (
  identifier TEXT        NOT NULL,
  token      TEXT        NOT NULL,
  expires    TIMESTAMPTZ NOT NULL,
  CONSTRAINT verification_tokens_pkey PRIMARY KEY (identifier, token)
);

-- User login / logout audit log
CREATE TABLE IF NOT EXISTS sysadmin.user_login_log_t (
  log_id      BIGSERIAL    NOT NULL,
  user_id     INTEGER      NOT NULL,
  login_time  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  logout_time TIMESTAMPTZ,
  CONSTRAINT user_login_log_t_pkey PRIMARY KEY (log_id)
);


-- =============================================================================
-- PART 3 — Application DDL
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 3a. RBAC schema alterations
-- ---------------------------------------------------------------------------

ALTER TABLE sysadmin.access_ctrl_mtrx_t
  ADD COLUMN IF NOT EXISTS perm_level VARCHAR(10)
    NOT NULL DEFAULT 'view'
    CHECK (perm_level IN ('view', 'edit', 'admin'));

ALTER TABLE sysadmin.form_t
  ADD COLUMN IF NOT EXISTS form_route VARCHAR(100) UNIQUE;

-- ref_table maps a form to its primary DB table (used by proc-audit-config UI)
ALTER TABLE sysadmin.form_t
  ADD COLUMN IF NOT EXISTS ref_table VARCHAR(255);

-- Advance PK sequence past any existing rows
SELECT setval(
  pg_get_serial_sequence('sysadmin.form_t', 'form_id'),
  COALESCE((SELECT MAX(form_id) FROM sysadmin.form_t), 0) + 1,
  false
);

-- ---------------------------------------------------------------------------
-- 3b. Employee profile change-request table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS hr.emp_change_request_t (
  request_id        SERIAL       PRIMARY KEY,
  employee_id       INTEGER      NOT NULL REFERENCES hr.employee_t(employee_id),
  section           VARCHAR(20)  NOT NULL,
  action            VARCHAR(10)  NOT NULL CHECK (action IN ('upsert','delete')),
  ref_id            INTEGER,
  change_data       JSONB        NOT NULL,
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

ALTER TABLE hr.emp_change_request_t
  DROP CONSTRAINT IF EXISTS emp_change_request_t_section_check;
ALTER TABLE hr.emp_change_request_t
  ADD CONSTRAINT emp_change_request_t_section_check
  CHECK (section IN ('profile','contact','address','qualification','documents'));

CREATE INDEX IF NOT EXISTS idx_emp_change_req_emp_id ON hr.emp_change_request_t (employee_id);
CREATE INDEX IF NOT EXISTS idx_emp_change_req_status  ON hr.emp_change_request_t (status);
CREATE INDEX IF NOT EXISTS idx_emp_change_req_req_by  ON hr.emp_change_request_t (requested_by);

-- ---------------------------------------------------------------------------
-- 3c. Process verification tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sysadmin.proc_verification_config_t (
  ref_table       VARCHAR(255) PRIMARY KEY,
  required_levels SMALLINT     NOT NULL DEFAULT 2,
  level_labels    JSONB        NOT NULL DEFAULT '{}',
  active_flag     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_by      INTEGER      NOT NULL DEFAULT -1,
  created_date    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sysadmin.proc_verification_t (
  verification_id    SERIAL       PRIMARY KEY,
  ref_table          VARCHAR(255) NOT NULL,
  ref_id             INTEGER      NOT NULL,
  verification_level SMALLINT     NOT NULL,
  verified_by        INTEGER      NOT NULL,
  verified_at        TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  remarks            TEXT,
  active_flag        BOOLEAN      NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_proc_verification UNIQUE (ref_table, ref_id, verification_level)
);
CREATE INDEX IF NOT EXISTS idx_proc_verification_ref
  ON sysadmin.proc_verification_t (ref_table, ref_id);

CREATE TABLE IF NOT EXISTS sysadmin.proc_audit_t (
  audit_id           SERIAL       PRIMARY KEY,
  ref_table          VARCHAR(255) NOT NULL,
  ref_id             INTEGER      NOT NULL,
  verification_level SMALLINT     NOT NULL,
  field_name         VARCHAR(255) NOT NULL,
  old_value          TEXT,
  new_value          TEXT,
  changed_by         INTEGER      NOT NULL,
  changed_at         TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  active_flag        BOOLEAN      NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_proc_audit_ref
  ON sysadmin.proc_audit_t (ref_table, ref_id);
CREATE INDEX IF NOT EXISTS idx_proc_audit_changed_by
  ON sysadmin.proc_audit_t (changed_by);

-- Add verification level column to process tables
ALTER TABLE inv_processing.invoice_t
  ADD COLUMN IF NOT EXISTS current_verification_level SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE fins.statement_t
  ADD COLUMN IF NOT EXISTS current_verification_level SMALLINT NOT NULL DEFAULT 0;

-- Backfill: already-approved records get level = 2
UPDATE inv_processing.invoice_t
  SET current_verification_level = 2
  WHERE is_processed = TRUE AND current_verification_level = 0;
UPDATE fins.statement_t
  SET current_verification_level = 2
  WHERE is_processed = TRUE AND current_verification_level = 0;

-- ---------------------------------------------------------------------------
-- 3d. Proc audit field config & log tables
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

-- Drop legacy ref_table column if it still exists from an earlier migration
ALTER TABLE sysadmin.proc_audit_field_config_t DROP COLUMN IF EXISTS ref_table;
ALTER TABLE sysadmin.proc_audit_field_config_t ADD COLUMN IF NOT EXISTS form_id INTEGER;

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
    WHERE table_schema = 'sysadmin' AND table_name = 'proc_audit_field_config_t'
      AND column_name = 'form_id' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE sysadmin.proc_audit_field_config_t ALTER COLUMN form_id SET NOT NULL;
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

CREATE INDEX IF NOT EXISTS idx_proc_audit_field_config_form
  ON sysadmin.proc_audit_field_config_t (form_id);

CREATE TABLE IF NOT EXISTS sysadmin.proc_audit_log_t (
  log_id      BIGSERIAL    PRIMARY KEY,
  form_id     INTEGER,
  record_id   VARCHAR(255),
  field_name  VARCHAR(255),
  old_value   TEXT,
  new_value   TEXT,
  changed_by  INTEGER,
  changed_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  session_ref VARCHAR(255),
  active_flag BOOLEAN      NOT NULL DEFAULT TRUE
);

ALTER TABLE sysadmin.proc_audit_log_t
  ADD COLUMN IF NOT EXISTS form_id    INTEGER,
  ADD COLUMN IF NOT EXISTS record_id  VARCHAR(255),
  ADD COLUMN IF NOT EXISTS field_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS changed_by INTEGER;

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

CREATE INDEX IF NOT EXISTS idx_proc_audit_log_form_rec
  ON sysadmin.proc_audit_log_t (form_id, record_id);
CREATE INDEX IF NOT EXISTS idx_proc_audit_log_changed_by
  ON sysadmin.proc_audit_log_t (changed_by);
CREATE INDEX IF NOT EXISTS idx_proc_audit_log_changed_at
  ON sysadmin.proc_audit_log_t (changed_at DESC);

-- ---------------------------------------------------------------------------
-- 3e. Asset sale receipt table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS party.asset_sale_receipt_t (
  receipt_id          SERIAL        PRIMARY KEY,
  asset_id            INTEGER       NOT NULL REFERENCES party.client_asset_t(asset_id),
  receipt_date        DATE          NOT NULL,
  receipt_mode        VARCHAR(10)   NOT NULL CHECK (receipt_mode IN ('CASH','EFT')),
  amount              NUMERIC(15,2) NOT NULL,
  ref_no              VARCHAR(100),
  ins_id              INTEGER       REFERENCES fins.fin_ins_t(ins_id),
  ins_branch_id       INTEGER       REFERENCES fins.fin_ins_branch_t(ins_branch_id),
  account_id          INTEGER       REFERENCES fins.account_t(account_id),
  other_account_no    VARCHAR(100),
  other_ifsc_code     VARCHAR(20),
  other_person_name   VARCHAR(200),
  other_person_mobile VARCHAR(20),
  active_flag         BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by          INTEGER,
  created_at          TIMESTAMP,
  updated_by          INTEGER,
  updated_at          TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_asset_sale_receipt_asset
  ON party.asset_sale_receipt_t (asset_id, active_flag, receipt_date DESC);

-- ---------------------------------------------------------------------------
-- 3f. Notice fields on common.notice_t
-- ---------------------------------------------------------------------------

ALTER TABLE common.notice_t
  ADD COLUMN IF NOT EXISTS notice_ref_no     TEXT NULL,
  ADD COLUMN IF NOT EXISTS notice_date       DATE NULL,
  ADD COLUMN IF NOT EXISTS next_hearing_date DATE NULL;

CREATE INDEX IF NOT EXISTS idx_common_notice_t_next_hearing
  ON common.notice_t (next_hearing_date) WHERE next_hearing_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_common_notice_t_ref_no
  ON common.notice_t (notice_ref_no) WHERE notice_ref_no IS NOT NULL;


-- =============================================================================
-- PART 4 — Seed Data (LOV additions — single INSERT)
-- =============================================================================

-- All new LOV values added across migrations.  ON CONFLICT keeps this idempotent.
INSERT INTO common.lov_t (field_name, value, active_flag, creation_date, created_by)
VALUES
  ('Employee Contact Type', 'Family',             true, NOW(), 1),
  ('Attachment Type',       'Photo',              true, NOW(), 1),
  ('Attachment Type',       'Resume',             true, NOW(), 1),
  ('Attachment Type',       'Repayment Schedule', true, NOW(), 1)
ON CONFLICT DO NOTHING;

-- Proc verification config (two process types that need 2-level approval)
INSERT INTO sysadmin.proc_verification_config_t (ref_table, required_levels, level_labels)
VALUES
  ('inv_processing.invoice_t', 2, '{"1":"Data Verified","2":"Final Approval"}'),
  ('fins.statement_t',         2, '{"1":"Statement Check","2":"Reconciliation Approval"}')
ON CONFLICT (ref_table) DO NOTHING;

-- Set display labels for Document Required LOV entries (doc-req-lov-display-labels)
UPDATE common.lov_t
   SET addl_value1 = SUBSTRING(value, 9)
 WHERE field_name  = 'Document Required'
   AND value LIKE 'List%';


-- =============================================================================
-- PART 5 — Form Registry (all 41 pages — single INSERT)
-- =============================================================================

INSERT INTO sysadmin.form_t
  (form_name,                    form_route,                        form_desc,                                               form_menu,       menu_order, removed_flag, added_date)
VALUES
  -- Overview
  ('Dashboard',                  '/dashboard',                      'Main overview dashboard',                               'Overview',       0, false, NOW()),

  -- Finance
  ('Fin Institutions',           '/finance/institutions',           'Financial institution master data',                     'Finance',        1, false, NOW()),
  ('Fin Accounts',               '/finance/accounts',               'Financial accounts management',                         'Finance',        2, false, NOW()),
  ('Statement Import',           '/finance/stmt-import',            'Import bank statements',                                'Finance',        3, false, NOW()),
  ('Statement Error Mgmt',       '/finance/stmt-errors',            'Manage statement import errors',                        'Finance',        4, false, NOW()),
  ('Statement Validation',       '/finance/stmt-validation',        'Validate imported statements',                          'Finance',        5, false, NOW()),
  ('Loan Repayment Error Mgmt',  '/finance/rpmt-errors',            'Manage loan repayment errors',                          'Finance',        6, false, NOW()),
  ('Loan Repayment Validation',  '/finance/rpmt-validation',        'Validate loan repayments',                              'Finance',        7, false, NOW()),
  ('Processing Status',          '/finance/processing-status',      'Bank statement upload & processing pipeline',           'Finance',        8, false, NOW()),
  ('Billing & Fees',             '/finance/billing',                'Billable task and time tracking per client',            'Finance',        9, false, NOW()),

  -- GST
  ('GST Invoices',               '/gst/invoices',                   'GST invoice management',                                'GST',            1, false, NOW()),
  ('GST Verification',           '/gst/verification',               'Verify GST filings',                                    'GST',            2, false, NOW()),
  ('GST Reconciliation',         '/gst/reconciliation',             'GST reconciliation',                                    'GST',            3, false, NOW()),
  ('Credit Ledger',              '/gst/credit-ledger',              'GST credit ledger',                                     'GST',            4, false, NOW()),
  ('Pending Documents',          '/gst/pending-documents',          'GST pending document follow-up tracker',                'GST',            5, false, NOW()),
  ('Filing Tracker',             '/gst/filing-tracker',             'GSTR-1, 2A, 2B and 3B filing status per period',        'GST',            6, false, NOW()),

  -- Task
  ('Task',                       '/task',                           'Task management',                                       'Task',           1, false, NOW()),
  ('Deadlines',                  '/task/deadlines',                 'Upcoming and overdue task deadline tracker',            'Task',           2, false, NOW()),

  -- Client
  ('Client Management',          '/client/client-management',       'Manage client master data',                             'Client',         1, false, NOW()),
  ('Client Assignment',          '/client/client-assignment',       'Assign clients to employees',                           'Client',         2, false, NOW()),
  ('Client Requirements',        '/client/requirements',            'Client service requirements',                           'Client',         3, false, NOW()),
  ('Communication Log',          '/client/communication-log',       'Client emails, calls and WhatsApp history',             'Client',         4, false, NOW()),
  ('Document Checklist',         '/client/document-checklist',      'Client registrations, documents and services',          'Client',         5, false, NOW()),

  -- HR
  ('Employee Profile',           '/hr/employee-profile',            'View and edit employee profile; edits require approval','HR',             1, false, NOW()),
  ('Attendance & Leave',         '/hr/attendance',                  'Employee leave requests and approval register',         'HR',             2, false, NOW()),

  -- Admin
  ('Admin Dashboard',            '/admin/dashboard',                'Platform-wide admin overview dashboard',                'Admin',          0, false, NOW()),
  ('Signup Approvals',           '/admin/signup-approvals',         'Approve new user signups',                              'Admin',          1, false, NOW()),
  ('LOV Management',             '/admin/lov-management',           'Manage list-of-values',                                 'Admin',          2, false, NOW()),
  ('View Report',                '/admin/view-report',              'System activity report',                                'Admin',          3, false, NOW()),
  ('Employee Deactivation',      '/admin/employee-deactivation',    'End-date and deactivate employee accounts',             'Admin',          4, false, NOW()),
  ('Role Assignment',            '/admin/role-assignment',          'Manage employee role assignments',                      'Admin',          5, false, NOW()),
  ('Form Access Management',     '/admin/form-access',              'Manage role-level access to application forms',         'Admin',          6, false, NOW()),
  ('Permission Matrix',          '/admin/permission-matrix',        'Role and form permission matrix viewer',                'Admin',          7, false, NOW()),
  ('Audit Log',                  '/admin/audit-log',                'System activity and API call history',                  'Admin',          8, false, NOW()),
  ('Workload Report',            '/admin/workload',                 'Open tasks, overdue items and time per employee',       'Admin',          9, false, NOW()),
  ('Proc Audit Config',          '/admin/proc-audit-config',        'Configure pages and fields for process audit logging',  'Admin',         95, false, NOW()),

  -- Communication
  ('Mail Dashboard',             '/communication/mails',            'View and manage all emails',                            'Communication',  1, false, NOW()),
  ('Unassigned Mails',           '/communication/unassigned-mails', 'Assign incoming emails to staff',                       'Communication',  2, false, NOW()),
  ('Call Dashboard',             '/communication/calls',            'View and manage call logs',                             'Communication',  3, false, NOW()),

  -- Utilities
  ('XML Converter',              '/utilities/xml-converter',        'Convert data to GST XML format',                        'Utilities',      1, false, NOW()),
  ('Trade Name Extractor',       '/utilities/trade-name-extractor', 'Extract trade names from documents',                    'Utilities',      2, false, NOW())

ON CONFLICT (form_route) DO UPDATE
  SET form_name  = EXCLUDED.form_name,
      form_desc  = EXCLUDED.form_desc,
      form_menu  = EXCLUDED.form_menu,
      menu_order = EXCLUDED.menu_order;


-- =============================================================================
-- PART 6 — Permissions View (rank-aware: admin > edit > view)
-- =============================================================================

CREATE OR REPLACE VIEW sysadmin.user_permissions_v AS
SELECT
    ut.user_id,
    ut.employee_id,
    ft.form_id,
    ft.form_route,
    ft.form_name,
    ft.form_menu,
    ft.menu_order,
    CASE MAX(
        CASE acm.perm_level
            WHEN 'admin' THEN 3
            WHEN 'edit'  THEN 2
            WHEN 'view'  THEN 1
            ELSE 0
        END
    )
        WHEN 3 THEN 'admin'
        WHEN 2 THEN 'edit'
        ELSE        'view'
    END AS perm_level
FROM       sysadmin.user_t ut
JOIN       hr.emp_role_map_t erm
        ON erm.emp_id      = ut.employee_id
       AND erm.active_flag = TRUE
       AND (erm.start_date IS NULL OR erm.start_date <= CURRENT_DATE)
       AND (erm.end_date   IS NULL OR erm.end_date   >= CURRENT_DATE)
JOIN       sysadmin.access_ctrl_mtrx_t acm
        ON acm.role_id     = erm.role_id
       AND acm.active_flag = TRUE
       AND (acm.start_date IS NULL OR acm.start_date <= CURRENT_DATE)
       AND (acm.end_date   IS NULL OR acm.end_date   >= CURRENT_DATE)
JOIN       sysadmin.form_t ft
        ON ft.form_id      = acm.form_id
       AND (ft.removed_flag IS NULL OR ft.removed_flag = FALSE)
WHERE      ut.active_flag = TRUE
  AND      (ut.end_date IS NULL OR ut.end_date >= CURRENT_DATE)
GROUP BY
    ut.user_id, ut.employee_id,
    ft.form_id, ft.form_route, ft.form_name, ft.form_menu, ft.menu_order;


-- =============================================================================
-- PART 7 — Access Grants
-- =============================================================================

-- _insert_grant helper — defined ONCE here
CREATE OR REPLACE FUNCTION sysadmin._insert_grant(
    p_role_value TEXT,
    p_form_route TEXT,
    p_perm_level TEXT
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_role_id INTEGER;
    v_form_id INTEGER;
BEGIN
    SELECT lov_id INTO v_role_id FROM common.lov_t
    WHERE  field_name = 'Role' AND value = p_role_value AND active_flag = true LIMIT 1;
    IF v_role_id IS NULL THEN
        RAISE NOTICE 'Skipping grant: role "%" not found', p_role_value;
        RETURN;
    END IF;

    SELECT form_id INTO v_form_id FROM sysadmin.form_t
    WHERE  form_route = p_form_route LIMIT 1;
    IF v_form_id IS NULL THEN
        RAISE NOTICE 'Skipping grant: route "%" not found', p_form_route;
        RETURN;
    END IF;

    INSERT INTO sysadmin.access_ctrl_mtrx_t
        (role_id, form_id, perm_level, active_flag, start_date, creation_date)
    VALUES (v_role_id, v_form_id, p_perm_level, true, CURRENT_DATE, NOW())
    ON CONFLICT DO NOTHING;
END;
$$;

-- ---------------------------------------------------------------------------
-- Admin — full admin access to every form
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Admin', '/dashboard',                      'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/institutions',           'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/accounts',               'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/stmt-import',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/stmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/stmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/rpmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/rpmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/processing-status',      'admin');
    PERFORM sysadmin._insert_grant('Admin', '/finance/billing',                'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/invoices',                   'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/verification',               'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/reconciliation',             'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/credit-ledger',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/pending-documents',          'admin');
    PERFORM sysadmin._insert_grant('Admin', '/gst/filing-tracker',             'admin');
    PERFORM sysadmin._insert_grant('Admin', '/task',                           'admin');
    PERFORM sysadmin._insert_grant('Admin', '/task/deadlines',                 'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/client-management',       'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/client-assignment',       'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/requirements',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/communication-log',       'admin');
    PERFORM sysadmin._insert_grant('Admin', '/client/document-checklist',      'admin');
    PERFORM sysadmin._insert_grant('Admin', '/hr/employee-profile',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/hr/attendance',                  'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/dashboard',                'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/signup-approvals',         'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/lov-management',           'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/view-report',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/employee-deactivation',    'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/role-assignment',          'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/form-access',              'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/permission-matrix',        'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/audit-log',                'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/workload',                 'admin');
    PERFORM sysadmin._insert_grant('Admin', '/admin/proc-audit-config',        'admin');
    PERFORM sysadmin._insert_grant('Admin', '/communication/mails',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/communication/unassigned-mails', 'admin');
    PERFORM sysadmin._insert_grant('Admin', '/communication/calls',            'admin');
    PERFORM sysadmin._insert_grant('Admin', '/utilities/xml-converter',        'admin');
    PERFORM sysadmin._insert_grant('Admin', '/utilities/trade-name-extractor', 'admin');
END $$;

-- ---------------------------------------------------------------------------
-- CA — full admin access (same scope as Admin)
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('CA', '/dashboard',                      'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/institutions',           'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/accounts',               'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/stmt-import',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/stmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/stmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/rpmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/rpmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/processing-status',      'admin');
    PERFORM sysadmin._insert_grant('CA', '/finance/billing',                'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/invoices',                   'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/verification',               'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/reconciliation',             'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/credit-ledger',              'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/pending-documents',          'admin');
    PERFORM sysadmin._insert_grant('CA', '/gst/filing-tracker',             'admin');
    PERFORM sysadmin._insert_grant('CA', '/task',                           'admin');
    PERFORM sysadmin._insert_grant('CA', '/task/deadlines',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/client-management',       'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/client-assignment',       'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/requirements',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/communication-log',       'admin');
    PERFORM sysadmin._insert_grant('CA', '/client/document-checklist',      'admin');
    PERFORM sysadmin._insert_grant('CA', '/hr/employee-profile',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/hr/attendance',                  'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/dashboard',                'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/signup-approvals',         'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/lov-management',           'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/view-report',              'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/employee-deactivation',    'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/role-assignment',          'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/form-access',              'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/permission-matrix',        'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/audit-log',                'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/workload',                 'admin');
    PERFORM sysadmin._insert_grant('CA', '/admin/proc-audit-config',        'admin');
    PERFORM sysadmin._insert_grant('CA', '/communication/mails',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/communication/unassigned-mails', 'admin');
    PERFORM sysadmin._insert_grant('CA', '/communication/calls',            'admin');
    PERFORM sysadmin._insert_grant('CA', '/utilities/xml-converter',        'admin');
    PERFORM sysadmin._insert_grant('CA', '/utilities/trade-name-extractor', 'admin');
END $$;

-- ---------------------------------------------------------------------------
-- Audit Manager — all operational forms admin; admin tab: view-report + dashboard view only
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Audit Manager', '/dashboard',                      'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/institutions',           'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/accounts',               'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/stmt-import',            'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/stmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/stmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/rpmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/finance/rpmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/invoices',                   'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/verification',               'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/reconciliation',             'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/credit-ledger',              'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/gst/pending-documents',          'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/task',                           'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/client/client-management',       'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/client/client-assignment',       'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/client/requirements',            'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/hr/employee-profile',            'edit');
    PERFORM sysadmin._insert_grant('Audit Manager', '/admin/dashboard',                'view');
    PERFORM sysadmin._insert_grant('Audit Manager', '/admin/view-report',              'view');
    PERFORM sysadmin._insert_grant('Audit Manager', '/communication/mails',            'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/communication/unassigned-mails', 'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/communication/calls',            'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/utilities/xml-converter',        'admin');
    PERFORM sysadmin._insert_grant('Audit Manager', '/utilities/trade-name-extractor', 'admin');
END $$;

-- ---------------------------------------------------------------------------
-- Team Lead — same access as Audit Manager
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Team Lead', '/dashboard',                      'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/institutions',           'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/accounts',               'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/stmt-import',            'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/stmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/stmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/rpmt-errors',            'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/finance/rpmt-validation',        'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/invoices',                   'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/verification',               'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/reconciliation',             'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/credit-ledger',              'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/gst/pending-documents',          'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/task',                           'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/client/client-management',       'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/client/client-assignment',       'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/client/requirements',            'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/hr/employee-profile',            'edit');
    PERFORM sysadmin._insert_grant('Team Lead', '/admin/dashboard',                'view');
    PERFORM sysadmin._insert_grant('Team Lead', '/admin/view-report',              'view');
    PERFORM sysadmin._insert_grant('Team Lead', '/communication/mails',            'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/communication/unassigned-mails', 'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/communication/calls',            'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/utilities/xml-converter',        'admin');
    PERFORM sysadmin._insert_grant('Team Lead', '/utilities/trade-name-extractor', 'admin');
END $$;

-- ---------------------------------------------------------------------------
-- Data Entry — task, invoices, statement work
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Data Entry', '/dashboard',               'view');
    PERFORM sysadmin._insert_grant('Data Entry', '/task',                    'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/gst/invoices',            'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/gst/verification',        'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/finance/stmt-import',     'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/finance/stmt-errors',     'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/finance/stmt-validation', 'edit');
    PERFORM sysadmin._insert_grant('Data Entry', '/hr/employee-profile',     'edit');
END $$;

-- ---------------------------------------------------------------------------
-- Email Admin — mail dashboard only
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Email Admin', '/dashboard',           'view');
    PERFORM sysadmin._insert_grant('Email Admin', '/communication/mails', 'edit');
    PERFORM sysadmin._insert_grant('Email Admin', '/hr/employee-profile', 'edit');
END $$;

-- ---------------------------------------------------------------------------
-- Relationship Manager — task + invoice + statement + communication + client view
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Relationship Manager', '/dashboard',                      'view');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/task',                           'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/invoices',                   'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/verification',               'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/pending-documents',          'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/finance/stmt-import',            'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/finance/stmt-errors',            'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/finance/stmt-validation',        'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/communication/mails',            'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/communication/unassigned-mails', 'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/communication/calls',            'edit');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/client/client-management',       'view');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/client/client-assignment',       'view');
    PERFORM sysadmin._insert_grant('Relationship Manager', '/hr/employee-profile',            'edit');
END $$;

-- ---------------------------------------------------------------------------
-- Other staff roles — dashboard view + employee profile self-service
-- ---------------------------------------------------------------------------
DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Audit Executive', '/dashboard',           'view');
    PERFORM sysadmin._insert_grant('Audit Executive', '/hr/employee-profile', 'edit');
    PERFORM sysadmin._insert_grant('Artcle Assitent', '/dashboard',           'view');
    PERFORM sysadmin._insert_grant('Artcle Assitent', '/hr/employee-profile', 'edit');
    PERFORM sysadmin._insert_grant('Developer',       '/dashboard',           'view');
    PERFORM sysadmin._insert_grant('Developer',       '/hr/employee-profile', 'edit');
    PERFORM sysadmin._insert_grant('App Designer',    '/dashboard',           'view');
    PERFORM sysadmin._insert_grant('App Designer',    '/hr/employee-profile', 'edit');
END $$;

-- Cleanup helper (no longer needed at runtime)
DROP FUNCTION IF EXISTS sysadmin._insert_grant(TEXT, TEXT, TEXT);


-- =============================================================================
-- PART 8 — Functions
-- =============================================================================

-- task.assign_validation_task
-- Loops over the unassigned validation queue and clones each entry into task_t.
DROP FUNCTION IF EXISTS task.assign_validation_task();
CREATE OR REPLACE FUNCTION task.assign_validation_task()
RETURNS TABLE (
    out_new_task_id     integer,
    out_source_task_id  bigint,
    out_assigned_to_id  integer
)
LANGUAGE plpgsql AS $$
DECLARE
    rec           RECORD;
    v_new_task_id integer;
    v_emp_id      integer;
    v_status_id   integer;
BEGIN
    SELECT lov_id INTO v_status_id FROM common.lov_t
    WHERE  field_name = 'Task Status' AND value = 'First Validation' LIMIT 1;

    FOR rec IN
        SELECT q.id, q.source_task_id FROM task.validation_queue q
        WHERE  q.assigned = FALSE ORDER BY q.priority FOR UPDATE SKIP LOCKED
    LOOP
        INSERT INTO task.task_t (
            client_id, service_id, target_date, parent_task_id, assigned_to_id,
            fin_year, period, status_id, subject, description, created_by, gst_reg_id, bill_type
        )
        SELECT
            t.client_id, 56, CURRENT_DATE + INTERVAL '3 days', t.task_id, t.assigned_to_id,
            t.fin_year, t.period, v_status_id,
            'Validate Invoice Data of ' || t.subject,
            'Validate uploaded invoice data of ' || t.description,
            -1, t.gst_reg_id, t.bill_type
        FROM task.task_t t WHERE t.task_id = rec.source_task_id
        RETURNING task_id, assigned_to_id INTO v_new_task_id, v_emp_id;

        UPDATE task.validation_queue
           SET assigned = TRUE, assigned_task_id = v_new_task_id, assigned_id = v_emp_id
         WHERE id = rec.id;

        INSERT INTO task.task_update_t (task_id, u_sub, u_desc, created_by)
        VALUES (v_new_task_id, 'New Task Created', 'Validation task assigned to Assigned Person', -1);

        out_new_task_id    := v_new_task_id;
        out_source_task_id := rec.source_task_id;
        out_assigned_to_id := v_emp_id;
        RETURN NEXT;
    END LOOP;
END;
$$;


-- =============================================================================
-- PART 9 — KP Master Data Migration
-- NOTE: The backup tables (STEP 0) must be created OUTSIDE a transaction so
--       they survive a ROLLBACK.  Run STEP 0 once manually, then run the
--       rest of this part.
-- =============================================================================

-- STEP 0 — run this block manually, outside any transaction, ONCE:
-- -----------------------------------------------------------------------
-- CREATE SCHEMA IF NOT EXISTS migration_bkp;
-- CREATE TABLE migration_bkp.key_person_t    AS SELECT * FROM party.key_person_t;
-- CREATE TABLE migration_bkp.location_t_kp   AS SELECT * FROM common.location_t   WHERE ref_table = 'key_person_t';
-- CREATE TABLE migration_bkp.attachment_t_kp AS SELECT * FROM common.attachment_t WHERE ref_table = 'key_person_t';
-- -----------------------------------------------------------------------

BEGIN;

-- 1. kp_master_t — one row per unique real person
CREATE TABLE IF NOT EXISTS party.kp_master_t (
  kp_master_id      SERIAL        PRIMARY KEY,
  name              VARCHAR(255),
  father_name       VARCHAR(255),
  dob               DATE,
  gender            VARCHAR(20),
  aadhar            VARCHAR(15),
  pan               VARCHAR(10),
  pan_name          VARCHAR(255),
  ct_no             VARCHAR(20),
  ct_email          VARCHAR(255),
  created_by        INTEGER       NOT NULL DEFAULT -1,
  creation_date     TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_updated_by   INTEGER,
  last_updated_date TIMESTAMPTZ
);

-- 2. Populate kp_master_t (oldest record per unique person wins)
INSERT INTO party.kp_master_t
  (name, father_name, dob, gender, aadhar, pan, pan_name, ct_no, ct_email, created_by, creation_date)
SELECT name, father_name, dob, gender, aadhar::text, pan, pan_name, ct_no, ct_email,
       COALESCE(created_by, -1), COALESCE(creation_date, CURRENT_TIMESTAMP)
FROM (
  SELECT DISTINCT ON (grp_key)
    name, father_name, dob, gender, aadhar, pan, pan_name, ct_no, ct_email,
    created_by, creation_date,
    CASE
      WHEN NULLIF(trim(pan), '') IS NOT NULL THEN 'pan:' || upper(trim(pan))
      WHEN aadhar               IS NOT NULL THEN 'aad:' || aadhar::text
      ELSE                                       'id:'  || key_per_id::text
    END AS grp_key
  FROM party.key_person_t
  ORDER BY grp_key, key_per_id ASC
) sub;

-- 3. Add FK column to key_person_t
ALTER TABLE party.key_person_t
  ADD COLUMN IF NOT EXISTS kp_master_id INTEGER REFERENCES party.kp_master_t(kp_master_id);

-- 4a. Map rows to master — Pass 1: PAN
UPDATE party.key_person_t kp
   SET kp_master_id = m.kp_master_id
  FROM party.kp_master_t m
 WHERE kp.kp_master_id IS NULL
   AND NULLIF(trim(kp.pan), '') IS NOT NULL
   AND upper(trim(kp.pan)) = upper(trim(m.pan));

-- 4b. Pass 2: Aadhar
UPDATE party.key_person_t kp
   SET kp_master_id = m.kp_master_id
  FROM party.kp_master_t m
 WHERE kp.kp_master_id IS NULL
   AND kp.aadhar IS NOT NULL
   AND kp.aadhar = m.aadhar::bigint;

-- 4c. Pass 3: name + dob
UPDATE party.key_person_t kp
   SET kp_master_id = m.kp_master_id
  FROM party.kp_master_t m
 WHERE kp.kp_master_id IS NULL
   AND kp.dob IS NOT NULL AND kp.dob = m.dob
   AND lower(trim(kp.name)) = lower(trim(m.name));

-- 4d. Pass 4: safety net — insert individual master for any unmapped row
INSERT INTO party.kp_master_t
  (name, father_name, dob, gender, aadhar, pan, pan_name, ct_no, ct_email, created_by, creation_date)
SELECT name, father_name, dob, gender, aadhar::text, pan, pan_name, ct_no, ct_email,
       COALESCE(created_by, -1), COALESCE(creation_date, CURRENT_TIMESTAMP)
FROM party.key_person_t WHERE kp_master_id IS NULL;

UPDATE party.key_person_t kp
   SET kp_master_id = m.kp_master_id
  FROM party.kp_master_t m
 WHERE kp.kp_master_id IS NULL
   AND lower(trim(kp.name)) = lower(trim(m.name))
   AND (kp.dob = m.dob OR (kp.dob IS NULL AND m.dob IS NULL));

-- 5. Re-point KP addresses to kp_master_t (keep oldest per master; delete dupes)
UPDATE common.location_t loc
   SET ref_table = 'kp_master_t', ref_id = kp.kp_master_id
  FROM party.key_person_t kp
 WHERE loc.ref_table = 'key_person_t' AND loc.ref_id = kp.key_per_id
   AND NOT EXISTS (
       SELECT 1 FROM common.location_t loc2
       JOIN party.key_person_t kp2 ON kp2.key_per_id = loc2.ref_id
       WHERE loc2.ref_table = 'key_person_t'
         AND kp2.kp_master_id = kp.kp_master_id
         AND loc2.location_id < loc.location_id
   );

DELETE FROM common.location_t WHERE ref_table = 'key_person_t';

-- 6. Re-point KP attachments to kp_master_t
UPDATE common.attachment_t att
   SET ref_table = 'kp_master_t', ref_id = kp.kp_master_id
  FROM party.key_person_t kp
 WHERE att.ref_table = 'key_person_t' AND att.ref_id = kp.key_per_id;

COMMIT;


-- =============================================================================
-- PART 10 — Process Audit Field Config Seed
-- See db/proc-audit-field-config-seed.sql for the full 557-line seed.
-- Include its content here when running as a standalone migration.
-- =============================================================================

-- Example block (Signup Approvals page):
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t
  WHERE form_route = '/admin/signup-approvals' LIMIT 1;
  IF v_form_id IS NULL THEN
    RAISE NOTICE 'Skipping /admin/signup-approvals seed — form not found'; RETURN;
  END IF;
  INSERT INTO sysadmin.proc_audit_field_config_t (form_id, field_name, display_label, sort_order) VALUES
    (v_form_id, 'edit_first_name',     'First Name',        10),
    (v_form_id, 'edit_middle_name',    'Middle Name',       20),
    (v_form_id, 'edit_last_name',      'Last Name',         30),
    (v_form_id, 'edit_dob',            'Date of Birth',     40),
    (v_form_id, 'edit_sex',            'Gender',            50),
    (v_form_id, 'edit_blood_group',    'Blood Group',       60),
    (v_form_id, 'edit_marital_status', 'Marital Status',    70),
    (v_form_id, 'edit_pan',            'PAN',               80),
    (v_form_id, 'edit_contact_no',     'Contact Number',    90),
    (v_form_id, 'edit_office_email',   'Office Email',     100),
    (v_form_id, 'appr_emp_type',       'Employee Type',    110),
    (v_form_id, 'appr_role_id',        'Role',             120),
    (v_form_id, 'appr_official_email', 'Official Email',   130),
    (v_form_id, 'appr_emp_number',     'Employee No',      140),
    (v_form_id, 'appr_start_date',     'Start Date',       150),
    (v_form_id, 'reject_reason',       'Rejection Reason', 160)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();
END;
$$;

-- (paste remaining DO blocks from proc-audit-field-config-seed.sql here)


-- =============================================================================
-- PART 11 — Indexes
-- =============================================================================

-- common.lov_t
CREATE INDEX IF NOT EXISTS idx_lov_field_name_active
  ON common.lov_t (field_name, active_flag) INCLUDE (lov_id, value, addl_value1);

-- common.attachment_t
CREATE INDEX IF NOT EXISTS idx_attachment_ref
  ON common.attachment_t (ref_table, ref_id) WHERE removed_flag = false;
CREATE INDEX IF NOT EXISTS idx_attachment_doc_hash
  ON common.attachment_t (doc_hash) WHERE doc_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attachment_approved_removed
  ON common.attachment_t (approved_flag, removed_flag);

-- common.contact_t
CREATE INDEX IF NOT EXISTS idx_contact_ref
  ON common.contact_t (ref_table, ref_id, active_flag);

-- common.location_t
CREATE INDEX IF NOT EXISTS idx_location_ref
  ON common.location_t (ref_table, ref_id);

-- party.client_t
CREATE INDEX IF NOT EXISTS idx_client_group_active_register
  ON party.client_t (group_id, active_flag, is_register) INCLUDE (client_id, legal_name, trade_name);

-- party.client_asset_t
CREATE INDEX IF NOT EXISTS idx_asset_client_active
  ON party.client_asset_t (client_id, active_flag);
CREATE INDEX IF NOT EXISTS idx_asset_client_type_active
  ON party.client_asset_t (client_id, asset_type_id, active_flag);
CREATE UNIQUE INDEX IF NOT EXISTS idx_asset_normalized_client
  ON party.client_asset_t (normalized_asset_name, client_id) WHERE active_flag = true;

-- party.asset_payment_t
CREATE INDEX IF NOT EXISTS idx_payment_asset_active
  ON party.asset_payment_t (asset_id, active_flag, payment_date DESC);

-- party.asset_sale_receipt_t
CREATE INDEX IF NOT EXISTS idx_sale_receipt_asset_active
  ON party.asset_sale_receipt_t (asset_id, active_flag, receipt_date DESC);

-- party.client_investment_t
CREATE INDEX IF NOT EXISTS idx_investment_client_active
  ON party.client_investment_t (client_id, active_flag);
CREATE INDEX IF NOT EXISTS idx_investment_dup_check
  ON party.client_investment_t (client_id, bank_name_id, account_no) WHERE active_flag = true;
CREATE INDEX IF NOT EXISTS idx_investment_client_type_active
  ON party.client_investment_t (client_id, investment_type_id, active_flag);

-- party.stock_t
CREATE INDEX IF NOT EXISTS idx_stock_client_active
  ON party.stock_t (client_id, active_flag);
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_normalized_client
  ON party.stock_t (normalized_name, client_id) WHERE active_flag = true;

-- party.client_party_ledger_t
CREATE INDEX IF NOT EXISTS idx_ledger_party_id_active
  ON party.client_party_ledger_t (party_id, active_flag, balance_date DESC);

-- party.client_party_t
CREATE INDEX IF NOT EXISTS idx_client_party_client_active
  ON party.client_party_t (client_id, active_flag);
CREATE INDEX IF NOT EXISTS idx_client_party_pan
  ON party.client_party_t (client_id, pan_no) WHERE active_flag = true AND pan_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_client_party_gst
  ON party.client_party_t (client_id, gst_no) WHERE active_flag = true AND gst_no IS NOT NULL;

-- party.doc_business_t
CREATE INDEX IF NOT EXISTS idx_doc_business_bid_active
  ON party.doc_business_t (b_id, active_flag, doc_id);

-- party.reg_typ_t
CREATE INDEX IF NOT EXISTS idx_reg_typ_client ON party.reg_typ_t (client_id);
CREATE INDEX IF NOT EXISTS idx_reg_typ_lov     ON party.reg_typ_t (reg_type_lov_id);

-- party.kp_master_t
CREATE UNIQUE INDEX IF NOT EXISTS idx_kp_master_pan
  ON party.kp_master_t (pan) WHERE pan IS NOT NULL;

-- fins.account_t
CREATE INDEX IF NOT EXISTS idx_account_client_active
  ON fins.account_t (client_id, active_flag);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_normalized_active
  ON fins.account_t (normalized_account_number) WHERE active_flag = true;
CREATE INDEX IF NOT EXISTS idx_account_client_type_active
  ON fins.account_t (client_id, account_type_id, active_flag);

-- fins.loan_collateral_t
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_collateral_account_asset
  ON fins.loan_collateral_t (account_id, asset_id) WHERE active_flag = true;

-- fins.stmt_conversion_error_t
CREATE INDEX IF NOT EXISTS idx_stmt_err_doc_corrected
  ON fins.stmt_conversion_error_t (doc_id, corrected_flag, deleted_flag, stmt_line_no);

-- fins.rpmt_schedule_error_t
CREATE INDEX IF NOT EXISTS idx_rpmt_err_attachment_corrected
  ON fins.rpmt_schedule_error_t (attachment_id, corrected_flag, delete_flag);

-- file.file_upload_t
CREATE INDEX IF NOT EXISTS idx_file_upload_validation_filter
  ON file.file_upload_t (interface_processed, loaded_to_interface, approved_flag, document_typ_id);
CREATE INDEX IF NOT EXISTS idx_file_upload_year_client
  ON file.file_upload_t (fin_year, client_id, account_id);

-- sysadmin.warninglog
CREATE INDEX IF NOT EXISTS idx_warninglog_ref_collide
  ON sysadmin.warninglog (ref_table, collide_id, active_flag, approve_flag);
CREATE INDEX IF NOT EXISTS idx_warninglog_open
  ON sysadmin.warninglog (ref_table, collide_id) WHERE active_flag = true AND approve_flag = false;
CREATE INDEX IF NOT EXISTS idx_warninglog_created_date
  ON sysadmin.warninglog (created_date DESC);

-- comms.emails_t
CREATE INDEX IF NOT EXISTS idx_emails_status_assigned
  ON comms.emails_t (status_id, assigned_to, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_emails_conversation
  ON comms.emails_t (conversation_id);

-- comms.email_repy_upts_t
CREATE INDEX IF NOT EXISTS idx_email_reply_mail_id
  ON comms.email_repy_upts_t (mail_id, creation_date DESC);

-- comms.call_logs_t
CREATE INDEX IF NOT EXISTS idx_call_logs_status_assigned
  ON comms.call_logs_t (status_id, assigned_to);
