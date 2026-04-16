-- =============================================================================
-- Recommended Database Indexes
-- Generated: 2026-04-17
-- Based on analysis of all GraphQL queries and mutations in the Next.js app
-- =============================================================================

-- -----------------------------------------------------------------------------
-- common.lov_t
-- Queried on every page load filtered by field_name + active_flag
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_lov_field_name_active
  ON common.lov_t (field_name, active_flag)
  INCLUDE (lov_id, value, addl_value1);


-- -----------------------------------------------------------------------------
-- common.attachment_t
-- Hit on every record open; multiple batch-fetch patterns
-- -----------------------------------------------------------------------------

-- Primary lookup: ref_table + ref_id (Q_ATTACHMENTS, client-management batch fetches)
CREATE INDEX IF NOT EXISTS idx_attachment_ref
  ON common.attachment_t (ref_table, ref_id)
  WHERE removed_flag = false;

-- Q_ATTACHMENTS_FOR_REFS: ref_table + ref_id IN (array) including removed_flag
/*CREATE INDEX IF NOT EXISTS idx_attachment_ref_ids
  ON common.attachment_t (ref_table, ref_id, removed_flag);*/

-- Duplicate-file detection via SHA-256 hash
CREATE INDEX IF NOT EXISTS idx_attachment_doc_hash
  ON common.attachment_t (doc_hash)
  WHERE doc_hash IS NOT NULL;

-- rpmt-validation page: approved_flag + removed_flag filter
CREATE INDEX IF NOT EXISTS idx_attachment_approved_removed
  ON common.attachment_t (approved_flag, removed_flag);


-- -----------------------------------------------------------------------------
-- common.contact_t
-- loadContacts (client-management): ref_table + ref_id + active_flag
-- fetchContacts (mails compose modal): ref_table + ref_id + active_flag
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_contact_ref
  ON common.contact_t (ref_table, ref_id, active_flag);


-- -----------------------------------------------------------------------------
-- common.location_t
-- loadAddresses: ref_table + ref_id (client addresses and KP addresses)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_location_ref
  ON common.location_t (ref_table, ref_id);


-- -----------------------------------------------------------------------------
-- party.client_t
-- Every page filters by group_id + active_flag + is_register
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_client_group_active_register
  ON party.client_t (group_id, active_flag, is_register)
  INCLUDE (client_id, legal_name, trade_name);


-- -----------------------------------------------------------------------------
-- party.client_asset_t
-- Core requirements page — loaded on every asset tab open
-- -----------------------------------------------------------------------------

-- Q_ASSETS, Q_ALL_CLIENT_ASSET_COUNT: client_id + active_flag
CREATE INDEX IF NOT EXISTS idx_asset_client_active
  ON party.client_asset_t (client_id, active_flag);

-- Q_ASSET_RECORD_COUNT: client_id + asset_type_id + active_flag
CREATE INDEX IF NOT EXISTS idx_asset_client_type_active
  ON party.client_asset_t (client_id, asset_type_id, active_flag);

-- Q_DUP_ASSET: normalized_asset_name + client_id (unique per active client)
CREATE UNIQUE INDEX IF NOT EXISTS idx_asset_normalized_client
  ON party.client_asset_t (normalized_asset_name, client_id)
  WHERE active_flag = true;


-- -----------------------------------------------------------------------------
-- party.asset_payment_t
-- Q_PAYMENTS, Q_DUP_PAYMENT: asset_id + active_flag, ordered by payment_date
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_payment_asset_active
  ON party.asset_payment_t (asset_id, active_flag, payment_date DESC);


-- -----------------------------------------------------------------------------
-- party.asset_sale_receipt_t
-- Q_SALE_RECEIPTS: asset_id + active_flag, ordered by receipt_date
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_sale_receipt_asset_active
  ON party.asset_sale_receipt_t (asset_id, active_flag, receipt_date DESC);


-- -----------------------------------------------------------------------------
-- party.client_investment_t
-- Q_INVESTMENTS, Q_INVEST_RECORD_COUNT: frequent on requirements page
-- -----------------------------------------------------------------------------

-- General client + active lookup
CREATE INDEX IF NOT EXISTS idx_investment_client_active
  ON party.client_investment_t (client_id, active_flag);

-- Q_DUP_INVEST: client_id + bank_name_id + account_no
CREATE INDEX IF NOT EXISTS idx_investment_dup_check
  ON party.client_investment_t (client_id, bank_name_id, account_no)
  WHERE active_flag = true;

-- Q_INVEST_RECORD_COUNT: client_id + investment_type_id
CREATE INDEX IF NOT EXISTS idx_investment_client_type_active
  ON party.client_investment_t (client_id, investment_type_id, active_flag);


