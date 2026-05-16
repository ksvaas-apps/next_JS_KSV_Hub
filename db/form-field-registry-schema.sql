-- =============================================================================
-- Form Field Registry — Schema & Seed Data
-- Schema   : sysadmin
-- Table    : sysadmin.form_field_t
-- Purpose  : Captures metadata for every UI field in the application —
--            which form, which section, the field's identity, the backing
--            database column, and the insert / update logic.
-- Seed     : All registered form routes (25 forms)
-- Safe to re-run (idempotent via ON CONFLICT DO UPDATE).
-- Prerequisite: rbac-migration.sql must be run first to populate form_t.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Create table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sysadmin.form_field_t (
    field_reg_id      SERIAL          PRIMARY KEY,

    -- ── Form identity ───────────────────────────────────────────────────────
    form_id           INTEGER         NOT NULL
                                      REFERENCES sysadmin.form_t (form_id)
                                      ON DELETE CASCADE,
    form_section      VARCHAR(100)    NOT NULL,   -- e.g. 'Upload Invoices', 'Browse Uploads – Filters'
    display_order     INTEGER         NOT NULL DEFAULT 0,

    -- ── Field identity ──────────────────────────────────────────────────────
    field_name        VARCHAR(100)    NOT NULL,   -- human-readable label shown in the UI
    field_id          VARCHAR(100)    NOT NULL,   -- unique code within the form  e.g. 'up_gstn'
    field_type        VARCHAR(30)     NOT NULL    -- 'text' | 'number' | 'select' | 'toggle' |
                                                  -- 'textarea' | 'file' | 'date' | 'display'
                      CHECK (field_type IN (
                          'text','number','select','multi-select',
                          'toggle','textarea','file','date','display','chip-select'
                      )),
    is_required       BOOLEAN         NOT NULL DEFAULT false,
    state_variable    VARCHAR(200),               -- React state variable(s), comma-separated

    -- ── Database mapping ────────────────────────────────────────────────────
    db_schema         VARCHAR(50),                -- target schema, NULL if field is UI-only / derived
    table_name        VARCHAR(100),               -- target table
    column_name       VARCHAR(100),               -- target column

    -- ── Logic descriptions ──────────────────────────────────────────────────
    insert_logic      TEXT,                       -- what happens on INSERT
    update_logic      TEXT,                       -- what happens on UPDATE (NULL = not updatable)
    validation_notes  TEXT,                       -- client-side / server-side validation rules
    dependencies      TEXT,                       -- other fields this field depends on (comma-sep)
    remarks           TEXT,                       -- any other relevant notes

    -- ── Lifecycle ───────────────────────────────────────────────────────────
    active_flag       BOOLEAN         NOT NULL DEFAULT true,
    created_by        INTEGER,
    creation_date     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    last_updated_by   INTEGER,
    last_updated_date TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_form_field UNIQUE (form_id, field_id)
);

COMMENT ON TABLE  sysadmin.form_field_t                IS 'Registry of all UI form fields across the application — links each field to its database column and documents insert/update logic.';
COMMENT ON COLUMN sysadmin.form_field_t.form_id        IS 'FK to sysadmin.form_t — the page/form this field belongs to.';
COMMENT ON COLUMN sysadmin.form_field_t.form_section   IS 'Named section within the form/page (e.g. Upload Invoices, Browse Filters, Task Close Modal).';
COMMENT ON COLUMN sysadmin.form_field_t.field_id       IS 'Short stable code for the field, unique within the form. Used programmatically.';
COMMENT ON COLUMN sysadmin.form_field_t.field_type     IS 'UI control type: text, number, select, toggle, textarea, file, date, display (read-only), chip-select.';
COMMENT ON COLUMN sysadmin.form_field_t.state_variable IS 'React useState variable(s) that hold this field value.';
COMMENT ON COLUMN sysadmin.form_field_t.db_schema      IS 'PostgreSQL schema of the target table. NULL for UI-only or LOV-filtered fields.';
COMMENT ON COLUMN sysadmin.form_field_t.insert_logic   IS 'Description of how the field value is used during a database INSERT.';
COMMENT ON COLUMN sysadmin.form_field_t.update_logic   IS 'Description of how the field value is used during a database UPDATE. NULL if not updatable via this form.';
COMMENT ON COLUMN sysadmin.form_field_t.validation_notes IS 'Validation rules applied before save (client-side and/or server-side).';
COMMENT ON COLUMN sysadmin.form_field_t.dependencies   IS 'Comma-separated field_ids that must be filled before this field is active/visible.';

CREATE INDEX IF NOT EXISTS idx_form_field_form_id   ON sysadmin.form_field_t (form_id);
CREATE INDEX IF NOT EXISTS idx_form_field_section   ON sysadmin.form_field_t (form_id, form_section);
CREATE INDEX IF NOT EXISTS idx_form_field_active    ON sysadmin.form_field_t (active_flag);

