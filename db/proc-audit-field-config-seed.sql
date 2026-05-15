-- =============================================================================
-- Proc Audit Field Config — Seed Data
-- Schema   : sysadmin
-- Table    : sysadmin.proc_audit_field_config_t
-- Purpose  : Registers the fields to be change-tracked per form/page.
--            Derived from sysadmin.form_field_t — only fields that:
--              (a) have a real DB column target, AND
--              (b) are updatable (update_logic IS NOT NULL), AND
--              (c) carry meaningful audit value (keys, statuses, amounts,
--                  assignments — NOT raw file uploads or insert-only log rows)
-- Safe to  : re-run (ON CONFLICT DO UPDATE).
-- Depends  : proc-audit-config-migration.sql + form_field_t seed already run.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Helper: resolve form_id from route (re-used across every block below).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. /admin/signup-approvals
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/signup-approvals' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/signup-approvals — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  -- Edit Applicant section
  (v_form_id, 'edit_first_name',   'First Name',            10),
  (v_form_id, 'edit_middle_name',  'Middle Name',           20),
  (v_form_id, 'edit_last_name',    'Last Name',             30),
  (v_form_id, 'edit_dob',          'Date of Birth',         40),
  (v_form_id, 'edit_sex',          'Gender',                50),
  (v_form_id, 'edit_blood_group',  'Blood Group',           60),
  (v_form_id, 'edit_marital_status','Marital Status',       70),
  (v_form_id, 'edit_pan',          'PAN',                   80),
  (v_form_id, 'edit_contact_no',   'Contact Number',        90),
  (v_form_id, 'edit_office_email', 'Office Email',         100),
  -- Approve Application section
  (v_form_id, 'appr_emp_type',     'Employee Type',        110),
  (v_form_id, 'appr_role_id',      'Role',                 120),
  (v_form_id, 'appr_official_email','Official Email',      130),
  (v_form_id, 'appr_emp_number',   'Employee No',          140),
  (v_form_id, 'appr_start_date',   'Start Date',           150),
  -- Reject Application section
  (v_form_id, 'reject_reason',     'Rejection Reason',     160)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /admin/signup-approvals (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. /admin/lov-management
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/lov-management' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/lov-management — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'lov_value',         'Value',                 10),
  (v_form_id, 'lov_value_desc',    'Description',           20),
  (v_form_id, 'lov_addl_value1',   'Additional Value 1',    30),
  (v_form_id, 'lov_active_flag',   'Active',                40),
  (v_form_id, 'lov_start_date',    'Start Date',            50),
  (v_form_id, 'lov_end_date',      'End Date',              60)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /admin/lov-management (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. /admin/employee-deactivation
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/admin/employee-deactivation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /admin/employee-deactivation — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'deact_end_date',    'End Date',              10)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /admin/employee-deactivation (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. /task
--    Tracks the key mutable fields on task_t (Create/Edit Task modal).
--    Add/Update rows and Review modal entries are append-only logs — excluded.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/task' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /task — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'new_client',        'Client',                10),
  (v_form_id, 'new_service',       'Service',               20),
  (v_form_id, 'new_status',        'Status',                30),
  (v_form_id, 'new_assigned_to',   'Assigned To',           40),
  (v_form_id, 'new_reviewer',      'Reviewer',              50),
  (v_form_id, 'new_target_date',   'Target Date',           60),
  (v_form_id, 'new_fin_year',      'Financial Year',        70),
  (v_form_id, 'new_period',        'Period',                80),
  (v_form_id, 'new_parent_task',   'Parent Task',           90),
  (v_form_id, 'new_subject',       'Subject',              100),
  (v_form_id, 'new_description',   'Description',          110),
  -- Reviewer change via Review/Correction modal
  (v_form_id, 'rev_reviewer',      'Reviewer (Review Modal)',120)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /task (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. /finance/institutions
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/institutions' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/institutions — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'ins_name',          'Institution Name',      10),
  (v_form_id, 'ins_short_name',    'Short Name',            20),
  (v_form_id, 'ins_type_id',       'Institution Type',      30),
  (v_form_id, 'ins_stmt_email',    'Statement Email',       40),
  (v_form_id, 'br_ifsc_code',      'IFSC Code',             50),
  (v_form_id, 'br_branch_name',    'Branch Name',           60),
  (v_form_id, 'br_address',        'Branch Address',        70)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /finance/institutions (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. /finance/accounts
--    Password field excluded — should not appear in change-log viewers.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/accounts' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/accounts — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'acc_client',        'Client',                10),
  (v_form_id, 'acc_fin_ins',       'Financial Institution', 20),
  (v_form_id, 'acc_fin_br',        'Branch',                30),
  (v_form_id, 'acc_type',          'Account Type',          40),
  (v_form_id, 'acc_cv_loan_type',  'CV Loan Type',          50),
  (v_form_id, 'acc_num',           'Account Number',        60),
  (v_form_id, 'acc_vehicle_no',    'Vehicle No',            70),
  (v_form_id, 'acc_od_cc_limit',   'OD / CC Limit (₹)',     80),
  (v_form_id, 'acc_stmt_email',    'Statement Email',       90),
  (v_form_id, 'acc_stmt_email_sub','Statement Email Subject',100)
  -- acc_stmt_pwd intentionally excluded from audit log
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /finance/accounts (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. /finance/stmt-errors
--    Correction edits on statement error rows — all correctable fields tracked.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/stmt-errors' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/stmt-errors — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'se_trx_date',       'Transaction Date',      10),
  (v_form_id, 'se_value_date',     'Value Date',            20),
  (v_form_id, 'se_ref_no',         'Reference No',          30),
  (v_form_id, 'se_description',    'Description',           40),
  (v_form_id, 'se_deposit',        'Deposit (₹)',           50),
  (v_form_id, 'se_withdrawal',     'Withdrawal (₹)',        60),
  (v_form_id, 'se_balance',        'Balance (₹)',           70),
  (v_form_id, 'se_delete_flag',    'Mark as Deleted',       80)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /finance/stmt-errors (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. /finance/stmt-validation
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/stmt-validation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/stmt-validation — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'sv_approve_flag',   'Statement Approved',    10)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /finance/stmt-validation (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. /finance/rpmt-errors
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/rpmt-errors' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/rpmt-errors — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 're_due_date',       'Due Date',              10),
  (v_form_id, 're_principal',      'Principal (₹)',         20),
  (v_form_id, 're_interest',       'Interest (₹)',          30),
  (v_form_id, 're_installment',    'Installment (₹)',       40),
  (v_form_id, 're_outstanding',    'Outstanding (₹)',       50),
  (v_form_id, 're_delete_flag',    'Mark as Deleted',       60)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /finance/rpmt-errors (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. /finance/rpmt-validation
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/finance/rpmt-validation' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /finance/rpmt-validation — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'rv_approve_flag',   'Schedule Approved',     10)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /finance/rpmt-validation (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 11. /gst/verification
--     Invoice header corrections (edit before approval).
--     Line-item fields excluded — too granular for top-level audit config.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/gst/verification' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /gst/verification — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,                    sort_order)
  VALUES
  (v_form_id, 'gv_sup_name',       'Supplier Name',                  10),
  (v_form_id, 'gv_sup_gstin_x',    'Supplier GSTIN (Extracted)',      20),
  (v_form_id, 'gv_sup_gstin_e',    'Supplier GSTIN (Entered)',        30),
  (v_form_id, 'gv_buy_gstin_x',    'Buyer GSTIN (Extracted)',         40),
  (v_form_id, 'gv_buy_gstin_e',    'Buyer GSTIN (Entered)',           50),
  (v_form_id, 'gv_inv_no',         'Invoice No',                      60),
  (v_form_id, 'gv_total_value',    'Total Value (₹)',                 70),
  (v_form_id, 'gv_inv_bill_type',  'Bill Type',                       80),
  (v_form_id, 'gv_ref_inv_no',     'Ref Invoice No',                  90),
  (v_form_id, 'gv_inv_date',       'Invoice Date',                   100),
  (v_form_id, 'gv_ref_inv_date',   'Ref Invoice Date',               110)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /gst/verification (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 12. /gst/pending-documents
--     Task Update Modal — status and follow-up date changes.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/gst/pending-documents' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /gst/pending-documents — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'pd_status',         'Task Status',           10),
  (v_form_id, 'pd_follow_date',    'Follow-up Date',        20)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /gst/pending-documents (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 13. /client/client-management
--     Basic Info + key registration and service fields.
--     Address detail fields (door, street, area etc.) excluded — too granular.
--     KP address fields excluded for same reason.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/client/client-management' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /client/client-management — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  -- Basic Info
  (v_form_id, 'cm_legal_name',     'Legal Name',            10),
  (v_form_id, 'cm_trade_name',     'Trade Name',            20),
  (v_form_id, 'cm_computax',       'Computax Code',         30),
  (v_form_id, 'cm_contact_no',     'Contact No',            40),
  (v_form_id, 'cm_dob',            'Date of Birth',         50),
  (v_form_id, 'cm_group',          'Group',                 60),
  (v_form_id, 'cm_org_type',       'Org Type',              70),
  -- Contacts
  (v_form_id, 'cm_ct_type',        'Contact Type',          80),
  (v_form_id, 'cm_ct_email',       'Contact Email',         90),
  (v_form_id, 'cm_ct_active',      'Contact Active',       100),
  (v_form_id, 'cm_ct_primary',     'Contact Primary',      110),
  -- Services
  (v_form_id, 'cm_svc_type',       'Service',              120),
  (v_form_id, 'cm_svc_start',      'Service Start Date',   130),
  (v_form_id, 'cm_svc_end',        'Service End Date',     140),
  (v_form_id, 'cm_svc_active',     'Service Active',       150),
  -- Addresses (high-level flags only)
  (v_form_id, 'cm_addr_type',      'Address Type',         160),
  (v_form_id, 'cm_addr_active',    'Address Active',       170),
  (v_form_id, 'cm_addr_rental',    'Is Rental',            180),
  -- Registrations
  (v_form_id, 'cm_reg_type',       'Reg Type',             190),
  (v_form_id, 'cm_reg_no',         'Reg No',               200),
  (v_form_id, 'cm_reg_date',       'Reg Date',             210),
  (v_form_id, 'cm_reg_start',      'Reg Start Date',       220),
  (v_form_id, 'cm_reg_end',        'Reg End Date',         230),
  (v_form_id, 'cm_reg_active',     'Reg Active',           240),
  -- Notices
  (v_form_id, 'cm_notice_from',    'Notice From',          250),
  (v_form_id, 'cm_notice_status',  'Notice Status',        260),
  (v_form_id, 'cm_notice_desc',    'Notice Description',   270),
  (v_form_id, 'cm_notice_refno',   'Notice Ref No',        280),
  (v_form_id, 'cm_notice_date',    'Notice Date',          290),
  (v_form_id, 'cm_hearing_date',   'Next Hearing Date',    300),
  -- Key Persons
  (v_form_id, 'cm_kp_name',        'KP Name',              310),
  (v_form_id, 'cm_kp_pan',         'KP PAN',               320),
  (v_form_id, 'cm_kp_dob',         'KP Date of Birth',     330),
  (v_form_id, 'cm_kp_desig',       'KP Designation',       340),
  (v_form_id, 'cm_kp_share',       'KP Sharing Ratio (%)', 350),
  (v_form_id, 'cm_kp_capital',     'KP Capital Contribution',360),
  (v_form_id, 'cm_kp_bank_auth',   'KP Bank Authorization',370)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /client/client-management (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 14. /client/client-assignment
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/client/client-assignment' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /client/client-assignment — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'ca_client',         'Client',                10),
  (v_form_id, 'ca_service',        'Service',               20),
  (v_form_id, 'ca_assign_gst',     'Assign GST To',         30),
  (v_form_id, 'ca_assign_it',      'Assign IT To',          40),
  (v_form_id, 'ca_complexity',     'Complexity',            50)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /client/client-assignment (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 15. /client/requirements
--     Asset, Investment, Stock and Bank Account form fields.
--     Payment/Sale Receipt forms tracked for financial accountability.
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/client/requirements' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /client/requirements — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  -- Asset Form
  (v_form_id, 'req_asset_name',    'Asset Name',            10),
  (v_form_id, 'req_asset_type',    'Asset Type',            20),
  (v_form_id, 'req_asset_pdate',   'Asset Purchase Date',   30),
  (v_form_id, 'req_asset_sdate',   'Asset Sold Date',       40),
  (v_form_id, 'req_asset_pfrom',   'Asset Purchase From',   50),
  (v_form_id, 'req_asset_gstn',    'Asset GSTN',            60),
  -- Investment Form
  (v_form_id, 'req_inv_type',      'Investment Type',       70),
  (v_form_id, 'req_inv_name',      'Investment Name',       80),
  (v_form_id, 'req_inv_pan',       'Investment PAN',        90),
  (v_form_id, 'req_inv_acc_no',    'Investment Account No', 100),
  (v_form_id, 'req_inv_amount',    'Investment Amount (₹)', 110),
  (v_form_id, 'req_inv_start',     'Investment Start Date', 120),
  (v_form_id, 'req_inv_end',       'Investment End Date',   130),
  -- Stock Form
  (v_form_id, 'req_stk_name',      'Stock Name',           140),
  (v_form_id, 'req_stk_qty',       'Stock Quantity',        150),
  (v_form_id, 'req_stk_value',     'Stock Value (₹)',       160),
  (v_form_id, 'req_stk_date',      'Stock Date',            170),
  -- Bank Account Form
  (v_form_id, 'req_bacc_bank',     'Account Bank',          180),
  (v_form_id, 'req_bacc_branch',   'Account Branch',        190),
  (v_form_id, 'req_bacc_type',     'Account Type',          200),
  (v_form_id, 'req_bacc_num',      'Account Number',        210),
  (v_form_id, 'req_bacc_od',       'OD/CC Limit (₹)',       220),
  (v_form_id, 'req_bacc_cv',       'CV Loan Type',          230),
  -- Payment Form
  (v_form_id, 'req_pay_amount',    'Payment Amount (₹)',    240),
  (v_form_id, 'req_pay_mode',      'Payment Mode',          250),
  (v_form_id, 'req_pay_refno',     'Payment Ref No',        260),
  (v_form_id, 'req_pay_date',      'Payment Date',          270),
  -- Sale Receipt Form
  (v_form_id, 'req_rcp_mode',      'Receipt Mode',          280),
  (v_form_id, 'req_rcp_date',      'Receipt Date',          290),
  (v_form_id, 'req_rcp_amount',    'Receipt Amount (₹)',    300),
  (v_form_id, 'req_rcp_refno',     'Receipt Ref No',        310)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /client/requirements (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 16. /communication/unassigned-mails
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/communication/unassigned-mails' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /communication/unassigned-mails — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'um_assign_to',      'Assigned To',           10),
  (v_form_id, 'um_status',         'Status',                20),
  (v_form_id, 'um_junk',           'Is Junk',               30)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /communication/unassigned-mails (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 17. /communication/calls
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/communication/calls' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /communication/calls — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'cl_upd_status',     'Call Status',           10)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /communication/calls (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 18. /hr/employee-profile  (skips gracefully if route not in form_t)
-- ---------------------------------------------------------------------------
DO $$
DECLARE v_form_id INTEGER;
BEGIN
  SELECT form_id INTO v_form_id FROM sysadmin.form_t WHERE form_route = '/hr/employee-profile' LIMIT 1;
  IF v_form_id IS NULL THEN RAISE NOTICE 'Skipping /hr/employee-profile — not in form_t'; RETURN; END IF;

  INSERT INTO sysadmin.proc_audit_field_config_t
    (form_id, field_name,          display_label,           sort_order)
  VALUES
  (v_form_id, 'emp_first_name',    'First Name',            10),
  (v_form_id, 'emp_middle_name',   'Middle Name',           20),
  (v_form_id, 'emp_last_name',     'Last Name',             30),
  (v_form_id, 'emp_dob',           'Date of Birth',         40),
  (v_form_id, 'emp_sex',           'Gender',                50),
  (v_form_id, 'emp_blood_group',   'Blood Group',           60),
  (v_form_id, 'emp_pan',           'PAN',                   70),
  (v_form_id, 'emp_contact_no',    'Contact No',            80),
  (v_form_id, 'emp_email',         'Email',                 90),
  (v_form_id, 'emp_role',          'Role',                  100),
  (v_form_id, 'emp_type',          'Employee Type',         110),
  (v_form_id, 'emp_number',        'Employee No',           120),
  (v_form_id, 'emp_start_date',    'Start Date',            130),
  (v_form_id, 'emp_end_date',      'End Date',              140)
  ON CONFLICT (form_id, field_name) DO UPDATE
    SET display_label     = EXCLUDED.display_label,
        sort_order        = EXCLUDED.sort_order,
        last_updated_date = NOW();

  RAISE NOTICE 'proc_audit_field_config_t: seeded for /hr/employee-profile (form_id=%)', v_form_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Verification query — uncomment to inspect after running
-- ---------------------------------------------------------------------------
-- SELECT
--   ft.form_route,
--   ft.form_name,
--   c.field_name,
--   c.display_label,
--   c.sort_order,
--   c.active_flag
-- FROM  sysadmin.proc_audit_field_config_t c
-- JOIN  sysadmin.form_t ft ON ft.form_id = c.form_id
-- ORDER BY ft.form_route, c.sort_order;

COMMIT;