-- -----------------------------------------------------------------------------
-- party.stock_t
-- Q_STOCKS, Q_DUP_STOCK, Q_STOCK_RECORD_COUNT
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_stock_client_active
  ON party.stock_t (client_id, active_flag);

-- Q_DUP_STOCK: normalized_name + client_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_normalized_client
  ON party.stock_t (normalized_name, client_id)
  WHERE active_flag = true;


-- -----------------------------------------------------------------------------
-- party.client_party_ledger_t  (mapped as party_client_party_ledger_t in Hasura)
-- Q_PARTY_LEDGER: ordered by balance_date desc; joined via party_id → client_id
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_ledger_party_id_active
  ON party.client_party_ledger_t (party_id, active_flag, balance_date DESC);


-- -----------------------------------------------------------------------------
-- party.client_party_t
-- Q_PARTY_CLIENTS: client_id + active_flag
-- Q_DUP_PARTY_CLIENT: client_id + pan_no / gst_no
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_client_party_client_active
  ON party.client_party_t (client_id, active_flag);

CREATE INDEX IF NOT EXISTS idx_client_party_pan
  ON party.client_party_t (client_id, pan_no)
  WHERE active_flag = true AND pan_no IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_party_gst
  ON party.client_party_t (client_id, gst_no)
  WHERE active_flag = true AND gst_no IS NOT NULL;


-- -----------------------------------------------------------------------------
-- party.doc_business_t
-- Q_DOC_REQS: b_id IN (...) + active_flag with distinct_on doc_id
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_doc_business_bid_active
  ON party.doc_business_t (b_id, active_flag, doc_id);


-- -----------------------------------------------------------------------------
-- party.reg_typ_t
-- loadRegistrations: client_id
-- gst-reconciliation: reg_type_lov_id (filter for GST registrations)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_reg_typ_client
  ON party.reg_typ_t (client_id);

CREATE INDEX IF NOT EXISTS idx_reg_typ_lov
  ON party.reg_typ_t (reg_type_lov_id);


-- -----------------------------------------------------------------------------
-- party.kp_master_t
-- Searched by PAN (from SQL workpad queries)
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_kp_master_pan
  ON party.kp_master_t (pan)
  WHERE pan IS NOT NULL;


-- -----------------------------------------------------------------------------
-- fins.account_t
-- Q_ACCOUNTS, Q_ACCOUNT_RECORD_COUNT, Q_CLIENT_LOAN_ACCOUNTS
-- -----------------------------------------------------------------------------

-- General client + active
CREATE INDEX IF NOT EXISTS idx_account_client_active
  ON fins.account_t (client_id, active_flag);

-- Q_DUP_ACCOUNT: normalized_account_number + active_flag
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_normalized_active
  ON fins.account_t (normalized_account_number)
  WHERE active_flag = true;

-- Q_ACCOUNT_RECORD_COUNT: client_id + account_type_id
CREATE INDEX IF NOT EXISTS idx_account_client_type_active
  ON fins.account_t (client_id, account_type_id, active_flag);


-- -----------------------------------------------------------------------------
-- fins.loan_collateral_t
-- Q_DUP_COLLATERAL: account_id + asset_id + active_flag
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_collateral_account_asset
  ON fins.loan_collateral_t (account_id, asset_id)
  WHERE active_flag = true;


-- -----------------------------------------------------------------------------
-- fins.stmt_conversion_error_t
-- QUERY_FETCH_ERRORS: doc_id + corrected_flag + deleted_flag + stmt_line_no IS NULL check
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_stmt_err_doc_corrected
  ON fins.stmt_conversion_error_t (doc_id, corrected_flag, deleted_flag, stmt_line_no);


-- -----------------------------------------------------------------------------
-- fins.rpmt_schedule_error_t
-- QUERY_FETCH_ERRORS: attachment_id + corrected_flag + delete_flag
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_rpmt_err_attachment_corrected
  ON fins.rpmt_schedule_error_t (attachment_id, corrected_flag, delete_flag);


-- -----------------------------------------------------------------------------
-- file.file_upload_t
-- stmt-validation: 4-column boolean filter
-- stmt-import: fin_year + client_id (+ optional account_id)
-- stmt-errors: loaded_to_interface + client filter via join
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_file_upload_validation_filter
  ON file.file_upload_t (interface_processed, loaded_to_interface, approved_flag, document_typ_id);

CREATE INDEX IF NOT EXISTS idx_file_upload_year_client
  ON file.file_upload_t (fin_year, client_id, account_id);


-- -----------------------------------------------------------------------------
-- sysadmin.warninglog
-- Q_EXISTING_WARNINGS: ref_table + collide_id + active_flag + approve_flag
-- M_RESOLVE_DOC_WARNINGS: same columns updated on attachment upload
-- Queried on every tab switch in requirements page
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_warninglog_ref_collide
  ON sysadmin.warninglog (ref_table, collide_id, active_flag, approve_flag);