-- ---------------------------------------------------------------------------
-- 2. Seed — GST Invoice Management  (/gst/invoices)
--    form_id is resolved at runtime via sub-select so this is migration-safe.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id
  FROM   sysadmin.form_t
  WHERE  form_route = '/gst/invoices'
  LIMIT  1;

  IF v_form_id IS NULL THEN
    RAISE EXCEPTION 'sysadmin.form_t row for route /gst/invoices not found. Run rbac-migration.sql first.';
  END IF;

  -- ── Section 1: Upload Invoices (Left Panel) ────────────────────────────
  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- 1. GSTN (free text)
  (v_form_id,
   'Upload Invoices', 10,
   'GSTN', 'up_gstn', 'text',
   true, 'upGstnText, upGstnRegId',
   'inv_processing', 'inv_up_doc_t', 'gstn_reg_id',
   'Resolved reg_typ_id integer stored as gstn_reg_id on INSERT into inv_processing.inv_up_doc_t.',
   NULL,
   'Must be exactly 15 characters. Must match a known GST registration in party_client_t → reg_typ_ts.',
   NULL,
   'Auto-resolves Group and Client when 15 characters are entered. Turns green when matched, red when unrecognised. Also auto-filled when Client has exactly one registration.'),

  -- 2. Group (SearchSelect)
  (v_form_id,
   'Upload Invoices', 20,
   'Group', 'up_group', 'select',
   true, 'upGroup',
   NULL, NULL, NULL,
   'Not stored in the upload table. Used only to filter the Client dropdown.',
   NULL,
   'Required — client list is empty until a group is selected.',
   NULL,
   'Options from LOV field_name = ''Group'' via useLOV hook. Auto-set when GSTN resolves. Changing Group clears Client and GSTN.'),

  -- 3. Client (SearchSelect)
  (v_form_id,
   'Upload Invoices', 30,
   'Client', 'up_client', 'select',
   true, 'upClient',
   'inv_processing', 'inv_up_doc_t', 'client_id',
   'Stored as client_id (integer) on INSERT.',
   NULL,
   'Required. Disabled until Group is selected.',
   'up_group',
   'Options filtered from party_client_t by selected group_id. Auto-set when GSTN resolves. Changing Client clears GSTN.'),

  -- 4. GSTN chip selector (shown when client has multiple registrations)
  (v_form_id,
   'Upload Invoices', 35,
   'GSTN Chip Selector', 'up_gstn_chip', 'chip-select',
   false, 'upGstnText, upGstnRegId',
   'inv_processing', 'inv_up_doc_t', 'gstn_reg_id',
   'Same column as up_gstn. Clicking a chip sets upGstnText and upGstnRegId.',
   NULL,
   'Visible only when the selected client has more than one GST registration.',
   'up_client',
   'Alternative selection method for GSTN when a client has multiple registrations. Rendered as pill buttons below the Client field.'),

  -- 5. Period (SearchSelect)
  (v_form_id,
   'Upload Invoices', 40,
   'Period', 'up_period', 'select',
   true, 'upPeriod',
   'inv_processing', 'inv_up_doc_t', 'period',
   'Stored as period string in Mon-YY format (e.g. Mar-26) on INSERT.',
   NULL,
   'Required. Must be a valid month from the last 36 months. Disabled until Client is selected.',
   'up_client',
   'Defaults to the previous calendar month. Pre-filled from URL param task_period + fin_year when navigated from the Task page.'),

  -- 6. Bill Type (SearchSelect)
  (v_form_id,
   'Upload Invoices', 50,
   'Bill Type', 'up_bill_type', 'select',
   true, 'upBillType',
   'inv_processing', 'inv_up_doc_t', 'gst_bill',
   'Stored as gst_bill (''Sales'' or ''Purchase'') on INSERT.',
   NULL,
   'Required. Options: Sales / Purchase. Disabled until Client is selected.',
   'up_client',
   'Pre-filled from URL param bill_type when navigated from the Task page.'),

  -- 7. Full Document (toggle)
  (v_form_id,
   'Upload Invoices', 60,
   'Full Document', 'up_full_doc', 'toggle',
   false, 'upFullDoc',
   'inv_processing', 'inv_up_doc_t', 'full_doc_up',
   'Stored as full_doc_up (boolean) on INSERT. When true: (a) checks inv_processing_inv_group_t for an existing full-doc record for same GSTN+period+bill_type — blocks if found; (b) calls backend function inv_processing.complete_gst_group; (c) opens Task Close Modal.',
   NULL,
   'When ON: Expected Documents field becomes required. Only one full-doc upload allowed per GSTN + period + bill_type.',
   NULL,
   'Triggers complete_gst_group function call which creates/updates inv_processing_inv_group_t and links a task_id.'),

  -- 8. Cancelled Bill (toggle)
  (v_form_id,
   'Upload Invoices', 70,
   'Cancelled Bill', 'up_cancel_bill', 'toggle',
   false, 'upCancelBill',
   'inv_processing', 'inv_up_doc_t', 'cancelled_bill_flag',
   'Stored as cancelled_bill_flag (boolean) on INSERT.',
   NULL,
   NULL,
   NULL,
   'Flags the uploaded document batch as a cancelled bill submission.'),

  -- 9. Expected Documents (shown only when Full Document = ON)
  (v_form_id,
   'Upload Invoices', 80,
   'Expected Documents', 'up_expected_docs', 'number',
   false, 'upExpectedDocs',
   NULL, NULL, NULL,
   'Not stored in inv_up_doc_t. Passed as expected_docs parameter to backend functions: inv_processing.complete_gst_group and task.complete_gst_task.',
   NULL,
   'Required and must be > 0 when Full Document toggle is ON. Hidden when Full Document is OFF.',
   'up_full_doc',
   'Controls how many invoices are expected in the full document batch. Used by complete_gst_group to set the group completion threshold.'),

  -- 10. Split Pages (SearchSelect within Add Files)
  (v_form_id,
   'Upload Invoices – Add Files', 10,
   'Split Pages', 'up_split_pages', 'select',
   false, 'stageSplit, stageCustomSplit',
   'inv_processing', 'inv_up_doc_t', 'inv_split_count',
   'When split > 0 and file is a PDF: invoiceCount = ceil(pdfPageCount / splitPages) stored as inv_split_count on INSERT.',
   NULL,
   'Custom option requires a positive integer in the custom input. When split > 0 with multiple files, only one file per batch is allowed. PDF page count must be divisible by split value.',
   NULL,
   'Options: No Split (0), 1–5 pages/invoice, Custom (free number). Selecting Custom reveals a numeric input. PDF page count is read client-side using binary parsing.'),

  -- 11. File Upload (drag-drop / file input)
  (v_form_id,
   'Upload Invoices – Add Files', 20,
   'File Upload', 'up_files', 'file',
   true, 'stageFiles, stagedBatches',
   'inv_processing', 'inv_up_doc_t', 'doc_name, doc_path, doc_bucket, doc_url, doc_hash, number_of_invoices',
   'Each file is: (1) SHA-256 hash-checked against DB via /api/finance/check-invoice-upload and against in-queue files; (2) uploaded to object storage via /api/files/upload; (3) inserted into inv_up_doc_t with doc_name, doc_path, doc_bucket, doc_url, doc_hash. number_of_invoices = PDF page count when > 0.',
   NULL,
   'Duplicates (same filename or same SHA-256 hash already in DB or current queue) are skipped with a warning toast. At least one file required before Submit All.',
   'up_client, up_gstn, up_period, up_bill_type',
   'Files are staged in batches. Drag-drop or click-to-select. File size shown in KB. Individual files can be removed from the queue.'),

  -- 12. Invoice Count (inline edit on queued file)
  (v_form_id,
   'Upload Invoices – Add Files', 30,
   'Invoice Count (per file)', 'up_inv_count_edit', 'number',
   false, 'editingInvCount, sf.invoiceCount',
   'inv_processing', 'inv_up_doc_t', 'inv_split_count',
   'Stored as inv_split_count on INSERT. If value was manually overridden from the computed value, an audit entry is written to sysadmin.warninglog recording original vs. edited count.',
   NULL,
   'Value must be a positive integer. Shown only in queue rows where split is enabled.',
   'up_split_pages',
   'Click-to-edit inline field on each queued file row. Auto-computed from PDF page count ÷ split pages. Override triggers a warninglog entry referencing inv_up_doc_t.doc_id.'),

  -- ── Section 2: Browse Uploads – Search Filters ────────────────────────

  -- 13. Group (search)
  (v_form_id,
   'Browse Uploads – Filters', 10,
   'Group', 'srch_group', 'select',
   false, 'srchGroup',
   NULL, NULL, NULL,
   'Not sent as a Hasura query clause. Used only to filter the Client dropdown.',
   NULL,
   NULL,
   NULL,
   'Changing Group clears Client and GSTN search selections.'),

  -- 14. Client (search)
  (v_form_id,
   'Browse Uploads – Filters', 20,
   'Client', 'srch_client', 'select',
   false, 'srchClient',
   'inv_processing', 'inv_up_doc_t', 'client_id',
   'Added as { client_id: { _eq: N } } where clause to QUERY_FETCH_UPLOADS.',
   NULL,
   'At least Client or Period must be provided before searching.',
   NULL,
   'Filtered by selected search Group. Changing Client clears GSTN selection.'),

  -- 15. GSTN (search)
  (v_form_id,
   'Browse Uploads – Filters', 30,
   'GSTN', 'srch_gstn', 'select',
   false, 'srchGstn',
   'inv_processing', 'inv_up_doc_t', 'gstn_reg_id',
   'Added as { gstn_reg_id: { _eq: N } } where clause.',
   NULL,
   'Disabled until Client is selected.',
   'srch_client',
   'Dropdown options are the GST registrations belonging to the selected client only.'),

  -- 16. Period (search)
  (v_form_id,
   'Browse Uploads – Filters', 40,
   'Period', 'srch_period', 'select',
   false, 'srchPeriod',
   'inv_processing', 'inv_up_doc_t', 'period',
   'Added as { period: { _eq: "Mon-YY" } } where clause.',
   NULL,
   'At least Client or Period must be provided before searching.',
   NULL,
   'Defaults to previous calendar month.'),

  -- 17. Bill Type (search)
  (v_form_id,
   'Browse Uploads – Filters', 50,
   'Bill Type', 'srch_bill_type', 'select',
   false, 'srchBillType',
   'inv_processing', 'inv_up_doc_t', 'gst_bill',
   'Added as { gst_bill: { _eq: "Sales"/"Purchase" } } where clause.',
   NULL,
   NULL,
   NULL,
   NULL),

  -- ── Section 3: Full Document Task Close Modal ──────────────────────────

  -- 18. Subject (task update)
  (v_form_id,
   'Task Close Modal', 10,
   'Subject', 'task_subject', 'text',
   false, 'fullDocTaskSub',
   NULL, NULL, NULL,
   'Sent as u_sub parameter to backend function task.complete_gst_task (via sysadmin.hasura_obj_exe_t mutation).',
   NULL,
   'Optional. Allows the user to annotate the task update subject.',
   'up_full_doc',
   'Pre-populated from existing task_task_t.subject if a matching task is found.'),

  -- 19. Description (task update)
  (v_form_id,
   'Task Close Modal', 20,
   'Description', 'task_description', 'textarea',
   false, 'fullDocTaskDesc',
   NULL, NULL, NULL,
   'Sent as u_desc parameter to task.complete_gst_task.',
   NULL,
   'Optional.',
   'up_full_doc',
   'Pre-populated from existing task_task_t.description if a matching task is found.'),

  -- 20. Time Spent (minutes)
  (v_form_id,
   'Task Close Modal', 30,
   'Time Spent (minutes)', 'task_time_spent', 'number',
   false, 'fullDocTimeSpent',
   NULL, NULL, NULL,
   'Sent as time_spent (integer, minutes) to task.complete_gst_task. Defaults to 0 when blank.',
   NULL,
   'Must be a non-negative integer.',
   'up_full_doc',
   'Used by the task backend to record effort against the GST filing task.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/gst/invoices)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id),
    v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Seed — Signup Approvals  (/admin/signup-approvals)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/signup-approvals' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/signup-approvals — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Edit Applicant section (pre-approval inline edit) ──────────────────
  (v_form_id, 'Edit Applicant', 10, 'First Name',      'edit_first_name',   'text',   true,  'editForm.first_name',    'hr', 'employee_t', 'first_name',    NULL, 'UPDATE hr.employee_t SET first_name WHERE employee_id',    'Required',            NULL, NULL),
  (v_form_id, 'Edit Applicant', 20, 'Middle Name',     'edit_middle_name',  'text',   false, 'editForm.middle_name',   'hr', 'employee_t', 'middle_name',   NULL, 'UPDATE hr.employee_t SET middle_name WHERE employee_id',   NULL,                  NULL, NULL),
  (v_form_id, 'Edit Applicant', 30, 'Last Name',       'edit_last_name',    'text',   true,  'editForm.last_name',     'hr', 'employee_t', 'last_name',     NULL, 'UPDATE hr.employee_t SET last_name WHERE employee_id',     'Required',            NULL, NULL),
  (v_form_id, 'Edit Applicant', 40, 'Date of Birth',   'edit_dob',          'date',   false, 'editForm.dob',           'hr', 'employee_t', 'dob',           NULL, 'UPDATE hr.employee_t SET dob WHERE employee_id',           NULL,                  NULL, NULL),
  (v_form_id, 'Edit Applicant', 50, 'Gender',          'edit_sex',          'select', false, 'editForm.sex',           'hr', 'employee_t', 'sex',           NULL, 'UPDATE hr.employee_t SET sex WHERE employee_id',           'Values: M / F',       NULL, NULL),
  (v_form_id, 'Edit Applicant', 60, 'Blood Group',     'edit_blood_group',  'select', false, 'editForm.blood_group',   'hr', 'employee_t', 'blood_group',   NULL, 'UPDATE hr.employee_t SET blood_group WHERE employee_id',   'LOV: Blood Group',    NULL, NULL),
  (v_form_id, 'Edit Applicant', 70, 'Marital Status',  'edit_marital_status','select',false, 'editForm.marital_status','hr', 'employee_t', 'marital_status',NULL, 'UPDATE hr.employee_t SET marital_status WHERE employee_id','LOV: Marital Status', NULL, NULL),
  (v_form_id, 'Edit Applicant', 80, 'PAN',             'edit_pan',          'text',   false, 'editForm.pan',           'hr', 'employee_t', 'pan',           NULL, 'UPDATE hr.employee_t SET pan WHERE employee_id',           'Pattern: AAAAA0000A', NULL, NULL),
  (v_form_id, 'Edit Applicant', 90, 'Contact Number',  'edit_contact_no',   'text',   false, 'editForm.contact_no',    'hr', 'employee_t', 'contact_no',    NULL, 'UPDATE hr.employee_t SET contact_no WHERE employee_id',    '10-digit mobile',     NULL, NULL),
  (v_form_id, 'Edit Applicant',100, 'Office Email',    'edit_office_email', 'text',   false, 'editForm.office_email',  'hr', 'employee_t', 'office_email',  NULL, 'UPDATE hr.employee_t SET office_email WHERE employee_id',  'Valid email format',  NULL, NULL),

  -- ── Approve Application section ────────────────────────────────────────
  (v_form_id, 'Approve Application', 10, 'Employee Type',   'appr_emp_type',      'select', true, 'approvalForm.emp_type_id',   'hr',       'employee_t',    'emp_type_id',   'INSERT hr.employee_t — sets emp_type_id',                NULL, 'LOV: Employee Type; required',         NULL, NULL),
  (v_form_id, 'Approve Application', 20, 'Role',            'appr_role_id',       'select', true, 'approvalForm.role_id',        'hr',       'emp_role_map_t','role_id',       'INSERT hr.emp_role_map_t(employee_id, role_id, start_date)', NULL, 'LOV: Role; required',               NULL, NULL),
  (v_form_id, 'Approve Application', 30, 'Official Email',  'appr_official_email','text',   true, 'approvalForm.official_email', 'sysadmin', 'user_t',        'email',         'INSERT sysadmin.user_t — login email',                   NULL, 'Required; must be unique in user_t',   NULL, NULL),
  (v_form_id, 'Approve Application', 40, 'Password',        'appr_password',      'text',   true, 'approvalForm.password',       'sysadmin', 'user_t',        'password_hash', 'Hashed server-side before INSERT sysadmin.user_t',       NULL, 'Required; hashed before storage',      NULL, 'Never stored in plain text'),
  (v_form_id, 'Approve Application', 50, 'Employee No',     'appr_emp_number',    'text',   true, 'approvalForm.emp_number',     'hr',       'employee_t',    'emp_number',    'INSERT hr.employee_t — employee identifier',             NULL, 'Required; unique across employee_t',   NULL, NULL),
  (v_form_id, 'Approve Application', 60, 'Start Date',      'appr_start_date',    'date',   true, 'approvalForm.start_date',     'hr',       'employee_t',    'start_date',    'INSERT hr.employee_t — employment start date; also hr.emp_role_map_t.start_date', NULL, 'Required', NULL, NULL),

  -- ── Reject Application section ─────────────────────────────────────────
  (v_form_id, 'Reject Application', 10, 'Rejection Reason', 'reject_reason', 'textarea', true, 'rejectionReason', 'hr', 'employee_t', 'rejection_reason', NULL, 'UPDATE hr.employee_t SET status=''Rejected'', rejection_reason WHERE employee_id', 'Required when rejecting', NULL, 'Stored on the signup application record')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/admin/signup-approvals)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Seed — LOV Management  (/admin/lov-management)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/lov-management' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/lov-management — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10,
   'Field Name', 'filter_field_name', 'select',
   true, 'selectedField',
   'common', 'lov_t', 'field_name',
   NULL, NULL,
   'Required — all other fields are hidden until a field name is selected.',
   NULL,
   'Dropdown populated from DISTINCT field_name values in common.lov_t. Changing selection reloads the LOV entries grid.'),

  -- ── LOV Entry form ─────────────────────────────────────────────────────
  (v_form_id, 'LOV Entry', 10,
   'Value', 'lov_value', 'text',
   true, 'value',
   'common', 'lov_t', 'value',
   'INSERT common.lov_t(field_name, value, value_desc, addl_value1, active_flag, start_date, end_date)',
   'UPDATE common.lov_t SET value WHERE lov_id',
   'Required; trimmed before save.',
   'filter_field_name',
   NULL),

  (v_form_id, 'LOV Entry', 20,
   'Description', 'lov_value_desc', 'text',
   false, 'valueDesc',
   'common', 'lov_t', 'value_desc',
   'INSERT common.lov_t — stored as value_desc (NULL when blank)',
   'UPDATE common.lov_t SET value_desc WHERE lov_id',
   NULL,
   'filter_field_name',
   'Optional human-readable description for the LOV entry.'),

  (v_form_id, 'LOV Entry', 30,
   'Additional Value 1', 'lov_addl_value1', 'text',
   false, 'addlValue1',
   'common', 'lov_t', 'addl_value1',
   'INSERT common.lov_t — stored as addl_value1 (NULL when blank)',
   'UPDATE common.lov_t SET addl_value1 WHERE lov_id',
   NULL,
   'filter_field_name',
   'Free-form extra attribute; used by some LOV consumers for secondary metadata (e.g. GST rate %).'),

  (v_form_id, 'LOV Entry', 40,
   'Active', 'lov_active_flag', 'toggle',
   false, 'activeFlag',
   'common', 'lov_t', 'active_flag',
   'INSERT common.lov_t — defaults true',
   'UPDATE common.lov_t SET active_flag WHERE lov_id',
   NULL,
   'filter_field_name',
   'Inactive entries are hidden from application dropdowns.'),

  (v_form_id, 'LOV Entry', 50,
   'Start Date', 'lov_start_date', 'date',
   false, 'startDate',
   'common', 'lov_t', 'start_date',
   'INSERT common.lov_t — stored as start_date (NULL when blank)',
   'UPDATE common.lov_t SET start_date WHERE lov_id',
   NULL,
   'filter_field_name',
   'Optional effective-from date for the LOV entry.'),

  (v_form_id, 'LOV Entry', 60,
   'End Date', 'lov_end_date', 'date',
   false, 'endDate',
   'common', 'lov_t', 'end_date',
   'INSERT common.lov_t — stored as end_date (NULL when blank)',
   'UPDATE common.lov_t SET end_date WHERE lov_id',
   NULL,
   'filter_field_name',
   'Optional expiry date. Past end_date entries may be filtered out by consumers.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/admin/lov-management)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Seed — Employee Deactivation  (/admin/employee-deactivation)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/employee-deactivation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/employee-deactivation — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Employee search ────────────────────────────────────────────────────
  (v_form_id, 'Employee Search', 10,
   'Search (Name / Employee No)', 'search_term', 'text',
   false, 'searchTerm',
   NULL, NULL, NULL,
   NULL, NULL,
   NULL, NULL,
   'Client-side filter over fetched employee list. Not a DB query parameter.'),

  -- ── Deactivation form ──────────────────────────────────────────────────
  (v_form_id, 'Deactivation Form', 10,
   'End Date', 'deact_end_date', 'date',
   true, 'endDate',
   'hr', 'employee_t', 'end_date',
   NULL,
   'UPDATE hr.employee_t SET end_date, active_flag=false WHERE employee_id; '
   'UPDATE sysadmin.user_t SET end_date, active_flag=false WHERE employee_id; '
   'UPDATE hr.emp_role_map_t SET end_date, active_flag=false WHERE employee_id (all active role rows)',
   'Required. Must not be in the future (or per business rule).',
   NULL,
   'A single end_date value is applied simultaneously to hr.employee_t, sysadmin.user_t, and all active rows in hr.emp_role_map_t.'),

  (v_form_id, 'Deactivation Form', 20,
   'Microsoft Login Deactivated', 'deact_ms_login', 'toggle',
   false, 'msLoginDeactivated',
   NULL, NULL, NULL,
   NULL, NULL,
   NULL, NULL,
   'UI confirmation checkbox only — no database write. Reminds the admin to manually revoke Azure AD / Microsoft 365 access outside the application.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/admin/employee-deactivation)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Seed — View Report  (/admin/view-report)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/view-report' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/view-report — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Report Filters (read-only — all fields drive query parameters only) ─
  (v_form_id, 'Report Filters', 10,
   'Employee', 'rpt_employee', 'select',
   false, 'selectedEmployee',
   NULL, NULL, NULL,
   NULL, NULL,
   NULL, NULL,
   'Filters task_task_t and task_task_update_t by assigned_to_id. When blank, shows all employees (admin view only).'),

  (v_form_id, 'Report Filters', 20,
   'Date Range Preset', 'rpt_date_preset', 'chip-select',
   false, 'datePreset',
   NULL, NULL, NULL,
   NULL, NULL,
   NULL, NULL,
   'Options: D=Today, Y=Yesterday, W=This Week, P=Prev Week, M=This Month, N=Prev Month, C=Custom. '
   'Selecting C reveals the Date From / Date To pickers. Defaults to D (Today).'),

  (v_form_id, 'Report Filters', 30,
   'Date From', 'rpt_date_from', 'date',
   false, 'dateFrom',
   NULL, NULL, NULL,
   NULL, NULL,
   'Required when Date Range Preset = Custom.',
   'rpt_date_preset',
   'Visible only when datePreset = ''C'' (Custom).'),

  (v_form_id, 'Report Filters', 40,
   'Date To', 'rpt_date_to', 'date',
   false, 'dateTo',
   NULL, NULL, NULL,
   NULL, NULL,
   'Required when Date Range Preset = Custom. Must be ≥ Date From.',
   'rpt_date_preset',
   'Visible only when datePreset = ''C'' (Custom).'),

  (v_form_id, 'Report Filters', 50,
   'Sort By', 'rpt_sort_by', 'select',
   false, 'sortBy',
   NULL, NULL, NULL,
   NULL, NULL,
   NULL, NULL,
   'Options: U=Creation Date (desc), T=Time Spent (desc), L=Last Update (desc). Defaults to U.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/admin/view-report)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Seed — Task Management  (/task)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/task' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /task — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Task List Filters (read-only — drive query WHERE clause only) ──────
  (v_form_id, 'Task Filters', 10, 'Group',       'f_group',       'select',       false, 'filterGroup',       NULL, NULL, NULL, NULL, NULL, NULL, NULL,        'Filters clients dropdown and task list by group_id.'),
  (v_form_id, 'Task Filters', 20, 'Client',      'f_client',      'select',       false, 'filterClient',      NULL, NULL, NULL, NULL, NULL, 'Disabled until group selected.', 'f_group', NULL),
  (v_form_id, 'Task Filters', 30, 'Status',      'f_status',      'multi-select', false, 'filterStatus',      NULL, NULL, NULL, NULL, NULL, NULL, NULL,        'LOV: Task Status. Multiple values allowed — added as { status_id: { _in: [...] } } clause.'),
  (v_form_id, 'Task Filters', 40, 'Assigned To', 'f_assigned_to', 'select',       false, 'filterAssignedTo',  NULL, NULL, NULL, NULL, NULL, NULL, NULL,        'Filters by assigned_to_id.'),
  (v_form_id, 'Task Filters', 50, 'Search Text', 'f_search_text', 'text',         false, 'searchText',        NULL, NULL, NULL, NULL, NULL, NULL, NULL,        'Client-side text filter applied to task subject and client name.'),

  -- ── Create Task Modal ──────────────────────────────────────────────────
  (v_form_id, 'Create Task', 10, 'Group',       'new_group',       'select', true,  'newGroup',       NULL,   NULL,       NULL,            'Not stored — used to filter newClient dropdown.', NULL, 'Required.', NULL, NULL),
  (v_form_id, 'Create Task', 20, 'Client',      'new_client',      'select', false, 'newClient',      'task', 'task_t',   'client_id',     'INSERT task.task_t(client_id)', 'UPDATE task.task_t SET client_id', 'Optional; filtered by newGroup.', 'new_group', NULL),
  (v_form_id, 'Create Task', 30, 'Service',     'new_service',     'select', true,  'newService',     'task', 'task_t',   'service_id',    'INSERT task.task_t(service_id)', 'UPDATE task.task_t SET service_id', 'LOV: Service; required.', NULL, NULL),
  (v_form_id, 'Create Task', 40, 'Status',      'new_status',      'select', true,  'newStatus',      'task', 'task_t',   'status_id',     'INSERT task.task_t(status_id)', 'UPDATE task.task_t SET status_id', 'LOV: Task Status; required.', NULL, NULL),
  (v_form_id, 'Create Task', 50, 'Assigned To', 'new_assigned_to', 'select', true,  'newAssignedTo',  'task', 'task_t',   'assigned_to_id','INSERT task.task_t(assigned_to_id)', 'UPDATE task.task_t SET assigned_to_id', 'Required — employee list from hr.employee_t.', NULL, NULL),
  (v_form_id, 'Create Task', 60, 'Reviewer',    'new_reviewer',    'select', false, 'newReviewer',    'task', 'task_t',   'reviewer_id',   'INSERT task.task_t(reviewer_id)', 'UPDATE task.task_t SET reviewer_id', NULL, NULL, NULL),
  (v_form_id, 'Create Task', 70, 'Target Date', 'new_target_date', 'date',   true,  'newTargetDate',  'task', 'task_t',   'target_date',   'INSERT task.task_t(target_date)', 'UPDATE task.task_t SET target_date', 'Required.', NULL, NULL),
  (v_form_id, 'Create Task', 80, 'Financial Year','new_fin_year',  'select', false, 'newFinYear',     'task', 'task_t',   'fin_year',      'INSERT task.task_t(fin_year)', 'UPDATE task.task_t SET fin_year', NULL, NULL, 'Shown only for services that require a financial year context.'),
  (v_form_id, 'Create Task', 90, 'Period',      'new_period',      'select', false, 'newPeriod',      'task', 'task_t',   'period',        'INSERT task.task_t(period)', 'UPDATE task.task_t SET period', NULL, 'new_fin_year', 'Shown only when service requires a period (e.g. monthly GST filing).'),
  (v_form_id, 'Create Task',100, 'Is Sub-Task', 'new_is_sub_task', 'toggle', false, 'newIsSubTask',   NULL,   NULL,       NULL,            'Controls visibility of Parent Task field.', NULL, NULL, NULL, 'When ON, Parent Task becomes required.'),
  (v_form_id, 'Create Task',110, 'Parent Task', 'new_parent_task', 'select', false, 'newParentTask',  'task', 'task_t',   'parent_task_id','INSERT task.task_t(parent_task_id)', 'UPDATE task.task_t SET parent_task_id', 'Required when Is Sub-Task = ON.', 'new_is_sub_task', 'Options loaded from existing tasks for the selected client.'),
  (v_form_id, 'Create Task',120, 'Subject',     'new_subject',     'text',   true,  'newSubject',     'task', 'task_t',   'subject',       'INSERT task.task_t(subject)', 'UPDATE task.task_t SET subject', 'Required.', NULL, NULL),
  (v_form_id, 'Create Task',130, 'Description', 'new_description', 'textarea',true,'newDescription',  'task', 'task_t',   'description',   'INSERT task.task_t(description)', 'UPDATE task.task_t SET description', 'Required.', NULL, NULL),

  -- ── Create Task — Attachments (each row = one file) ───────────────────
  (v_form_id, 'Create Task – Attachments', 10, 'File',        'new_att_file', 'file',   false, 'newAttachments[].file', 'common', 'attachment_t', 'file_path', 'File uploaded to object storage; path stored in common.attachment_t(ref_table=''task_t'', ref_id=task_id, file_path, file_name, file_size)', NULL, NULL, 'new_subject', NULL),
  (v_form_id, 'Create Task – Attachments', 20, 'Attach Type', 'new_att_type', 'select', false, 'newAttachments[].type', 'common', 'attachment_t', 'attach_type_id', 'INSERT common.attachment_t(attach_type_id)', NULL, 'LOV: Attachment Type.', 'new_att_file', NULL),
  (v_form_id, 'Create Task – Attachments', 30, 'Description', 'new_att_desc', 'text',   false, 'newAttachments[].desc', 'common', 'attachment_t', 'description', 'INSERT common.attachment_t(description)', NULL, NULL, 'new_att_file', NULL),

  -- ── Add Update Modal ───────────────────────────────────────────────────
  (v_form_id, 'Add Update', 10, 'Subject',      'upd_subject',    'text',    true,  'updateSubject',    'task', 'task_update_t', 'u_sub',       'INSERT task.task_update_t(task_id, u_sub, u_desc, time_spent)', NULL, 'Required.', NULL, NULL),
  (v_form_id, 'Add Update', 20, 'Description',  'upd_description','textarea',true,  'updateDescription','task', 'task_update_t', 'u_desc',      'INSERT task.task_update_t(u_desc)', NULL, 'Required.', NULL, NULL),
  (v_form_id, 'Add Update', 30, 'Time Spent',   'upd_time_spent', 'number',  false, 'updateTimeSpent',  'task', 'task_update_t', 'time_spent',  'INSERT task.task_update_t(time_spent) — stored in minutes', NULL, 'Non-negative integer.', NULL, NULL),
  (v_form_id, 'Add Update', 40, 'File',         'upd_att_file',   'file',    false, 'updateAttachments[].file','common','attachment_t','file_path','File uploaded; INSERT common.attachment_t(ref_table=''task_update_t'', ref_id=task_update_id)', NULL, NULL, NULL, NULL),
  (v_form_id, 'Add Update', 50, 'Attach Type',  'upd_att_type',   'select',  false, 'updateAttachments[].type','common','attachment_t','attach_type_id','INSERT common.attachment_t(attach_type_id)', NULL, 'LOV: Attachment Type.', 'upd_att_file', NULL),
  (v_form_id, 'Add Update', 60, 'Attach Desc',  'upd_att_desc',   'text',    false, 'updateAttachments[].desc','common','attachment_t','description','INSERT common.attachment_t(description)', NULL, NULL, 'upd_att_file', NULL),

  -- ── Review / Submit / Reject Modal ────────────────────────────────────
  (v_form_id, 'Review Modal', 10, 'Review Note',   'rev_note',         'textarea', false, 'reviewNote',         'task', 'task_update_t', 'u_desc',       'INSERT task.task_update_t with review type marker; UPDATE task.task_t SET status_id', NULL, NULL, NULL, 'Submitted on Send for Correction (S), Review (R), or Complete (C) action.'),
  (v_form_id, 'Review Modal', 20, 'Reviewer',       'rev_reviewer',     'select',   false, 'reviewReviewerId',   'task', 'task_t',        'reviewer_id',  NULL, 'UPDATE task.task_t SET reviewer_id — only when action=S and reviewer changed', NULL, NULL, 'Optional override of reviewer on Send for Correction.'),
  (v_form_id, 'Review Modal', 30, 'Remarks',        'rev_remarks',      'textarea', false, 'reviewRemarks',      'task', 'task_update_t', 'u_desc',       'Stored as part of task update description', NULL, NULL, NULL, NULL),
  (v_form_id, 'Review Modal', 40, 'Time Spent',     'rev_time_spent',   'number',   false, 'reviewTimeSpent',    'task', 'task_update_t', 'time_spent',   'INSERT task.task_update_t(time_spent)', NULL, 'Non-negative integer (minutes).', NULL, NULL),
  (v_form_id, 'Review Modal', 50, 'Correction Notes','rev_correction',  'textarea', false, 'correctionNotes',    'task', 'task_update_t', 'u_desc',       'INSERT task.task_update_t with correction description', NULL, 'Required when sending for correction.', NULL, NULL),
  (v_form_id, 'Review Modal', 60, 'Correction Time','rev_corr_time',    'number',   false, 'correctionTimeSpent','task', 'task_update_t', 'time_spent',   'INSERT task.task_update_t(time_spent)', NULL, 'Non-negative integer (minutes).', NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/task)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Seed — Financial Institutions  (/finance/institutions)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/institutions' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/institutions — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Institution Form ───────────────────────────────────────────────────
  (v_form_id, 'Institution', 10,
   'Institution Name', 'ins_name', 'text', true, 'insForm.ins_name',
   'fins', 'fin_ins_t', 'ins_name',
   'INSERT fins.fin_ins_t(ins_name, ins_short_name, ins_type_id, stmt_email)',
   'UPDATE fins.fin_ins_t SET ins_name WHERE ins_id',
   'Required.', NULL, 'Also used as a search/filter field on the browse panel.'),

  (v_form_id, 'Institution', 20,
   'Short Name', 'ins_short_name', 'text', true, 'insForm.ins_short_name',
   'fins', 'fin_ins_t', 'ins_short_name',
   'INSERT fins.fin_ins_t(ins_short_name)',
   'UPDATE fins.fin_ins_t SET ins_short_name WHERE ins_id',
   'Required.', NULL, 'Abbreviated label displayed in account dropdowns across the app.'),

  (v_form_id, 'Institution', 30,
   'Institution Type', 'ins_type_id', 'select', true, 'insForm.ins_type_id',
   'fins', 'fin_ins_t', 'ins_type_id',
   'INSERT fins.fin_ins_t(ins_type_id)',
   'UPDATE fins.fin_ins_t SET ins_type_id WHERE ins_id',
   'LOV: Institution Type; required.', NULL, NULL),

  (v_form_id, 'Institution', 40,
   'Statement Email', 'ins_stmt_email', 'text', false, 'insForm.stmt_email',
   'fins', 'fin_ins_t', 'stmt_email',
   'INSERT fins.fin_ins_t(stmt_email)',
   'UPDATE fins.fin_ins_t SET stmt_email WHERE ins_id',
   'Valid email format.', NULL, 'Email address from which bank statements are sent; also used as a search field.'),

  -- ── Branch Form ────────────────────────────────────────────────────────
  (v_form_id, 'Branch', 10,
   'IFSC Code', 'br_ifsc_code', 'text', true, 'ifscCode',
   'fins', 'fin_ins_branch_t', 'ifsc_code',
   'INSERT fins.fin_ins_branch_t(ins_id, ifsc_code, branch_name, address) ON CONFLICT (ifsc_code) DO UPDATE',
   'UPDATE fins.fin_ins_branch_t SET ifsc_code WHERE ins_branch_id',
   'Required; 11-character IFSC format. Auto-resolves branch_name via RBI IFSC lookup API.', 'ins_name',
   'Typing 11 characters triggers an external IFSC lookup to auto-populate Branch Name.'),

  (v_form_id, 'Branch', 20,
   'Branch Name', 'br_branch_name', 'text', true, 'branchForm.branch_name',
   'fins', 'fin_ins_branch_t', 'branch_name',
   'INSERT fins.fin_ins_branch_t(branch_name)',
   'UPDATE fins.fin_ins_branch_t SET branch_name WHERE ins_branch_id',
   'Required; auto-filled from IFSC lookup.', 'br_ifsc_code', NULL),

  (v_form_id, 'Branch', 30,
   'Address', 'br_address', 'text', false, 'branchForm.address',
   'fins', 'fin_ins_branch_t', 'address',
   'INSERT fins.fin_ins_branch_t(address)',
   'UPDATE fins.fin_ins_branch_t SET address WHERE ins_branch_id',
   NULL, 'br_ifsc_code', 'Auto-filled from IFSC lookup when available.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/institutions)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. Seed — Financial Accounts  (/finance/accounts)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/accounts' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/accounts — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Account Form ───────────────────────────────────────────────────────
  (v_form_id, 'Account', 10,
   'Group', 'acc_group', 'select', true, 'group',
   NULL, NULL, NULL,
   NULL, NULL,
   'Required — used only to filter the Client dropdown; not stored.',
   NULL, NULL),

  (v_form_id, 'Account', 20,
   'Client', 'acc_client', 'select', true, 'client',
   'fins', 'account_t', 'client_id',
   'INSERT fins.account_t(client_id)',
   'UPDATE fins.account_t SET client_id WHERE account_id',
   'Required; filtered by selected group.', 'acc_group', NULL),

  (v_form_id, 'Account', 30,
   'Financial Institution', 'acc_fin_ins', 'select', true, 'finIns',
   'fins', 'account_t', 'fin_ins_id',
   'INSERT fins.account_t(fin_ins_id)',
   'UPDATE fins.account_t SET fin_ins_id WHERE account_id',
   'Required; options from fins.fin_ins_t.', NULL, NULL),

  (v_form_id, 'Account', 40,
   'Branch', 'acc_fin_br', 'select', true, 'finBr',
   'fins', 'account_t', 'branch_id',
   'INSERT fins.account_t(branch_id)',
   'UPDATE fins.account_t SET branch_id WHERE account_id',
   'Required; filtered by selected institution.', 'acc_fin_ins', NULL),

  (v_form_id, 'Account', 50,
   'Account Type', 'acc_type', 'select', true, 'accType',
   'fins', 'account_t', 'account_type_id',
   'INSERT fins.account_t(account_type_id)',
   'UPDATE fins.account_t SET account_type_id WHERE account_id',
   'LOV: Account Type; required.', NULL,
   'Certain values (CV Loan, OD/CC) reveal additional conditional fields.'),

  (v_form_id, 'Account', 60,
   'CV Loan Type', 'acc_cv_loan_type', 'select', false, 'cvLoanType',
   'fins', 'account_t', 'cv_loan_typ',
   'INSERT fins.account_t(cv_loan_typ)',
   'UPDATE fins.account_t SET cv_loan_typ WHERE account_id',
   'LOV: CV Loan Type.', 'acc_type',
   'Visible only when Account Type is a CV Loan variant.'),

  (v_form_id, 'Account', 70,
   'Account Number', 'acc_num', 'text', true, 'accNum',
   'fins', 'account_t', 'account_number',
   'INSERT fins.account_t(account_number, normalized_account_number)',
   'UPDATE fins.account_t SET account_number, normalized_account_number WHERE account_id',
   'Required; duplicate check against existing accounts for same client.',
   NULL,
   'Stored as both raw account_number and normalized_account_number (stripped of spaces/hyphens).'),

  (v_form_id, 'Account', 80,
   'Vehicle No', 'acc_vehicle_no', 'text', false, 'vehicleNo',
   'fins', 'account_t', 'vehicle_id',
   'INSERT fins.account_t(vehicle_id)',
   'UPDATE fins.account_t SET vehicle_id WHERE account_id',
   NULL, 'acc_cv_loan_type',
   'Visible only for CV Loan account types.'),

  (v_form_id, 'Account', 90,
   'OD / CC Limit (₹)', 'acc_od_cc_limit', 'number', false, 'odCcLimit',
   'fins', 'account_t', 'od_cc_limit',
   'INSERT fins.account_t(od_cc_limit)',
   'UPDATE fins.account_t SET od_cc_limit WHERE account_id',
   NULL, 'acc_type',
   'Visible only for Overdraft / Cash Credit account types.'),

  (v_form_id, 'Account', 100,
   'Statement Email', 'acc_stmt_email', 'text', false, 'acctEmail',
   'fins', 'account_t', 'stmt_email',
   'INSERT fins.account_t(stmt_email)',
   'UPDATE fins.account_t SET stmt_email WHERE account_id',
   'Valid email format.', NULL,
   'Email address used to receive bank statements for this account.'),

  (v_form_id, 'Account', 110,
   'Statement Password', 'acc_stmt_pwd', 'text', false, 'stmtPwd',
   'fins', 'account_t', 'stmt_pwd',
   'INSERT fins.account_t(stmt_pwd)',
   'UPDATE fins.account_t SET stmt_pwd WHERE account_id',
   NULL, NULL,
   'Password to open password-protected PDF statements. Stored in plain text — treat as low-sensitivity operational data.'),

  (v_form_id, 'Account', 120,
   'Statement Email Subject', 'acc_stmt_email_sub', 'text', false, 'stmtEmailSub',
   'fins', 'account_t', 'stmt_email_sub',
   'INSERT fins.account_t(stmt_email_sub)',
   'UPDATE fins.account_t SET stmt_email_sub WHERE account_id',
   NULL, NULL,
   'Subject line pattern used to auto-identify statement emails in the inbox.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/accounts)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. Seed — Statement Import  (/finance/stmt-import)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/stmt-import' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/stmt-import — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Upload Statement Form ──────────────────────────────────────────────
  (v_form_id, 'Upload Statement', 10,
   'Financial Year', 'si_fin_year', 'select', true, 'finYear',
   'file', 'file_upload_t', 'fin_year',
   'INSERT file.file_upload_t(fin_year)',
   NULL,
   'Required; auto-defaults to current financial year.',
   NULL, NULL),

  (v_form_id, 'Upload Statement', 20,
   'Group', 'si_group', 'select', true, 'group',
   NULL, NULL, NULL,
   NULL, NULL,
   'Required — used only to filter the Client dropdown; not stored.',
   NULL, NULL),

  (v_form_id, 'Upload Statement', 30,
   'Client', 'si_client', 'select', true, 'client',
   'file', 'file_upload_t', 'client_id',
   'INSERT file.file_upload_t(client_id)',
   NULL,
   'Required; filtered by selected group.', 'si_group', NULL),

  (v_form_id, 'Upload Statement', 40,
   'Document Type', 'si_doc_type', 'select', true, 'docType',
   'file', 'file_upload_t', 'document_typ_id',
   'INSERT file.file_upload_t(document_typ_id)',
   NULL,
   'LOV: Doc Type; required. addl_value1 on the LOV drives account filtering.', NULL, NULL),

  (v_form_id, 'Upload Statement', 50,
   'Account', 'si_account', 'select', true, 'account',
   'file', 'file_upload_t', 'account_id',
   'INSERT file.file_upload_t(account_id, ins_id)',
   NULL,
   'Required; filtered by client and doc type addl_value1. ins_id auto-resolved from selected account.',
   'si_client,si_doc_type', NULL),

  (v_form_id, 'Upload Statement', 60,
   'Statement From', 'si_stmt_from', 'date', true, 'stmtFrom',
   'file', 'file_upload_t', 'stmt_frm',
   'INSERT file.file_upload_t(stmt_frm)',
   NULL,
   'Required; auto-populated from financial year start when fin_year changes.', 'si_fin_year', NULL),

  (v_form_id, 'Upload Statement', 70,
   'Statement To', 'si_stmt_to', 'date', true, 'stmtTo',
   'file', 'file_upload_t', 'stmt_to',
   'INSERT file.file_upload_t(stmt_to)',
   NULL,
   'Required; auto-populated from financial year end when fin_year changes.', 'si_fin_year', NULL),

  (v_form_id, 'Upload Statement', 80,
   'Sort Order', 'si_sort_order', 'select', true, 'sortOrder',
   'file', 'file_upload_t', 'sort_order',
   'INSERT file.file_upload_t(sort_order)',
   NULL,
   'Required. Values: asc / desc — direction of transaction date ordering in the parsed statement.',
   NULL, NULL),

  (v_form_id, 'Upload Statement', 90,
   'Opening Balance (₹)', 'si_op_bal', 'number', true, 'opBal',
   'file', 'file_upload_t', 'op_bal',
   'INSERT file.file_upload_t(op_bal)',
   'UPDATE file.file_upload_t SET op_bal WHERE doc_id',
   'Required; compared against PDF-extracted value — mismatch triggers warning modal.',
   NULL, NULL),

  (v_form_id, 'Upload Statement', 100,
   'Total Debit (₹)', 'si_total_debit', 'number', false, 'totalDebit',
   'file', 'file_upload_t', 'debit_total',
   'INSERT file.file_upload_t(debit_total)',
   'UPDATE file.file_upload_t SET debit_total WHERE doc_id',
   NULL, NULL, NULL),

  (v_form_id, 'Upload Statement', 110,
   'Total Credit (₹)', 'si_total_credit', 'number', false, 'totalCredit',
   'file', 'file_upload_t', 'credit_total',
   'INSERT file.file_upload_t(credit_total)',
   'UPDATE file.file_upload_t SET credit_total WHERE doc_id',
   NULL, NULL, NULL),

  (v_form_id, 'Upload Statement', 120,
   'Closing Balance (₹)', 'si_closing_bal', 'number', true, 'closingBal',
   'file', 'file_upload_t', 'cl_bal',
   'INSERT file.file_upload_t(cl_bal)',
   'UPDATE file.file_upload_t SET cl_bal WHERE doc_id',
   'Required; compared against PDF-extracted closing balance — mismatch triggers warning modal.',
   NULL, NULL),

  (v_form_id, 'Upload Statement', 130,
   'PDF Statement', 'si_pdf_file', 'file', true, 'pdfFile',
   'file', 'file_upload_t', 'input_pdf_path',
   'File uploaded to object storage (bucket: bank-statements); path stored in file.file_upload_t(input_pdf_path, pdf_hash, input_bucket). '
   'SHA-256 hash checked for duplicates before upload.',
   NULL,
   'Required. Accepted: .pdf, .PDF.',
   NULL,
   'Triggers API extraction (py_backend) to parse balances and transactions for mismatch validation.'),

  (v_form_id, 'Upload Statement', 140,
   'Excel Statement', 'si_excel_file', 'file', false, 'excelFile',
   'file', 'file_upload_t', 'input_xl_path',
   'File uploaded to object storage; path stored in file.file_upload_t(input_xl_path, xl_hash).',
   NULL,
   'Optional. Accepted: .csv, .xlsx, .CSV, .XLSX.',
   NULL,
   'Provides transaction data when PDF extraction is insufficient.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/stmt-import)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 11. Seed — Statement Error Management  (/finance/stmt-errors)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/stmt-errors' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/stmt-errors — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Search / Filters ───────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',         'se_filter_group',   'select', false, 'filterGroup',   NULL,   NULL,                        NULL, NULL, NULL, NULL, NULL, 'Filters document list by client group.'),
  (v_form_id, 'Filters', 20, 'Client',        'se_filter_client',  'select', false, 'filterClient',  NULL,   NULL,                        NULL, NULL, NULL, 'se_filter_group', NULL, 'Filtered by selected group.'),
  (v_form_id, 'Filters', 30, 'Account',       'se_filter_account', 'select', false, 'filterAccount', NULL,   NULL,                        NULL, NULL, NULL, 'se_filter_client', NULL, 'Filtered by selected client.'),
  (v_form_id, 'Filters', 40, 'Document',      'se_filter_doc',     'select', false, 'filterDocId',   NULL,   NULL,                        NULL, NULL, NULL, 'se_filter_client', NULL, 'Filters by specific imported statement file.'),
  (v_form_id, 'Filters', 50, 'Search Text',   'se_filter_text',    'text',   false, 'filterText',    NULL,   NULL,                        NULL, NULL, NULL, NULL, NULL, 'Client-side text filter over the error row grid.'),

  -- ── Error Row Inline Edit ─────────────────────────────────────────────
  (v_form_id, 'Error Row Edit', 10, 'Transaction Date', 'se_trx_date',     'date',   false, 'editTrxDate',    'fins', 'stmt_conversion_error_t', 'trx_date',    NULL, 'UPDATE fins.stmt_conversion_error_t SET trx_date WHERE int_id',    NULL, NULL, 'Date parsed from bank statement — correctable when extraction failed.'),
  (v_form_id, 'Error Row Edit', 20, 'Value Date',       'se_value_date',   'date',   false, 'editValueDate',  'fins', 'stmt_conversion_error_t', 'value_date',  NULL, 'UPDATE fins.stmt_conversion_error_t SET value_date WHERE int_id',   NULL, NULL, NULL),
  (v_form_id, 'Error Row Edit', 30, 'Reference No',     'se_ref_no',       'text',   false, 'editRefNo',      'fins', 'stmt_conversion_error_t', 'ref_no_org',  NULL, 'UPDATE fins.stmt_conversion_error_t SET ref_no_org WHERE int_id',   NULL, NULL, NULL),
  (v_form_id, 'Error Row Edit', 40, 'Description',      'se_description',  'text',   false, 'editDescription','fins', 'stmt_conversion_error_t', 'description', NULL, 'UPDATE fins.stmt_conversion_error_t SET description WHERE int_id',  NULL, NULL, NULL),
  (v_form_id, 'Error Row Edit', 50, 'Deposit (₹)',      'se_deposit',      'number', false, 'editDeposit',    'fins', 'stmt_conversion_error_t', 'deposit',     NULL, 'UPDATE fins.stmt_conversion_error_t SET deposit WHERE int_id',     NULL, NULL, 'Credit side of the transaction.'),
  (v_form_id, 'Error Row Edit', 60, 'Withdrawal (₹)',   'se_withdrawal',   'number', false, 'editWithdrawal', 'fins', 'stmt_conversion_error_t', 'withdrawal',  NULL, 'UPDATE fins.stmt_conversion_error_t SET withdrawal WHERE int_id',  NULL, NULL, 'Debit side of the transaction.'),
  (v_form_id, 'Error Row Edit', 70, 'Balance (₹)',      'se_balance',      'number', false, 'editBalance',    'fins', 'stmt_conversion_error_t', 'balance',     NULL, 'UPDATE fins.stmt_conversion_error_t SET balance WHERE int_id',     NULL, NULL, NULL),
  (v_form_id, 'Error Row Edit', 80, 'Mark as Deleted',  'se_delete_flag',  'toggle', false, 'editDeleteFlag', 'fins', 'stmt_conversion_error_t', 'deleted_flag',NULL, 'UPDATE fins.stmt_conversion_error_t SET deleted_flag=true WHERE int_id; skips field-level updates', NULL, NULL,
   'When ON, the error row is soft-deleted and all field edits are skipped. Also triggers INSERT fins.stmt_int_t with deleted_flag=true.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/stmt-errors)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 12. Seed — Statement Validation  (/finance/stmt-validation)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/stmt-validation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/stmt-validation — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',    'sv_filter_group',   'select', false, 'filterGroup',   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',   'sv_filter_client',  'select', false, 'filterClient',  NULL, NULL, NULL, NULL, NULL, NULL, 'sv_filter_group', NULL),
  (v_form_id, 'Filters', 30, 'Account',  'sv_filter_account', 'select', false, 'filterAccount', NULL, NULL, NULL, NULL, NULL, NULL, 'sv_filter_client', NULL),
  (v_form_id, 'Filters', 40, 'Document', 'sv_filter_doc',     'select', false, 'filterDocId',   NULL, NULL, NULL, NULL, NULL, NULL, 'sv_filter_client', NULL),

  -- ── Validation Actions ─────────────────────────────────────────────────
  (v_form_id, 'Validation', 10,
   'Show Errors Only', 'sv_errors_only', 'toggle', false, 'errorsOnly',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   'Client-side toggle to filter the statement row grid to error rows only.'),

  (v_form_id, 'Validation', 20,
   'Approve Statement', 'sv_approve_flag', 'toggle', false, 'approveFlag',
   'file', 'file_upload_t', 'validated_flag',
   NULL,
   'UPDATE file.file_upload_t SET validated_flag=true WHERE doc_id via mutation approve_stmt. '
   'Also bulk-updates fins.stmt_int_t rows via stmt_int_upt mutation. '
   'Triggers backend function via sysadmin.hasura_obj_exe_t INSERT.',
   NULL, NULL,
   'Final approval action that marks the imported statement as validated and triggers downstream processing.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/stmt-validation)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 13. Seed — Loan Repayment Error Management  (/finance/rpmt-errors)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/rpmt-errors' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/rpmt-errors — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',       're_filter_group',   'select', false, 'filterGroup',   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',      're_filter_client',  'select', false, 'filterClient',  NULL, NULL, NULL, NULL, NULL, NULL, 're_filter_group', NULL),
  (v_form_id, 'Filters', 30, 'Account',     're_filter_account', 'select', false, 'filterAccount', NULL, NULL, NULL, NULL, NULL, NULL, 're_filter_client', NULL),
  (v_form_id, 'Filters', 40, 'Search Text', 're_filter_text',    'text',   false, 'filterText',    NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Client-side text filter over error row grid.'),

  -- ── Error Row Inline Edit ─────────────────────────────────────────────
  (v_form_id, 'Error Row Edit', 10, 'Due Date',      're_due_date',     'date',   false, 'editDueDate',     'fins', 'rpmt_schedule_error_t', 'due_date',     NULL, 'UPDATE fins.rpmt_schedule_error_t SET due_date WHERE int_id',     NULL, NULL, 'Loan repayment schedule due date.'),
  (v_form_id, 'Error Row Edit', 20, 'Principal (₹)', 're_principal',    'number', false, 'editPrincipal',   'fins', 'rpmt_schedule_error_t', 'principal',    NULL, 'UPDATE fins.rpmt_schedule_error_t SET principal WHERE int_id',    NULL, NULL, NULL),
  (v_form_id, 'Error Row Edit', 30, 'Interest (₹)',  're_interest',     'number', false, 'editInterest',    'fins', 'rpmt_schedule_error_t', 'interest',     NULL, 'UPDATE fins.rpmt_schedule_error_t SET interest WHERE int_id',     NULL, NULL, NULL),
  (v_form_id, 'Error Row Edit', 40, 'Installment (₹)','re_installment', 'number', false, 'editInstallment', 'fins', 'rpmt_schedule_error_t', 'installment',  NULL, 'UPDATE fins.rpmt_schedule_error_t SET installment WHERE int_id',  NULL, NULL, 'Total EMI = principal + interest.'),
  (v_form_id, 'Error Row Edit', 50, 'Outstanding (₹)','re_outstanding', 'number', false, 'editOutstanding', 'fins', 'rpmt_schedule_error_t', 'outstanding',  NULL, 'UPDATE fins.rpmt_schedule_error_t SET outstanding WHERE int_id',  NULL, NULL, 'Running loan balance after this installment.'),
  (v_form_id, 'Error Row Edit', 60, 'Mark as Deleted','re_delete_flag', 'toggle', false, 'editDeleteFlag',  'fins', 'rpmt_schedule_error_t', 'deleted_flag', NULL, 'UPDATE fins.rpmt_schedule_error_t SET deleted_flag=true WHERE int_id', NULL, NULL,
   'Soft-deletes the error row and propagates to fins.rpmt_schedule_t with deleted_flag=true.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/rpmt-errors)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 14. Seed — Loan Repayment Validation  (/finance/rpmt-validation)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/rpmt-validation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/rpmt-validation — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',   'rv_filter_group',   'select', false, 'filterGroup',  NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',  'rv_filter_client',  'select', false, 'filterClient', NULL, NULL, NULL, NULL, NULL, NULL, 'rv_filter_group', NULL),

  -- ── Validation Actions ─────────────────────────────────────────────────
  (v_form_id, 'Validation', 10,
   'Show Errors Only', 'rv_errors_only', 'toggle', false, 'errorsOnly',
   NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   'Client-side toggle to filter the repayment schedule grid to error rows only.'),

  (v_form_id, 'Validation', 20,
   'Approve Schedule', 'rv_approve_flag', 'toggle', false, 'approveFlag',
   'common', 'attachment_t', 'validated_flag',
   NULL,
   'UPDATE common.attachment_t SET validated_flag=true WHERE attachment_id via mutation approve_rpmt. '
   'Also bulk-updates fins.rpmt_schedule_t rows via rpmt_sch_upt mutation. '
   'Triggers backend function via sysadmin.hasura_obj_exe_t INSERT.',
   NULL, NULL,
   'Final approval that marks the repayment schedule as validated and triggers downstream posting.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/finance/rpmt-validation)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 15. Seed — GST Verification  (/gst/verification)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/gst/verification' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /gst/verification — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Search Filters ─────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',           'gv_group',     'select', false, 'fGroup',     NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',          'gv_client',    'select', false, 'fClient',    NULL, NULL, NULL, NULL, NULL, NULL, 'gv_group', NULL),
  (v_form_id, 'Filters', 30, 'GSTN',            'gv_gstn',      'select', false, 'fGstn',      NULL, NULL, NULL, NULL, NULL, NULL, 'gv_client', 'Filtered by selected client''s GST registrations.'),
  (v_form_id, 'Filters', 40, 'Period',          'gv_period',    'select', false, 'fPeriod',    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 50, 'Bill Type',       'gv_bill_type', 'select', false, 'fBillType',  NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Options: Sales / Purchase.'),
  (v_form_id, 'Filters', 60, 'Processed',       'gv_processed', 'select', false, 'fProcessed', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Filter by verification status: All / Unprocessed / Processed.'),

  -- ── Invoice Header Edit ────────────────────────────────────────────────
  (v_form_id, 'Invoice Header', 10, 'Supplier Name',           'gv_sup_name',    'text',   false, 'editForm.supplier_name_extracted',  'inv_processing', 'invoice_t', 'supplier_name_extracted',  NULL, 'UPDATE inv_processing.invoice_t via backend fn inv_processing.approve_invoices', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header', 20, 'Supplier GSTIN (Extr.)',  'gv_sup_gstin_x', 'text',   false, 'editForm.supplier_gstin_extracted', 'inv_processing', 'invoice_t', 'supplier_gstin_extracted',  NULL, 'UPDATE inv_processing.invoice_t', 'GSTIN format: 15 chars.', NULL, NULL),
  (v_form_id, 'Invoice Header', 30, 'Supplier GSTIN (Entered)','gv_sup_gstin_e', 'text',   false, 'editForm.supplier_gstin_entered',   'inv_processing', 'invoice_t', 'supplier_gstin_entered',    NULL, 'UPDATE inv_processing.invoice_t', 'GSTIN format: 15 chars.', NULL, NULL),
  (v_form_id, 'Invoice Header', 40, 'Supplier Address',        'gv_sup_addr',    'text',   false, 'editForm.supplier_address',         'inv_processing', 'invoice_t', 'supplier_address',          NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header', 50, 'Buyer Name',              'gv_buy_name',    'text',   false, 'editForm.buyer_name_extracted',     'inv_processing', 'invoice_t', 'buyer_name_extracted',      NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header', 60, 'Buyer GSTIN (Extr.)',     'gv_buy_gstin_x', 'text',   false, 'editForm.buyer_gstin_extracted',    'inv_processing', 'invoice_t', 'buyer_gstin_extracted',     NULL, 'UPDATE inv_processing.invoice_t', 'GSTIN format: 15 chars.', NULL, NULL),
  (v_form_id, 'Invoice Header', 70, 'Buyer GSTIN (Entered)',   'gv_buy_gstin_e', 'text',   false, 'editForm.buyer_gstin_entered',      'inv_processing', 'invoice_t', 'buyer_gstin_entered',       NULL, 'UPDATE inv_processing.invoice_t', 'GSTIN format: 15 chars.', NULL, NULL),
  (v_form_id, 'Invoice Header', 80, 'Buyer Address',           'gv_buy_addr',    'text',   false, 'editForm.buyer_address',            'inv_processing', 'invoice_t', 'buyer_address',             NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header', 90, 'Invoice No',              'gv_inv_no',      'text',   false, 'editForm.invoice_no',               'inv_processing', 'invoice_t', 'invoice_no',                NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header',100, 'Total Value (₹)',         'gv_total_value', 'number', false, 'editForm.total_value',              'inv_processing', 'invoice_t', 'total_value',               NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header',110, 'Bill Type',               'gv_inv_bill_type','select',false, 'editForm.bill_type',                'inv_processing', 'invoice_t', 'bill_type',                 NULL, 'UPDATE inv_processing.invoice_t', 'Options: B2B/B2C/CDN/etc.', NULL, NULL),
  (v_form_id, 'Invoice Header',120, 'Ref Invoice No',          'gv_ref_inv_no',  'text',   false, 'editForm.ref_invoice_no',           'inv_processing', 'invoice_t', 'ref_invoice_no',            NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, 'Applicable for credit/debit notes.'),
  (v_form_id, 'Invoice Header',130, 'Invoice Date',            'gv_inv_date',    'date',   false, 'editForm.invoice_date',             'inv_processing', 'invoice_t', 'invoice_date',              NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, NULL),
  (v_form_id, 'Invoice Header',140, 'Ref Invoice Date',        'gv_ref_inv_date','date',   false, 'editForm.ref_invoice_date',         'inv_processing', 'invoice_t', 'ref_invoice_date',          NULL, 'UPDATE inv_processing.invoice_t', NULL, NULL, 'Applicable for credit/debit notes.'),

  -- ── Invoice Line Items ─────────────────────────────────────────────────
  (v_form_id, 'Invoice Line Items', 10, 'HSN Code',       'gv_li_hsn',    'text',   false, 'editLines[].hsn_code',      'inv_processing', 'invoice_t', 'hsn_code',      NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, NULL),
  (v_form_id, 'Invoice Line Items', 20, 'Description',    'gv_li_desc',   'text',   false, 'editLines[].description',   'inv_processing', 'invoice_t', 'description',   NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, NULL),
  (v_form_id, 'Invoice Line Items', 30, 'Quantity',       'gv_li_qty',    'number', false, 'editLines[].quantity',      'inv_processing', 'invoice_t', 'quantity',      NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, NULL),
  (v_form_id, 'Invoice Line Items', 40, 'Rate (₹)',       'gv_li_rate',   'number', false, 'editLines[].rate',          'inv_processing', 'invoice_t', 'rate',          NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, NULL),
  (v_form_id, 'Invoice Line Items', 50, 'Tax Rate (%)',   'gv_li_taxrate','number', false, 'editLines[].tax_rate',      'inv_processing', 'invoice_t', 'tax_rate',      NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, NULL),
  (v_form_id, 'Invoice Line Items', 60, 'Taxable Value',  'gv_li_taxval', 'number', false, 'editLines[].taxable_value', 'inv_processing', 'invoice_t', 'taxable_value', NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, 'Auto-recalculated from qty × rate.'),
  (v_form_id, 'Invoice Line Items', 70, 'IGST (₹)',       'gv_li_igst',   'number', false, 'editLines[].igst',          'inv_processing', 'invoice_t', 'igst',          NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, 'Auto-recalculated from taxable_value × tax_rate.'),
  (v_form_id, 'Invoice Line Items', 80, 'CGST (₹)',       'gv_li_cgst',   'number', false, 'editLines[].cgst',          'inv_processing', 'invoice_t', 'cgst',          NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, 'Auto-recalculated as IGST / 2.'),
  (v_form_id, 'Invoice Line Items', 90, 'SGST (₹)',       'gv_li_sgst',   'number', false, 'editLines[].sgst',          'inv_processing', 'invoice_t', 'sgst',          NULL, 'UPDATE/INSERT inv_processing.invoice_t line items', NULL, NULL, 'Auto-recalculated as IGST / 2.'),

  -- ── Task Close Modal ───────────────────────────────────────────────────
  (v_form_id, 'Task Close Modal', 10, 'Subject',           'gv_task_sub',   'text',    false, 'taskSubmitSub',       NULL, NULL, NULL, 'Sent as u_sub to backend function task.complete_gst_task via sysadmin.hasura_obj_exe_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Task Close Modal', 20, 'Description',       'gv_task_desc',  'textarea',false, 'taskSubmitDesc',      NULL, NULL, NULL, 'Sent as u_desc to task.complete_gst_task', NULL, NULL, NULL, NULL),
  (v_form_id, 'Task Close Modal', 30, 'Time Spent (min)',  'gv_task_time',  'number',  false, 'taskSubmitTimeSpent', NULL, NULL, NULL, 'Sent as time_spent (minutes) to task.complete_gst_task', NULL, 'Non-negative integer.', NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/gst/verification)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 16. Seed — GST Reconciliation  (/gst/reconciliation)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/gst/reconciliation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /gst/reconciliation — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Client',    'gr_client',  'select', true,  'fClient', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'GSTN',      'gr_gstn',    'select', true,  'fGstn',   NULL, NULL, NULL, NULL, NULL, NULL, 'gr_client', 'Filtered by selected client''s GSTN registrations.'),
  (v_form_id, 'Filters', 30, 'Fin Year',  'gr_fin_year','select', true,  'fFy',     NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 40, 'Month',     'gr_month',   'select', true,  'fMonth',  NULL, NULL, NULL, NULL, NULL, NULL, 'gr_fin_year', NULL),

  -- ── File Upload ────────────────────────────────────────────────────────
  (v_form_id, 'Upload', 10, 'GSTR-1 (Excel)',  'gr_gstr1',     'file', false, 'files.gstr1',    NULL, NULL, NULL, 'POST multipart upload to MinIO/S3; then trigger reconciliation backend.', NULL, NULL, NULL, 'Excel file exported from GST portal.'),
  (v_form_id, 'Upload', 20, 'GSTR-1 (PDF)',    'gr_gstr1_pdf', 'file', false, 'files.gstr1_pdf',NULL, NULL, NULL, 'POST multipart upload to MinIO/S3.', NULL, NULL, NULL, NULL),
  (v_form_id, 'Upload', 30, 'GSTR-2A (Excel)', 'gr_gstr2a',    'file', false, 'files.gstr2a',   NULL, NULL, NULL, 'POST multipart upload to MinIO/S3.', NULL, NULL, NULL, NULL),
  (v_form_id, 'Upload', 40, 'GSTR-2B (Excel)', 'gr_gstr2b',    'file', false, 'files.gstr2b',   NULL, NULL, NULL, 'POST multipart upload to MinIO/S3.', NULL, NULL, NULL, NULL),
  (v_form_id, 'Upload', 50, 'GSTR-3B (Excel)', 'gr_gstr3b',    'file', false, 'files.gstr3b',   NULL, NULL, NULL, 'POST multipart upload to MinIO/S3.', NULL, NULL, NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/gst/reconciliation)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 17. Seed — GST Credit Ledger  (/gst/credit-ledger)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/gst/credit-ledger' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /gst/credit-ledger — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',   'cl_group',   'select', false, 'fGroup',  NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',  'cl_client',  'select', true,  'fClient', NULL, NULL, NULL, NULL, NULL, NULL, 'cl_group', NULL),
  (v_form_id, 'Filters', 30, 'GSTN',    'cl_gstn',    'select', true,  'fGstn',   NULL, NULL, NULL, NULL, NULL, NULL, 'cl_client', 'Filtered by selected client''s GSTN registrations.'),
  (v_form_id, 'Filters', 40, 'Period',  'cl_period',  'select', true,  'fPeriod', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),

  -- ── Generate Filing Modal ──────────────────────────────────────────────
  (v_form_id, 'Generate Filing', 10, 'Late Fee (₹)', 'cl_late_fee', 'number', false, 'genLateFee',
   NULL, NULL, NULL,
   'Passed as late_fee to backend function via sysadmin.hasura_obj_exe_t INSERT when generating GSTR-3B filing.',
   NULL, 'Non-negative number. Default 0.', NULL,
   'Opens from "Generate Filing" modal. Other values (IGST, CGST, SGST, cess) are displayed/read-only from ledger data.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/gst/credit-ledger)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 18. Seed — GST Pending Documents  (/gst/pending-documents)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/gst/pending-documents' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /gst/pending-documents — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',     'pd_group',     'select',      false, 'groupFilter',    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',    'pd_client',    'select',      false, 'clientFilter',   NULL, NULL, NULL, NULL, NULL, NULL, 'pd_group', NULL),
  (v_form_id, 'Filters', 30, 'Bill Type', 'pd_bill_type', 'select',      false, 'billTypeFilter', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 40, 'Task',      'pd_task',      'chip-select', false, 'taskFilter',     NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Options: R (Review), C (Closed), A (All). Default R.'),

  -- ── Task Update Modal ──────────────────────────────────────────────────
  (v_form_id, 'Task Update Modal', 10, 'Status',         'pd_status',      'select',   true,  'statusValue',
   'task', 'task_t', 'sub_status',
   NULL, 'UPDATE task.task_t SET sub_status via update_task_task_t_many', NULL, NULL,
   'Sub-status LOV from common.lov_t.'),

  (v_form_id, 'Task Update Modal', 20, 'Follow-up Date', 'pd_follow_date', 'date',     false, 'followUpDate',
   'task', 'task_t', 'follow_up_date',
   NULL, 'UPDATE task.task_t SET follow_up_date via update_task_task_t_many', NULL, NULL, NULL),

  (v_form_id, 'Task Update Modal', 30, 'Time Spent (min)','pd_spend_time', 'number',   false, 'spendTime',
   'task', 'task_update_t', 'time_spent',
   'INSERT task.task_update_t (time_spent) via insert_task_task_update_t', NULL, 'Non-negative integer.', NULL, NULL),

  (v_form_id, 'Task Update Modal', 40, 'Description',    'pd_description', 'textarea', false, 'description',
   'task', 'task_update_t', 'update_text',
   'INSERT task.task_update_t (update_text) via insert_task_task_update_t', NULL, NULL, NULL, NULL),

  (v_form_id, 'Task Update Modal', 50, 'Attachment',     'pd_attach_file', 'file',     false, 'attachFile',
   'common', 'attachment_t', NULL,
   'INSERT common.attachment_t via insert_common_attachment_t; linked to task update.', NULL, NULL, NULL,
   'Optional file attachment for the task update.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/gst/pending-documents)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 19. Seed — Client Management  (/client/client-management)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/client/client-management' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /client/client-management — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Basic Info ─────────────────────────────────────────────────────────
  (v_form_id, 'Basic Info', 10, 'Legal Name',    'cm_legal_name',   'text',   true,  'clientForm.legal_name',   'party', 'party_client_t', 'legal_name',   'INSERT party.party_client_t', 'UPDATE party.party_client_t SET legal_name',   NULL, NULL, NULL),
  (v_form_id, 'Basic Info', 20, 'Trade Name',    'cm_trade_name',   'text',   false, 'clientForm.trade_name',   'party', 'party_client_t', 'trade_name',   'INSERT party.party_client_t', 'UPDATE party.party_client_t SET trade_name',   NULL, NULL, NULL),
  (v_form_id, 'Basic Info', 30, 'Computax Code', 'cm_computax',     'text',   false, 'clientForm.computax_code','party', 'party_client_t', 'computax_code','INSERT party.party_client_t', 'UPDATE party.party_client_t SET computax_code',NULL, NULL, NULL),
  (v_form_id, 'Basic Info', 40, 'Contact No',    'cm_contact_no',   'text',   false, 'clientForm.contact_no',   'party', 'party_client_t', 'contact_no',   'INSERT party.party_client_t', 'UPDATE party.party_client_t SET contact_no',   NULL, NULL, NULL),
  (v_form_id, 'Basic Info', 50, 'Date of Birth', 'cm_dob',          'date',   false, 'clientForm.date_of_birth','party', 'party_client_t', 'date_of_birth','INSERT party.party_client_t', 'UPDATE party.party_client_t SET date_of_birth',NULL, NULL, NULL),
  (v_form_id, 'Basic Info', 60, 'Group',         'cm_group',        'select', true,  'clientForm.group_id',     'party', 'party_client_t', 'group_id',     'INSERT party.party_client_t', 'UPDATE party.party_client_t SET group_id',     NULL, NULL, 'LOV: Group'),
  (v_form_id, 'Basic Info', 70, 'Org Type',      'cm_org_type',     'select', true,  'clientForm.org_type_id',  'party', 'party_client_t', 'org_type_id',  'INSERT party.party_client_t', 'UPDATE party.party_client_t SET org_type_id',  NULL, NULL, 'LOV: Org Type'),

  -- ── Contacts ───────────────────────────────────────────────────────────
  (v_form_id, 'Contacts', 10, 'Contact Type',    'cm_ct_type',     'select', true,  'contactForm.ct_type_id', 'common', 'contact_t', 'ct_type_id',  'INSERT common.contact_t', 'UPDATE common.contact_t SET ct_type_id',  NULL, NULL, 'LOV: Client Contact Type'),
  (v_form_id, 'Contacts', 20, 'Contact Person',  'cm_ct_person',   'text',   false, 'contactForm.ct_person',  'common', 'contact_t', 'ct_person',   'INSERT common.contact_t', 'UPDATE common.contact_t SET ct_person',   NULL, NULL, NULL),
  (v_form_id, 'Contacts', 30, 'Email',           'cm_ct_email',    'text',   false, 'contactForm.ct_email',   'common', 'contact_t', 'ct_email',    'INSERT common.contact_t', 'UPDATE common.contact_t SET ct_email',    'Valid email format.', NULL, NULL),
  (v_form_id, 'Contacts', 40, 'Phone Number',    'cm_ct_number',   'text',   false, 'contactForm.ct_number',  'common', 'contact_t', 'ct_number',   'INSERT common.contact_t', 'UPDATE common.contact_t SET ct_number',   NULL, NULL, NULL),
  (v_form_id, 'Contacts', 50, 'Active',          'cm_ct_active',   'toggle', false, 'contactForm.active_flag','common', 'contact_t', 'active_flag', 'INSERT common.contact_t', 'UPDATE common.contact_t SET active_flag', NULL, NULL, NULL),
  (v_form_id, 'Contacts', 60, 'Primary',         'cm_ct_primary',  'toggle', false, 'contactForm.primary_flag','common','contact_t', 'primary_flag','INSERT common.contact_t', 'UPDATE common.contact_t SET primary_flag',NULL, NULL, NULL),

  -- ── Services ───────────────────────────────────────────────────────────
  (v_form_id, 'Services', 10, 'Service',     'cm_svc_type',   'select', true,  'serviceForm.service_lov_id','party', 'party_client_t', 'service_lov_id','INSERT party services child row', 'UPDATE services row', NULL, NULL, 'LOV: Services'),
  (v_form_id, 'Services', 20, 'Start Date',  'cm_svc_start',  'date',   false, 'serviceForm.start_date',    'party', 'party_client_t', 'start_date',   'INSERT party services child row', 'UPDATE services row', NULL, NULL, NULL),
  (v_form_id, 'Services', 30, 'End Date',    'cm_svc_end',    'date',   false, 'serviceForm.end_date',      'party', 'party_client_t', 'end_date',     'INSERT party services child row', 'UPDATE services row', NULL, NULL, NULL),
  (v_form_id, 'Services', 40, 'Active',      'cm_svc_active', 'toggle', false, 'serviceForm.active_flag',   'party', 'party_client_t', 'active_flag',  'INSERT party services child row', 'UPDATE services row', NULL, NULL, NULL),

  -- ── Addresses ──────────────────────────────────────────────────────────
  (v_form_id, 'Addresses', 10, 'Address Type',    'cm_addr_type',    'select', true,  'addressForm.address_type_id','common', 'location_t', 'address_type_id', 'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, 'LOV: Client Address Type'),
  (v_form_id, 'Addresses', 20, 'Door No',         'cm_addr_door',    'text',   false, 'addressForm.door_no',        'common', 'location_t', 'door_no',          'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses', 30, 'Street',          'cm_addr_street',  'text',   false, 'addressForm.street',         'common', 'location_t', 'street',           'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses', 40, 'Area / Locality', 'cm_addr_area',    'text',   false, 'addressForm.area_locality',  'common', 'location_t', 'area_locality',    'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses', 50, 'Taluk / City',    'cm_addr_taluk',   'text',   false, 'addressForm.taluk_city',     'common', 'location_t', 'taluk_city',       'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses', 60, 'District',        'cm_addr_district','text',   false, 'addressForm.district',       'common', 'location_t', 'district',         'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses', 70, 'State',           'cm_addr_state',   'text',   false, 'addressForm.state',          'common', 'location_t', 'state',            'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses', 80, 'Pincode',         'cm_addr_pin',     'text',   false, 'addressForm.pincode',        'common', 'location_t', 'pincode',          'INSERT common.location_t', 'UPDATE common.location_t', '6-digit numeric.', NULL, NULL),
  (v_form_id, 'Addresses', 90, 'Address Line 1',  'cm_addr_ln1',     'text',   false, 'addressForm.address_line_1', 'common', 'location_t', 'address_line_1',   'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses',100, 'Address Line 2',  'cm_addr_ln2',     'text',   false, 'addressForm.address_line_2', 'common', 'location_t', 'address_line_2',   'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses',110, 'Active',          'cm_addr_active',  'toggle', false, 'addressForm.active_flag',    'common', 'location_t', 'active_flag',      'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Addresses',120, 'Is Rental',       'cm_addr_rental',  'toggle', false, 'addressForm.is_rental',      'common', 'location_t', 'is_rental',        'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, 'If true, shows rental-specific fields below.'),
  (v_form_id, 'Addresses',130, 'Landlord Name',   'cm_landlord_name','text',   false, 'addressForm.landlord_name',  'common', 'location_t', 'landlord_name',    'INSERT common.location_t', 'UPDATE common.location_t', NULL, 'cm_addr_rental', 'Visible only when is_rental=true.'),
  (v_form_id, 'Addresses',140, 'Landlord Aadhar', 'cm_landlord_aadh','text',   false, 'addressForm.landlord_aadhar','common', 'location_t', 'landlord_aadhar',  'INSERT common.location_t', 'UPDATE common.location_t', '12-digit Aadhar.', 'cm_addr_rental', NULL),
  (v_form_id, 'Addresses',150, 'Landlord Address','cm_landlord_addr','text',   false, 'addressForm.landlord_address','common','location_t', 'landlord_address', 'INSERT common.location_t', 'UPDATE common.location_t', NULL, 'cm_addr_rental', NULL),
  (v_form_id, 'Addresses',160, 'Rent Start Date', 'cm_rent_start',   'date',   false, 'addressForm.rent_start_date','common', 'location_t', 'rent_start_date',  'INSERT common.location_t', 'UPDATE common.location_t', NULL, 'cm_addr_rental', NULL),
  (v_form_id, 'Addresses',170, 'Advance (₹)',     'cm_advance_amt',  'number', false, 'addressForm.advance_amount', 'common', 'location_t', 'advance_amount',   'INSERT common.location_t', 'UPDATE common.location_t', NULL, 'cm_addr_rental', NULL),
  (v_form_id, 'Addresses',180, 'Rent (₹/month)',  'cm_rent_amt',     'number', false, 'addressForm.rent_amount',    'common', 'location_t', 'rent_amount',      'INSERT common.location_t', 'UPDATE common.location_t', NULL, 'cm_addr_rental', NULL),

  -- ── Registrations ──────────────────────────────────────────────────────
  (v_form_id, 'Registrations', 10, 'Reg Type',    'cm_reg_type',   'select', true,  'regForm.reg_type_lov_id','party', 'party_reg_typ_t', 'reg_type_lov_id','INSERT party.party_reg_typ_t', 'UPDATE party.party_reg_typ_t', NULL, NULL, 'LOV: Registration Type'),
  (v_form_id, 'Registrations', 20, 'Reg No',      'cm_reg_no',     'text',   false, 'regForm.reg_no',         'party', 'party_reg_typ_t', 'reg_no',         'INSERT party.party_reg_typ_t', 'UPDATE party.party_reg_typ_t', NULL, NULL, NULL),
  (v_form_id, 'Registrations', 30, 'Reg Date',    'cm_reg_date',   'date',   false, 'regForm.reg_date',       'party', 'party_reg_typ_t', 'reg_date',       'INSERT party.party_reg_typ_t', 'UPDATE party.party_reg_typ_t', NULL, NULL, NULL),
  (v_form_id, 'Registrations', 40, 'Start Date',  'cm_reg_start',  'date',   false, 'regForm.start_date',     'party', 'party_reg_typ_t', 'start_date',     'INSERT party.party_reg_typ_t', 'UPDATE party.party_reg_typ_t', NULL, NULL, NULL),
  (v_form_id, 'Registrations', 50, 'End Date',    'cm_reg_end',    'date',   false, 'regForm.end_date',       'party', 'party_reg_typ_t', 'end_date',       'INSERT party.party_reg_typ_t', 'UPDATE party.party_reg_typ_t', NULL, NULL, NULL),
  (v_form_id, 'Registrations', 60, 'Active',      'cm_reg_active', 'toggle', false, 'regForm.active_flag',    'party', 'party_reg_typ_t', 'active_flag',    'INSERT party.party_reg_typ_t', 'UPDATE party.party_reg_typ_t', NULL, NULL, NULL),

  -- ── Notices ────────────────────────────────────────────────────────────
  (v_form_id, 'Notices', 10, 'Notice From',       'cm_notice_from',   'select',   true,  'noticeForm.notice_from_id',  'common', 'common_notice_t', 'notice_from_id',  'INSERT common.common_notice_t', 'UPDATE common.common_notice_t', NULL, NULL, 'LOV: Notice From'),
  (v_form_id, 'Notices', 20, 'Status',            'cm_notice_status', 'select',   true,  'noticeForm.status_id',       'common', 'common_notice_t', 'status_id',       'INSERT common.common_notice_t', 'UPDATE common.common_notice_t', NULL, NULL, 'LOV: Status'),
  (v_form_id, 'Notices', 30, 'Description',       'cm_notice_desc',   'textarea', true,  'noticeForm.description',     'common', 'common_notice_t', 'description',     'INSERT common.common_notice_t', 'UPDATE common.common_notice_t', 'Required.', NULL, NULL),
  (v_form_id, 'Notices', 40, 'Notice Ref No',     'cm_notice_refno',  'text',     false, 'noticeForm.notice_ref_no',   'common', 'common_notice_t', 'notice_ref_no',   'INSERT common.common_notice_t', 'UPDATE common.common_notice_t', NULL, NULL, NULL),
  (v_form_id, 'Notices', 50, 'Notice Date',       'cm_notice_date',   'date',     false, 'noticeForm.notice_date',     'common', 'common_notice_t', 'notice_date',     'INSERT common.common_notice_t', 'UPDATE common.common_notice_t', NULL, NULL, NULL),
  (v_form_id, 'Notices', 60, 'Next Hearing Date', 'cm_hearing_date',  'date',     false, 'noticeForm.next_hearing_date','common','common_notice_t', 'next_hearing_date','INSERT common.common_notice_t', 'UPDATE common.common_notice_t', NULL, NULL, NULL),

  -- ── Key Persons ────────────────────────────────────────────────────────
  (v_form_id, 'Key Persons', 10, 'KP Master',        'cm_kp_master',   'select', false, 'kpForm.kp_master_id',       'party', 'party_kp_master_t', 'kp_master_id',       'INSERT party.party_client_kp_t link',  NULL, NULL, NULL, 'Select existing KP master or create new.'),
  (v_form_id, 'Key Persons', 20, 'Name',             'cm_kp_name',     'text',   true,  'kpForm.name',               'party', 'party_kp_master_t', 'name',               'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons', 30, 'Father Name',      'cm_kp_father',   'text',   false, 'kpForm.father_name',        'party', 'party_kp_master_t', 'father_name',        'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons', 40, 'Date of Birth',    'cm_kp_dob',      'date',   false, 'kpForm.dob',                'party', 'party_kp_master_t', 'dob',                'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons', 50, 'Aadhar',           'cm_kp_aadhar',   'text',   false, 'kpForm.aadhar',             'party', 'party_kp_master_t', 'aadhar',             'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', '12-digit numeric.', NULL, NULL),
  (v_form_id, 'Key Persons', 60, 'Gender',           'cm_kp_gender',   'select', false, 'kpForm.gender',             'party', 'party_kp_master_t', 'gender',             'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons', 70, 'PAN',              'cm_kp_pan',      'text',   false, 'kpForm.pan',                'party', 'party_kp_master_t', 'pan',                'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', '10-char PAN format.', NULL, NULL),
  (v_form_id, 'Key Persons', 80, 'PAN Name',         'cm_kp_pan_name', 'text',   false, 'kpForm.pan_name',           'party', 'party_kp_master_t', 'pan_name',           'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons', 90, 'Contact No',       'cm_kp_ct_no',    'text',   false, 'kpForm.ct_no',              'party', 'party_kp_master_t', 'ct_no',              'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',100, 'Contact Email',    'cm_kp_ct_email', 'text',   false, 'kpForm.ct_email',           'party', 'party_kp_master_t', 'ct_email',           'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', 'Valid email.', NULL, NULL),
  (v_form_id, 'Key Persons',110, 'Designation',      'cm_kp_desig',    'select', false, 'kpForm.desiganation',       'party', 'party_kp_master_t', 'desiganation',       'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, 'LOV: Key Person Designation. Note typo in field name (desiganation).'),
  (v_form_id, 'Key Persons',120, 'Sharing Ratio (%)', 'cm_kp_share',   'number', false, 'kpForm.sharing_ratio',      'party', 'party_kp_master_t', 'sharing_ratio',      'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',130, 'Capital Contribution','cm_kp_capital','number',false, 'kpForm.capital_contribution','party','party_kp_master_t', 'capital_contribution','INSERT party.party_kp_master_t','UPDATE party.party_kp_master_t',NULL,NULL, NULL),
  (v_form_id, 'Key Persons',140, 'Bank Authorization','cm_kp_bank_auth','toggle', false,'kpForm.bank_authorization', 'party', 'party_kp_master_t', 'bank_authorization',  'INSERT party.party_kp_master_t', 'UPDATE party.party_kp_master_t', NULL, NULL, NULL),
  -- KP Address (stored in common.location_t linked via ref_table=kp_master_t)
  (v_form_id, 'Key Persons',150, 'KP Door No',       'cm_kp_door',     'text',   false, 'kpForm.door_no',            'common', 'location_t', 'door_no',            'INSERT common.location_t (ref_table=kp_master_t)', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',160, 'KP Street',        'cm_kp_street',   'text',   false, 'kpForm.street',             'common', 'location_t', 'street',             'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',170, 'KP Area/Locality', 'cm_kp_area',     'text',   false, 'kpForm.area_locality',      'common', 'location_t', 'area_locality',      'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',180, 'KP Taluk/City',    'cm_kp_taluk',    'text',   false, 'kpForm.taluk_city',         'common', 'location_t', 'taluk_city',         'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',190, 'KP District',      'cm_kp_district', 'text',   false, 'kpForm.district',           'common', 'location_t', 'district',           'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',200, 'KP State',         'cm_kp_state',    'text',   false, 'kpForm.state',              'common', 'location_t', 'state',              'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',210, 'KP Pincode',       'cm_kp_pin',      'text',   false, 'kpForm.pincode',            'common', 'location_t', 'pincode',            'INSERT common.location_t', 'UPDATE common.location_t', '6-digit numeric.', NULL, NULL),
  (v_form_id, 'Key Persons',220, 'KP Address Line 1','cm_kp_adln1',    'text',   false, 'kpForm.address_line_1',     'common', 'location_t', 'address_line_1',     'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL),
  (v_form_id, 'Key Persons',230, 'KP Address Line 2','cm_kp_adln2',    'text',   false, 'kpForm.address_line_2',     'common', 'location_t', 'address_line_2',     'INSERT common.location_t', 'UPDATE common.location_t', NULL, NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/client/client-management)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 20. Seed — Client Assignment  (/client/client-assignment)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/client/client-assignment' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /client/client-assignment — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Assignment Form ────────────────────────────────────────────────────
  (v_form_id, 'Assignment Form', 10, 'Group',         'ca_group',      'select', false, 'group',         NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Filters the client list.'),
  (v_form_id, 'Assignment Form', 20, 'Client',        'ca_client',     'select', true,  'selectedClient','task', 'client_assignment_t', 'client_id',  'INSERT task.client_assignment_t', 'UPDATE task.client_assignment_t SET client_id', NULL, 'ca_group', NULL),
  (v_form_id, 'Assignment Form', 30, 'Service',       'ca_service',    'select', true,  'service',       'task', 'client_assignment_t', 'service_id', 'INSERT task.client_assignment_t', 'UPDATE task.client_assignment_t SET service_id',NULL, NULL, 'LOV: Services'),
  (v_form_id, 'Assignment Form', 40, 'Assign GST To', 'ca_assign_gst', 'select', false, 'assignGst',     'task', 'client_assignment_t', 'gst_emp_id', 'INSERT task.client_assignment_t', 'UPDATE task.client_assignment_t SET gst_emp_id',NULL, NULL, 'Employee assigned for GST.'),
  (v_form_id, 'Assignment Form', 50, 'Assign IT To',  'ca_assign_it',  'select', false, 'assignIt',      'task', 'client_assignment_t', 'it_emp_id',  'INSERT task.client_assignment_t', 'UPDATE task.client_assignment_t SET it_emp_id', NULL, NULL, 'Employee assigned for Income Tax.'),
  (v_form_id, 'Assignment Form', 60, 'Complexity',    'ca_complexity', 'select', false, 'complexVal',    'task', 'client_assignment_t', 'complexity', 'INSERT task.client_assignment_t', 'UPDATE task.client_assignment_t SET complexity', NULL, NULL, 'LOV: Complexity level.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/client/client-assignment)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 21. Seed — Client Requirements  (/client/requirements)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/client/requirements' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /client/requirements — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Group',   'req_group',  'select', false, 'selectedGroup',  NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 20, 'Client',  'req_client', 'select', true,  'selectedClient', NULL, NULL, NULL, NULL, NULL, NULL, 'req_group', NULL),

  -- ── Document Requirements ──────────────────────────────────────────────
  (v_form_id, 'Document Requirements', 10, 'Business Type', 'req_biz_type', 'select', true,  'addReqBizId',  'party', 'party_doc_business_t', 'biz_type_id',  'INSERT party.party_doc_business_t link', NULL, NULL, NULL, 'Selects which business type to attach the doc requirement to.'),
  (v_form_id, 'Document Requirements', 20, 'Doc Type',      'req_doc_type', 'select', true,  'addReqDocId',  'party', 'party_doc_business_t', 'doc_type_id',  'INSERT party.party_doc_business_t link', NULL, NULL, 'req_biz_type', 'Filtered by business type. LOV from doc type master.'),

  -- ── Asset Form ─────────────────────────────────────────────────────────
  (v_form_id, 'Asset Form', 10, 'Asset Name',     'req_asset_name',    'text',   true,  'assetName',         'party', 'party_client_asset_t', 'asset_name',    'INSERT party.party_client_asset_t', 'UPDATE party.party_client_asset_t', NULL, NULL, 'Duplicate check via normalized_asset_name.'),
  (v_form_id, 'Asset Form', 20, 'Asset Type',     'req_asset_type',    'select', true,  'assetTypeId',       'party', 'party_client_asset_t', 'asset_type_id', 'INSERT party.party_client_asset_t', 'UPDATE party.party_client_asset_t', NULL, NULL, 'LOV: Asset Type. Varies with panel mode (Property/Vehicle/etc.).'),
  (v_form_id, 'Asset Form', 30, 'Purchase Date',  'req_asset_pdate',   'date',   true,  'assetPurchaseDate', 'party', 'party_client_asset_t', 'purchase_date', 'INSERT party.party_client_asset_t', 'UPDATE party.party_client_asset_t', NULL, NULL, NULL),
  (v_form_id, 'Asset Form', 40, 'Sold Date',      'req_asset_sdate',   'date',   false, 'assetSoldDate',     'party', 'party_client_asset_t', 'sold_date',     'INSERT party.party_client_asset_t', 'UPDATE party.party_client_asset_t', NULL, NULL, 'Optional — fill when asset is sold.'),
  (v_form_id, 'Asset Form', 50, 'Purchase From',  'req_asset_pfrom',   'text',   false, 'assetPurchaseFrom', 'party', 'party_client_asset_t', 'purchase_from', 'INSERT party.party_client_asset_t', 'UPDATE party.party_client_asset_t', NULL, NULL, NULL),
  (v_form_id, 'Asset Form', 60, 'GSTN',           'req_asset_gstn',    'text',   false, 'assetGstn',         'party', 'party_client_asset_t', 'gstn',          'INSERT party.party_client_asset_t', 'UPDATE party.party_client_asset_t', 'GSTN format: 15 chars.', NULL, NULL),

  -- ── Investment Form ────────────────────────────────────────────────────
  (v_form_id, 'Investment Form', 10, 'Investment Type','req_inv_type',    'select', true,  'investTypeId',    'party', 'party_client_investment_t', 'investment_type_id','INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, NULL, 'LOV: Investment Type.'),
  (v_form_id, 'Investment Form', 20, 'Name',           'req_inv_name',    'text',   true,  'investName',      'party', 'party_client_investment_t', 'name',             'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, NULL, NULL),
  (v_form_id, 'Investment Form', 30, 'PAN',            'req_inv_pan',     'text',   false, 'investPan',       'party', 'party_client_investment_t', 'pan',              'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', '10-char PAN.', NULL, NULL),
  (v_form_id, 'Investment Form', 40, 'Account No',     'req_inv_acc_no',  'text',   false, 'investAccNo',     'party', 'party_client_investment_t', 'acc_no',           'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, NULL, 'Required for FD type; triggers bank/branch selection.'),
  (v_form_id, 'Investment Form', 50, 'Amount (₹)',     'req_inv_amount',  'number', false, 'investAmount',    'party', 'party_client_investment_t', 'amount',           'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, NULL, NULL),
  (v_form_id, 'Investment Form', 60, 'Bank',           'req_inv_bank',    'select', false, 'investBankId',    'party', 'party_client_investment_t', 'bank_id',          'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, 'req_inv_acc_no', 'FD only.'),
  (v_form_id, 'Investment Form', 70, 'Branch',         'req_inv_branch',  'select', false, 'investBranchId',  'party', 'party_client_investment_t', 'branch_id',        'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, 'req_inv_bank', 'FD only.'),
  (v_form_id, 'Investment Form', 80, 'Start Date',     'req_inv_start',   'date',   false, 'investStartDate', 'party', 'party_client_investment_t', 'start_date',       'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, NULL, NULL),
  (v_form_id, 'Investment Form', 90, 'End Date',       'req_inv_end',     'date',   false, 'investEndDate',   'party', 'party_client_investment_t', 'end_date',         'INSERT party.party_client_investment_t', 'UPDATE party.party_client_investment_t', NULL, NULL, NULL),

  -- ── Stock Form ─────────────────────────────────────────────────────────
  (v_form_id, 'Stock Form', 10, 'Stock Name',  'req_stk_name',  'text',   true,  'stockName',  'party', 'party_stock_t', 'stock_name',  'INSERT party.party_stock_t', 'UPDATE party.party_stock_t', NULL, NULL, NULL),
  (v_form_id, 'Stock Form', 20, 'Quantity',    'req_stk_qty',   'number', false, 'stockQty',   'party', 'party_stock_t', 'quantity',    'INSERT party.party_stock_t', 'UPDATE party.party_stock_t', NULL, NULL, NULL),
  (v_form_id, 'Stock Form', 30, 'Value (₹)',   'req_stk_value', 'number', false, 'stockValue', 'party', 'party_stock_t', 'stock_value', 'INSERT party.party_stock_t', 'UPDATE party.party_stock_t', NULL, NULL, NULL),
  (v_form_id, 'Stock Form', 40, 'Date',        'req_stk_date',  'date',   false, 'stockDate',  'party', 'party_stock_t', 'stock_date',  'INSERT party.party_stock_t', 'UPDATE party.party_stock_t', NULL, NULL, NULL),

  -- ── Bank Account Form ──────────────────────────────────────────────────
  (v_form_id, 'Bank Account Form', 10, 'Bank (Institution)', 'req_bacc_bank',    'select', true,  'bankAccInsId',   'fins', 'account_t', 'fin_ins_id',  'INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, NULL),
  (v_form_id, 'Bank Account Form', 20, 'Branch',             'req_bacc_branch',  'select', true,  'bankAccBranchId','fins', 'account_t', 'branch_id',   'INSERT fins.account_t', 'UPDATE fins.account_t', NULL, 'req_bacc_bank', NULL),
  (v_form_id, 'Bank Account Form', 30, 'Account Type',       'req_bacc_type',    'select', true,  'bankAccTypeId',  'fins', 'account_t', 'acc_type_id', 'INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, 'LOV: Account Type.'),
  (v_form_id, 'Bank Account Form', 40, 'Account Number',     'req_bacc_num',     'text',   true,  'bankAccNum',     'fins', 'account_t', 'acc_number',  'INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, NULL),
  (v_form_id, 'Bank Account Form', 50, 'Email',              'req_bacc_email',   'text',   false, 'bankAccEmail',   'fins', 'account_t', 'email',       'INSERT fins.account_t', 'UPDATE fins.account_t', 'Valid email.', NULL, NULL),
  (v_form_id, 'Bank Account Form', 60, 'Net Banking Pwd',    'req_bacc_pwd',     'text',   false, 'bankAccPwd',     'fins', 'account_t', 'net_banking_pwd', 'INSERT fins.account_t','UPDATE fins.account_t', NULL, NULL, 'Stored encrypted; handle with care.'),
  (v_form_id, 'Bank Account Form', 70, 'OD/CC Limit (₹)',   'req_bacc_od',      'number', false, 'bankAccOdLimit', 'fins', 'account_t', 'od_cc_limit', 'INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, 'Applicable for OD/CC account types.'),
  (v_form_id, 'Bank Account Form', 80, 'Stmt Subject',       'req_bacc_subj',    'text',   false, 'bankAccStmtSub', 'fins', 'account_t', 'stmt_subject','INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, 'Email subject pattern used to auto-match statements.'),
  (v_form_id, 'Bank Account Form', 90, 'Vehicle No',         'req_bacc_veh',     'text',   false, 'bankAccVehicleNo','fins','account_t', 'vehicle_no',  'INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, 'Applicable for CV Loan type.'),
  (v_form_id, 'Bank Account Form',100, 'CV Loan Type',       'req_bacc_cv',      'select', false, 'bankAccCvLoan',  'fins', 'account_t', 'cv_loan_type','INSERT fins.account_t', 'UPDATE fins.account_t', NULL, NULL, 'Applicable for CV Loan account type.'),
  (v_form_id, 'Bank Account Form',110, 'Repayment Schedule', 'req_bacc_repay',   'file',   false, 'bankAccRepayFile','fins','account_t', NULL,          'Upload repayment schedule Excel file via POST to MinIO; triggers backend import.', NULL, NULL, NULL,
   'Excel file with loan repayment schedule.'),

  -- ── Payment Form ───────────────────────────────────────────────────────
  (v_form_id, 'Payment Form', 10, 'Acc No',       'req_pay_accno',  'text',   false, 'payAccNo',   'fins', 'account_t', 'acc_number',  NULL, NULL, NULL, NULL, 'Account no for manual linking (cross-bank payments).'),
  (v_form_id, 'Payment Form', 20, 'Bank',         'req_pay_bank',   'select', true,  'payBankId',  'fins', 'account_t', 'fin_ins_id',  'INSERT party.party_client_asset_t (sale_receipt linked)','UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Payment Form', 30, 'Branch',       'req_pay_branch', 'select', false, 'payBranchId','fins', 'account_t', 'branch_id',   NULL, NULL, NULL, 'req_pay_bank', NULL),
  (v_form_id, 'Payment Form', 40, 'Amount (₹)',   'req_pay_amount', 'number', true,  'payAmount',  'party','party_client_asset_t','payment_amount',NULL,'UPDATE party.party_client_asset_t', NULL, NULL, NULL),
  (v_form_id, 'Payment Form', 50, 'Mode',         'req_pay_mode',   'select', false, 'payModeId',  'party','party_client_asset_t','payment_mode_id',NULL,'UPDATE', NULL, NULL, 'LOV: Payment Mode.'),
  (v_form_id, 'Payment Form', 60, 'Ref No',       'req_pay_refno',  'text',   false, 'payRefNo',   'party','party_client_asset_t','payment_ref_no', NULL,'UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Payment Form', 70, 'Date',         'req_pay_date',   'date',   false, 'payDate',    'party','party_client_asset_t','payment_date',   NULL,'UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Payment Form', 80, 'CV Loan Type', 'req_pay_cv',     'select', false, 'payCvLoan',  'party','party_client_asset_t','cv_loan_type',   NULL,'UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Payment Form', 90, 'Attachment',   'req_pay_file',   'file',   false, 'payFile',    'common','attachment_t',       NULL,             'INSERT common.attachment_t linked to payment.', NULL, NULL, NULL, 'Payment proof document.'),

  -- ── Sale Receipt Form ──────────────────────────────────────────────────
  (v_form_id, 'Sale Receipt Form', 10, 'Mode',       'req_rcp_mode',   'select', true,  'rcpMode',    'party','party_client_asset_t','receipt_mode',   NULL, 'UPDATE', 'CASH or EFT.', NULL, NULL),
  (v_form_id, 'Sale Receipt Form', 20, 'Date',       'req_rcp_date',   'date',   true,  'rcpDate',    'party','party_client_asset_t','receipt_date',   NULL, 'UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Sale Receipt Form', 30, 'Amount (₹)', 'req_rcp_amount', 'number', true,  'rcpAmount',  'party','party_client_asset_t','receipt_amount', NULL, 'UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Sale Receipt Form', 40, 'Bank',       'req_rcp_bank',   'select', false, 'rcpBankId',  'fins', 'fin_ins_t',           'fin_ins_id',     NULL, NULL, NULL, NULL, 'EFT mode only.'),
  (v_form_id, 'Sale Receipt Form', 50, 'Branch',     'req_rcp_branch', 'select', false, 'rcpBranchId','fins', 'fin_ins_branch_t',    'branch_id',      NULL, NULL, NULL, 'req_rcp_bank', NULL),
  (v_form_id, 'Sale Receipt Form', 60, 'Account',    'req_rcp_acc',    'select', false, 'rcpAccId',   'fins', 'account_t',           'acc_id',         NULL, NULL, NULL, 'req_rcp_branch', NULL),
  (v_form_id, 'Sale Receipt Form', 70, 'Ref No',     'req_rcp_refno',  'text',   false, 'rcpRefNo',   'party','party_client_asset_t','receipt_ref_no', NULL, 'UPDATE', NULL, NULL, NULL),
  (v_form_id, 'Sale Receipt Form', 80, 'Other Acc No','req_rcp_other', 'text',   false, 'rcpOtherAccNo','party','party_client_asset_t','other_acc_no',  NULL, 'UPDATE', NULL, 'req_rcp_mode', 'Visible when rcpIsOther=true.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/client/requirements)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 22. Seed — Communication — Mails  (/communication/mails)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/communication/mails' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /communication/mails — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Filters ────────────────────────────────────────────────────────────
  (v_form_id, 'Filters', 10, 'Status',       'ml_status',      'multi-select', false, 'selectedStatus',    NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Options: Open/Closed/etc.'),
  (v_form_id, 'Filters', 20, 'Sub Status',   'ml_sub_status',  'multi-select', false, 'selectedSubStatus', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 30, 'Assigned To',  'ml_assigned_to', 'multi-select', false, 'selectedAssignedTo',NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Filters', 40, 'Search Text',  'ml_search_text', 'text',         false, 'searchText',        NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Client-side search over subject, body, sender.'),
  (v_form_id, 'Filters', 50, 'Has Attachment','ml_has_attach', 'toggle',       false, 'hasAttachmentsOnly',NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),

  -- ── Mail Detail Actions ─────────────────────────────────────────────────
  (v_form_id, 'Mail Detail', 10, 'Assign To',  'ml_edit_assign', 'select', false, 'editableAssignedTo',
   'comms', 'comms_emails_t', 'assigned_to',
   NULL, 'UPDATE comms.comms_emails_t SET assigned_to via update_comms_emails_t_many', NULL, NULL, NULL),

  (v_form_id, 'Mail Detail', 20, 'Status',     'ml_edit_status', 'select', false, 'editableStatus',
   'comms', 'comms_emails_t', 'status',
   NULL, 'UPDATE comms.comms_emails_t SET status via update_comms_emails_t_many', NULL, NULL, NULL),

  (v_form_id, 'Mail Detail', 30, 'Is Junk',    'ml_edit_junk',   'toggle', false, 'editableJunk',
   'comms', 'comms_emails_t', 'is_junk',
   NULL, 'UPDATE comms.comms_emails_t SET is_junk via update_comms_emails_t_many', NULL, NULL, NULL),

  -- ── Mail Update Modal ──────────────────────────────────────────────────
  (v_form_id, 'Mail Update Modal', 10, 'Update Text', 'ml_upd_text', 'textarea', true, 'updateText',
   'comms', 'comms_email_repy_upts_t', 'reply_text',
   'INSERT comms.comms_email_repy_upts_t', NULL, 'Required.', NULL, NULL),

  -- ── Reply Modal ────────────────────────────────────────────────────────
  (v_form_id, 'Reply Modal', 10, 'Reply Content',  'ml_reply_body',   'textarea', true,  'replyContent',    NULL, NULL, NULL, 'Send via backend email API.', NULL, NULL, NULL, NULL),
  (v_form_id, 'Reply Modal', 20, 'Reply All',      'ml_reply_all',    'toggle',   false, 'replyAll',        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Reply Modal', 30, 'Attachments',    'ml_reply_attach', 'file',     false, 'replyAttachments',NULL, NULL, NULL, 'Sent as multipart/form-data to backend email API.', NULL, NULL, NULL, 'Multiple files allowed.'),

  -- ── Compose Modal ──────────────────────────────────────────────────────
  (v_form_id, 'Compose Modal', 10, 'Group',       'ml_cmp_group',  'select',      false, 'composeGroup',   NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Filters client and contacts list.'),
  (v_form_id, 'Compose Modal', 20, 'Client',      'ml_cmp_client', 'select',      false, 'composeClient',  NULL, NULL, NULL, NULL, NULL, NULL, 'ml_cmp_group', NULL),
  (v_form_id, 'Compose Modal', 30, 'To',          'ml_cmp_to',     'multi-select',true,  'composeToList',  NULL, NULL, NULL, 'Send via backend compose email API.',NULL, NULL, NULL, 'Recipient emails. Contact list filtered by client.'),
  (v_form_id, 'Compose Modal', 40, 'CC',          'ml_cmp_cc',     'multi-select',false, 'composeCcList',  NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Compose Modal', 50, 'Subject',     'ml_cmp_subject','text',        true,  'composeSubject', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Compose Modal', 60, 'Body',        'ml_cmp_body',   'textarea',    false, 'composeBody',    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Compose Modal', 70, 'Attachments', 'ml_cmp_attach', 'file',        false, 'composeAttachments',NULL,NULL, NULL, NULL, NULL, NULL, NULL, 'Multiple files allowed.'),

  -- ── Create Task Modal ──────────────────────────────────────────────────
  (v_form_id, 'Create Task Modal', 10, 'Group',          'ml_tk_group',   'select', true,  'taskGroup',      NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal', 20, 'Client',         'ml_tk_client',  'select', true,  'taskClient',     'task', 'task_t', 'client_id',      'INSERT task.task_t', NULL, NULL, 'ml_tk_group', NULL),
  (v_form_id, 'Create Task Modal', 30, 'Service',        'ml_tk_service', 'select', true,  'taskService',    'task', 'task_t', 'service_id',     'INSERT task.task_t', NULL, NULL, NULL, 'LOV: Services'),
  (v_form_id, 'Create Task Modal', 40, 'Assigned To',    'ml_tk_assign',  'select', true,  'taskAssignedTo', 'task', 'task_t', 'assigned_to_id', 'INSERT task.task_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal', 50, 'Status',         'ml_tk_status',  'select', true,  'taskStatus',     'task', 'task_t', 'status',         'INSERT task.task_t', NULL, NULL, NULL, 'LOV: Task Status'),
  (v_form_id, 'Create Task Modal', 60, 'Target Date',    'ml_tk_tdate',   'date',   false, 'taskTargetDate', 'task', 'task_t', 'target_date',    'INSERT task.task_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal', 70, 'Fin Year',       'ml_tk_fy',      'select', false, 'taskFinYear',    'task', 'task_t', 'fin_year',       'INSERT task.task_t', NULL, 'Required for FY-based services.', 'ml_tk_service', NULL),
  (v_form_id, 'Create Task Modal', 80, 'Period',         'ml_tk_period',  'select', false, 'taskPeriod',     'task', 'task_t', 'period',         'INSERT task.task_t', NULL, 'Required for period-based services.', 'ml_tk_service', NULL),
  (v_form_id, 'Create Task Modal', 90, 'Is Sub-Task',    'ml_tk_sub',     'toggle', false, 'taskSubTask',    NULL,   NULL,     NULL,             NULL, NULL, NULL, NULL, 'If true, shows parent task selector.'),
  (v_form_id, 'Create Task Modal',100, 'Parent Task',    'ml_tk_parent',  'select', false, 'taskParentTask', 'task', 'task_t', 'parent_task_id', 'INSERT task.task_t', NULL, NULL, 'ml_tk_sub', 'Visible only when is sub-task toggle is on.'),
  (v_form_id, 'Create Task Modal',110, 'Subject',        'ml_tk_subject', 'text',   true,  'taskSubject',    'task', 'task_t', 'subject',        'INSERT task.task_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal',120, 'Description',    'ml_tk_desc',    'textarea',false,'taskDescription','task', 'task_t', 'description',    'INSERT task.task_t', NULL, NULL, NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/communication/mails)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 23. Seed — Communication — Unassigned Mails  (/communication/unassigned-mails)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/communication/unassigned-mails' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /communication/unassigned-mails — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Assign Modal ───────────────────────────────────────────────────────
  (v_form_id, 'Assign Modal', 10, 'Assign To', 'um_assign_to', 'select', true,  'assignTo',
   'comms', 'comms_emails_t', 'assigned_to',
   NULL, 'UPDATE comms.comms_emails_t SET assigned_to via update_comms_emails_t_by_pk', NULL, NULL, NULL),

  (v_form_id, 'Assign Modal', 20, 'Status', 'um_status', 'select', true, 'statusId',
   'comms', 'comms_emails_t', 'status',
   NULL, 'UPDATE comms.comms_emails_t SET status via update_comms_emails_t_by_pk', NULL, NULL, NULL),

  (v_form_id, 'Assign Modal', 30, 'Is Junk', 'um_junk', 'toggle', false, 'isJunk',
   'comms', 'comms_emails_t', 'is_junk',
   NULL, 'UPDATE comms.comms_emails_t SET is_junk via update_comms_emails_t_by_pk', NULL, NULL, NULL),

  (v_form_id, 'Assign Modal', 40, 'Penalty', 'um_penalty', 'number', false, 'penalty',
   'comms', 'comms_email_repy_upts_t', 'penalty',
   'INSERT comms.comms_email_repy_upts_t', NULL, 'Non-negative number.', NULL, NULL),

  (v_form_id, 'Assign Modal', 50, 'Reason / Update', 'um_reason', 'textarea', false, 'reason',
   'comms', 'comms_email_repy_upts_t', 'reply_text',
   'INSERT comms.comms_email_repy_upts_t', NULL, NULL, NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/communication/unassigned-mails)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 24. Seed — Communication — Calls  (/communication/calls)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/communication/calls' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /communication/calls — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Call Update Modal ──────────────────────────────────────────────────
  (v_form_id, 'Call Update Modal', 10, 'Update Text', 'cl_upd_text',   'textarea', true,  'updateText',   'comms', 'comms_call_upts_t',  'update_text', 'INSERT comms.comms_call_upts_t', NULL, 'Required.', NULL, NULL),
  (v_form_id, 'Call Update Modal', 20, 'Status',      'cl_upd_status', 'select',   false, 'updateStatus', 'comms', 'comms_call_logs_t',  'status',      NULL, 'UPDATE comms.comms_call_logs_t SET status', NULL, NULL, 'Status of the call log.'),

  -- ── Create Task Modal ──────────────────────────────────────────────────
  (v_form_id, 'Create Task Modal', 10, 'Group',        'cl_tk_group',   'select',  true,  'taskGroup',      NULL,   NULL,     NULL,             NULL, NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal', 20, 'Client',       'cl_tk_client',  'select',  true,  'taskClient',     'task', 'task_t', 'client_id',      'INSERT task.task_t', NULL, NULL, 'cl_tk_group', NULL),
  (v_form_id, 'Create Task Modal', 30, 'Target Date',  'cl_tk_tdate',   'date',    false, 'taskTargetDate', 'task', 'task_t', 'target_date',    'INSERT task.task_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal', 40, 'Service',      'cl_tk_service', 'select',  true,  'taskService',    'task', 'task_t', 'service_id',     'INSERT task.task_t', NULL, NULL, NULL, 'LOV: Services'),
  (v_form_id, 'Create Task Modal', 50, 'Assigned To',  'cl_tk_assign',  'select',  true,  'taskAssignedTo', 'task', 'task_t', 'assigned_to_id', 'INSERT task.task_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal', 60, 'Status',       'cl_tk_status',  'select',  true,  'taskStatus',     'task', 'task_t', 'status',         'INSERT task.task_t', NULL, NULL, NULL, 'LOV: Task Status'),
  (v_form_id, 'Create Task Modal', 70, 'Fin Year',     'cl_tk_fy',      'select',  false, 'taskFinYear',    'task', 'task_t', 'fin_year',       'INSERT task.task_t', NULL, 'Required for FY-based services.', 'cl_tk_service', NULL),
  (v_form_id, 'Create Task Modal', 80, 'Period',       'cl_tk_period',  'select',  false, 'taskPeriod',     'task', 'task_t', 'period',         'INSERT task.task_t', NULL, 'Required for period-based services.', 'cl_tk_service', NULL),
  (v_form_id, 'Create Task Modal', 90, 'Is Sub-Task',  'cl_tk_sub',     'toggle',  false, 'taskSubTask',    NULL,   NULL,     NULL,             NULL, NULL, NULL, NULL, 'If true, shows parent task selector.'),
  (v_form_id, 'Create Task Modal',100, 'Parent Task',  'cl_tk_parent',  'select',  false, 'taskParentTask', 'task', 'task_t', 'parent_task_id', 'INSERT task.task_t', NULL, NULL, 'cl_tk_sub', 'Visible only when sub-task toggle is on.'),
  (v_form_id, 'Create Task Modal',110, 'Subject',      'cl_tk_subject', 'text',    true,  'taskSubject',    'task', 'task_t', 'subject',        'INSERT task.task_t', NULL, NULL, NULL, NULL),
  (v_form_id, 'Create Task Modal',120, 'Description',  'cl_tk_desc',    'textarea',false, 'taskDescription','task','task_t', 'description',    'INSERT task.task_t', NULL, NULL, NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/communication/calls)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 25. Seed — Utilities — XML Converter  (/utilities/xml-converter)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/utilities/xml-converter' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /utilities/xml-converter — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  (v_form_id, 'Upload', 10, 'Conversion Type', 'xc_type', 'select', true,  'type',
   NULL, NULL, NULL,
   'Passed as query param to backend POST /api/xml-converter to select conversion mode.',
   NULL, NULL, NULL, 'E.g. e-Invoice JSON to Excel, GSTR XML to Excel, etc.'),

  (v_form_id, 'Upload', 20, 'File', 'xc_file', 'file', true, 'file',
   NULL, NULL, NULL,
   'POST multipart to backend /api/xml-converter; result is a downloadable file (Excel/JSON).',
   NULL, 'XML or JSON file depending on type.', 'xc_type', NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/utilities/xml-converter)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 26. Seed — Utilities — Trade Name Extractor  (/utilities/trade-name-extractor)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/utilities/trade-name-extractor' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /utilities/trade-name-extractor — not found in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  (v_form_id, 'Upload', 10, 'File', 'tne_file', 'file', true, 'file',
   NULL, NULL, NULL,
   'POST multipart to backend /api/trade-name-extractor; returns extracted trade names as downloadable Excel.',
   NULL, 'Excel or CSV file containing entity/trade names.', NULL, NULL)

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/utilities/trade-name-extractor)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 27. Seed — HR — Employee Profile  (/hr/employee-profile)
-- NOTE: This route is not registered in form_t; the DO block will
--       raise a NOTICE and skip gracefully.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/hr/employee-profile' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /hr/employee-profile — not found in form_t (not a registered form route)'; RETURN; END IF;

  INSERT INTO sysadmin.form_field_t
    (form_id, form_section, display_order, field_name, field_id, field_type,
     is_required, state_variable,
     db_schema, table_name, column_name,
     insert_logic, update_logic, validation_notes, dependencies, remarks)
  VALUES

  -- ── Employee Profile ───────────────────────────────────────────────────
  (v_form_id, 'Employee Profile', 10, 'First Name',     'ep_first_name',    'text',   true,  'profileForm.first_name',    'hr', 'employee_t', 'first_name',    'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 20, 'Middle Name',    'ep_middle_name',   'text',   false, 'profileForm.middle_name',   'hr', 'employee_t', 'middle_name',   'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 30, 'Last Name',      'ep_last_name',     'text',   true,  'profileForm.last_name',     'hr', 'employee_t', 'last_name',     'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 40, 'Date of Birth',  'ep_dob',           'date',   false, 'profileForm.date_of_birth', 'hr', 'employee_t', 'date_of_birth', 'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 50, 'Sex',            'ep_sex',           'select', false, 'profileForm.sex',           'hr', 'employee_t', 'sex',           'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 60, 'Blood Type',     'ep_blood_type',    'select', false, 'profileForm.blood_type',    'hr', 'employee_t', 'blood_type',    'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 70, 'Marital Status', 'ep_marital',       'select', false, 'profileForm.marital_status','hr', 'employee_t', 'marital_status','INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 80, 'Contact No',     'ep_ct_number',     'text',   false, 'profileForm.ct_number',     'hr', 'employee_t', 'ct_number',     'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),
  (v_form_id, 'Employee Profile', 90, 'Contact Email',  'ep_ct_email',      'text',   false, 'profileForm.ct_email',      'hr', 'employee_t', 'ct_email',      'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', 'Valid email.', NULL, NULL),
  (v_form_id, 'Employee Profile',100, 'PAN',            'ep_pan',           'text',   false, 'profileForm.pan',           'hr', 'employee_t', 'pan',           'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', '10-char PAN.', NULL, NULL),
  (v_form_id, 'Employee Profile',110, 'Employee Type',  'ep_emp_type',      'select', false, 'profileForm.emp_type_id',   'hr', 'employee_t', 'emp_type_id',   'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, 'LOV: Employee Type'),
  (v_form_id, 'Employee Profile',120, 'Employee No',    'ep_emp_number',    'text',   false, 'profileForm.emp_number',    'hr', 'employee_t', 'emp_number',    'INSERT hr.emp_change_request_t', 'UPDATE hr.emp_change_request_t', NULL, NULL, NULL),

  -- ── Contacts ───────────────────────────────────────────────────────────
  (v_form_id, 'Contacts', 10, 'Contact Type',   'ep_ct_type',    'select', true,  'contactForm.ct_type_id', 'common', 'contact_t', 'ct_type_id',  'INSERT common.contact_t', 'UPDATE common.contact_t', NULL, NULL, NULL),
  (v_form_id, 'Contacts', 20, 'Contact Person', 'ep_ct_person',  'text',   false, 'contactForm.ct_person',  'common', 'contact_t', 'ct_person',   'INSERT common.contact_t', 'UPDATE common.contact_t', NULL, NULL, NULL),
  (v_form_id, 'Contacts', 30, 'Phone',          'ep_ct_number2', 'text',   false, 'contactForm.ct_number',  'common', 'contact_t', 'ct_number',   'INSERT common.contact_t', 'UPDATE common.contact_t', NULL, NULL, NULL),
  (v_form_id, 'Contacts', 40, 'Email',          'ep_ct_email2',  'text',   false, 'contactForm.ct_email',   'common', 'contact_t', 'ct_email',    'INSERT common.contact_t', 'UPDATE common.contact_t', 'Valid email.', NULL, NULL),
  (v_form_id, 'Contacts', 50, 'Primary',        'ep_ct_primary', 'toggle', false, 'contactForm.primary_flag','common','contact_t', 'primary_flag','INSERT common.contact_t', 'UPDATE common.contact_t', NULL, NULL, NULL),

  -- ── Address ────────────────────────────────────────────────────────────
  (v_form_id, 'Address', 10, 'Address Type',  'ep_addr_type',    'select', false, 'addressForm.address_type_id','common','location_t','address_type_id','INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 20, 'Door No',       'ep_addr_door',    'text',   false, 'addressForm.door_no',        'common','location_t','door_no',         'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 30, 'Street',        'ep_addr_street',  'text',   false, 'addressForm.street',         'common','location_t','street',          'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 40, 'Address Line 1','ep_addr_ln1',     'text',   false, 'addressForm.address_line_1', 'common','location_t','address_line_1',  'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 50, 'Address Line 2','ep_addr_ln2',     'text',   false, 'addressForm.address_line_2', 'common','location_t','address_line_2',  'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 60, 'Area/Locality', 'ep_addr_area',    'text',   false, 'addressForm.area_locality',  'common','location_t','area_locality',   'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 70, 'District',      'ep_addr_district','text',   false, 'addressForm.district',       'common','location_t','district',        'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 80, 'Taluk/City',    'ep_addr_taluk',   'text',   false, 'addressForm.taluk_city',     'common','location_t','taluk_city',      'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address', 90, 'Post',          'ep_addr_post',    'text',   false, 'addressForm.post',           'common','location_t','post',            'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address',100, 'State',         'ep_addr_state',   'text',   false, 'addressForm.state',          'common','location_t','state',           'INSERT common.location_t','UPDATE common.location_t',NULL,NULL,NULL),
  (v_form_id, 'Address',110, 'Pincode',       'ep_addr_pin',     'text',   false, 'addressForm.pincode',        'common','location_t','pincode',         'INSERT common.location_t','UPDATE common.location_t','6-digit numeric.',NULL,NULL),

  -- ── Qualification ──────────────────────────────────────────────────────
  (v_form_id, 'Qualification', 10, 'Qualification',      'ep_qual',        'text',   false, 'qualForm.qualification',     'hr', 'emp_qualification_t', 'qualification',    'INSERT hr.emp_qualification_t', 'UPDATE hr.emp_qualification_t', NULL, NULL, NULL),
  (v_form_id, 'Qualification', 20, 'University / Board', 'ep_univ',        'text',   false, 'qualForm.university_board',  'hr', 'emp_qualification_t', 'university_board', 'INSERT hr.emp_qualification_t', 'UPDATE hr.emp_qualification_t', NULL, NULL, NULL),
  (v_form_id, 'Qualification', 30, 'Institution',        'ep_institution', 'text',   false, 'qualForm.institution',       'hr', 'emp_qualification_t', 'institution',      'INSERT hr.emp_qualification_t', 'UPDATE hr.emp_qualification_t', NULL, NULL, NULL),
  (v_form_id, 'Qualification', 40, 'Percentage',         'ep_percentage',  'number', false, 'qualForm.percentage',        'hr', 'emp_qualification_t', 'percentage',       'INSERT hr.emp_qualification_t', 'UPDATE hr.emp_qualification_t', NULL, NULL, NULL),
  (v_form_id, 'Qualification', 50, 'Grade',              'ep_grade',       'text',   false, 'qualForm.grade',             'hr', 'emp_qualification_t', 'grade',            'INSERT hr.emp_qualification_t', 'UPDATE hr.emp_qualification_t', NULL, NULL, NULL),
  (v_form_id, 'Qualification', 60, 'Month/Year Passing', 'ep_passing',     'text',   false, 'qualForm.month_year_passing','hr', 'emp_qualification_t', 'month_year_passing','INSERT hr.emp_qualification_t','UPDATE hr.emp_qualification_t',NULL, NULL, 'Format: MM/YYYY.')

  ON CONFLICT (form_id, field_id) DO UPDATE
    SET form_section      = EXCLUDED.form_section,
        display_order     = EXCLUDED.display_order,
        field_name        = EXCLUDED.field_name,
        field_type        = EXCLUDED.field_type,
        is_required       = EXCLUDED.is_required,
        state_variable    = EXCLUDED.state_variable,
        db_schema         = EXCLUDED.db_schema,
        table_name        = EXCLUDED.table_name,
        column_name       = EXCLUDED.column_name,
        insert_logic      = EXCLUDED.insert_logic,
        update_logic      = EXCLUDED.update_logic,
        validation_notes  = EXCLUDED.validation_notes,
        dependencies      = EXCLUDED.dependencies,
        remarks           = EXCLUDED.remarks,
        last_updated_date = NOW();

  RAISE NOTICE 'form_field_t: seeded % fields for form_id=% (/hr/employee-profile)',
    (SELECT COUNT(*) FROM sysadmin.form_field_t WHERE form_id = v_form_id), v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 28. Verification query — uncomment to inspect after running
-- ---------------------------------------------------------------------------
-- SELECT
--   ff.field_reg_id,
--   ft.form_name,
--   ft.form_route,
--   ff.form_section,
--   ff.display_order,
--   ff.field_id,
--   ff.field_name,
--   ff.field_type,
--   ff.is_required,
--   ff.state_variable,
--   COALESCE(ff.db_schema || '.' || ff.table_name || '.' || ff.column_name, '— UI only —') AS db_target,
--   ff.insert_logic,
--   ff.update_logic,
--   ff.validation_notes,
--   ff.dependencies,
--   ff.remarks
-- FROM  sysadmin.form_field_t ff
-- JOIN  sysadmin.form_t        ft ON ft.form_id = ff.form_id
-- WHERE ft.form_route = '/gst/invoices'
-- ORDER BY ff.form_section, ff.display_order;

COMMIT;

SELECT
   ff.field_reg_id,
   ft.form_name,
   ft.form_route,
   ff.form_section,
   ff.display_order,
   ff.field_id,
   ff.field_name,
   ff.field_type,
   ff.is_required,
   ff.state_variable,
   COALESCE(ff.db_schema || '.' || ff.table_name || '.' || ff.column_name, '— UI only —') AS db_target,
   ff.insert_logic,
   ff.update_logic,
   ff.validation_notes,
   ff.dependencies,
   ff.remarks
 FROM  sysadmin.form_field_t ff
 JOIN  sysadmin.form_t        ft ON ft.form_id = ff.form_id
 --WHERE ft.form_route = '/gst/invoices'
 ORDER BY ff.form_section, ff.display_order;