-- Partial index for the common "open warnings" lookup
CREATE INDEX IF NOT EXISTS idx_warninglog_open
  ON sysadmin.warninglog (ref_table, collide_id)
  WHERE active_flag = true AND approve_flag = false;

-- General sort for the admin view (order by created_date desc)
CREATE INDEX IF NOT EXISTS idx_warninglog_created_date
  ON sysadmin.warninglog (created_date DESC);


-- -----------------------------------------------------------------------------
-- comms.emails_t
-- fetchMails: status_id + assigned_to, ordered by received_at DESC
-- SQL workpad: status_id + assigned_to filter
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_emails_status_assigned
  ON comms.emails_t (status_id, assigned_to, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_emails_conversation
  ON comms.emails_t (conversation_id);


-- -----------------------------------------------------------------------------
-- comms.email_repy_upts_t
-- fetchMailUpdates: mail_id, ordered by creation_date DESC
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_email_reply_mail_id
  ON comms.email_repy_upts_t (mail_id, creation_date DESC);


-- -----------------------------------------------------------------------------
-- comms.call_logs_t
-- SQL workpad: status_id + assigned_to (same pattern as emails)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_call_logs_status_assigned
  ON comms.call_logs_t (status_id, assigned_to);


-- -----------------------------------------------------------------------------
-- task.task_t
-- Q_GET_TASKS (view-report): dynamic where_clause + order_by
-- QUERY_FETCH_TASK (gst/invoices): client_id + service_id + status_id + period
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_task_client_service_status
  ON task.task_t (client_id, service_id, status_id, period);


-- -----------------------------------------------------------------------------
-- task.task_update_t
-- Q_TASK_UPDATES: task_id + removed_flag, ordered by creation_date DESC
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_task_update_task_id
  ON task.task_update_t (task_id, removed_flag, creation_date DESC);


-- -----------------------------------------------------------------------------
-- inv_processing.gst_reconciliation_t
-- QUERY_GST_REC: client_id + financial_year + month
-- credit-ledger: gst_rec_id DESC (limit 1)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_gst_rec_client_period
  ON inv_processing.gst_reconciliation_t (client_id, financial_year, month);


-- -----------------------------------------------------------------------------
-- inv_processing.ledger_history_t
-- QUERY_CREDIT_LEDGER: gst_rec_id filter
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_ledger_history_gst_rec
  ON inv_processing.ledger_history_t (gst_rec_id);


-- -----------------------------------------------------------------------------
-- inv_processing.inv_up_doc_t
-- QUERY_FETCH_UPLOADS: client_id + period + gst_bill distinct
-- QUERY_FETCH_FILES:   client_id + gst_bill + period + processed
-- QUERY_FULL_DOC_CHECK: client_id + period + full_doc_up
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_inv_up_doc_client_period
  ON inv_processing.inv_up_doc_t (client_id, period, gst_bill, processed);


-- -----------------------------------------------------------------------------
-- sysadmin.proc_verification_t
-- QUERY_VERIFICATION_HISTORY: ref_table + ref_id, ordered by verification_level
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_proc_verification_ref
  ON sysadmin.proc_verification_t (ref_table, ref_id, verification_level);


-- -----------------------------------------------------------------------------
-- hr.emp_appl_t
-- signup-approvals: status = 'Pending' filter
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_emp_appl_status
  ON hr.emp_appl_t (status);


-- =============================================================================
-- QUERY: List all custom indexes in the database
-- Run this to verify which indexes exist, their columns, and whether they are
-- unique or partial (WHERE clause)
-- =============================================================================
SELECT
    n.nspname                                        AS schema_name,
    t.relname                                        AS table_name,
    i.relname                                        AS index_name,
    ix.indisunique                                   AS is_unique,
    ix.indisprimary                                  AS is_primary,
    pg_get_expr(ix.indpred, ix.indrelid)             AS partial_condition,
    array_to_string(
        ARRAY(
            SELECT pg_get_indexdef(ix.indexrelid, k + 1, true)
            FROM   generate_subscripts(ix.indkey, 1) AS k
            ORDER  BY k
        ), ', '
    )                                                AS index_columns,
    pg_size_pretty(pg_relation_size(i.oid))          AS index_size
FROM   pg_class      t
JOIN   pg_index      ix ON t.oid          = ix.indrelid
JOIN   pg_class      i  ON i.oid          = ix.indexrelid
JOIN   pg_namespace  n  ON n.oid          = t.relnamespace
WHERE  n.nspname NOT IN ('pg_catalog', 'pg_toast', 'information_schema')
  AND  NOT ix.indisprimary         -- exclude PKs; remove this line to include them
ORDER  BY n.nspname, t.relname, i.relname;
