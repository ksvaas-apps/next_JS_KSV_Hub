"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt, encrypt } from "@/app/lib/crypto";
import SearchSelect from "@/app/components/SearchSelect";
import { nowTimestamp } from "@/app/lib/utils";
import PageHeader from "@/app/components/PageHeader";
import { useToast, ToastContainer, ToastType } from "@/app/hooks/useToast";
import FInput from "@/app/components/FInput";

async function attachPost(fd: FormData) {
  const metaKeys = ['ref_id', 'ref_table', 'attachment_type', 'bucket', 'doc_hash'];
  const meta: Record<string, string> = {};
  for (const key of metaKeys) { const v = fd.get(key); if (v !== null) meta[key] = v as string; }
  const file = fd.get('file') as File;
  const newFd = new FormData();
  newFd.append('file', file);
  newFd.append('meta', await encrypt(JSON.stringify(meta)));
  const res = await fetch("/api/files/attach", { method: "POST", body: newFd });
  const json = JSON.parse(await decrypt(await res.text())) as { success: boolean; error?: string };
  return { ok: res.ok, ...json };
}

interface DupAttachment { attachment_id?: number; ref_table?: string; ref_id?: number; attach_path?: string; }
interface HashCheckResult { status: boolean; message?: string; sha256_hash?: string; attachments?: DupAttachment[]; }

function buildDupMsg(data: HashCheckResult, label?: string): string {
  const first = (data.attachments ?? [])[0];
  const fileName = first?.attach_path ? first.attach_path.split("/").pop() : null;
  const attId    = first?.attachment_id;
  const refTable = first?.ref_table ?? "";
  const refId    = first?.ref_id;
  const base = label ?? data.message ?? "This file has already been uploaded";
  const fileInfo = fileName ? `File: "${fileName}"` : null;
  const idInfo   = attId    ? `Attachment #${attId}` : null;
  const refInfo  = refTable && refId != null ? `Record: ${refTable} #${refId}` : null;
  const details  = [fileInfo, idInfo, refInfo].filter(Boolean).join(" — ");
  return details ? `${base} — ${details}` : base;
}

type FileCheckState = { ok: boolean; hash: string | null; err?: string } | 'checking' | null;

async function checkDupHashReq(
  file: File,
  useSimple: boolean,
  refTable?: string,
  refId?: number,
): Promise<{ ok: boolean; hash: string | null; err?: string }> {
  try {
    const fd = new FormData();
    fd.append("file", file);
    const url = useSimple
      ? "/api/client/check-attachment-hash"
      : "/api/client/check-attachment-hash-with-ref";
    if (!useSimple && refTable) fd.append("ref_table", refTable);
    if (!useSimple && refId != null) fd.append("ref_id", String(refId));
    const res = await fetch(url, { method: "POST", body: fd });
    const data = JSON.parse(await decrypt(await res.text())) as HashCheckResult;
    if (data.status === false) {
      const ids = (data.attachments ?? []).map(a => a.attachment_id).join(", ");
      return { ok: false, err: `${data.message ?? "Duplicate file detected"} — ID(s): ${ids || "N/A"}`, hash: null };
    }
    return { ok: true, hash: data.sha256_hash ?? null };
  } catch {
    return { ok: true, hash: null };
  }
}

// --- Queries ------------------------------------------------------------------

const Q_CLIENTS = `
  query req_clients($group: Int) {
    party_client_t(
      where: { group_id: { _eq: $group }, active_flag: { _eq: true }, is_register: { _eq: true } }
      order_by: [{ legal_name: asc }]
    ) { client_id legal_name lov_t { value } }
  }
`;

const Q_LOV = `
  query req_lov {
    common_lov_t(
      where: { field_name: { _in: ["Group","Payment Type","Asset Type","Attachment Type","Client Party Type","Investment Type","Business Type","CV Loan","Reasons","Account Type"] }, active_flag: { _eq: true } }
    ) { field_name lov_id value addl_value1 }
  }
`;

const Q_BUSINESS_TYPES = `
  query biz_types($client_id: Int!) {
    party_business_t(where: { client_id: { _eq: $client_id } }) {
      busisness_id lov_t { value lov_id } active_flag
    }
  }
`;

const Q_DOC_REQS = `
  query doc_reqs($b_lov_ids: [Int!]) {
    party_doc_business_t(
      where: { b_id: { _in: $b_lov_ids }, active_flag: { _eq: true } }
      distinct_on: doc_id
    ) { id doc_id lov_t { lov_id value addl_value1 } }
  }
`;

const M_DELETE_DOC_REQ = `
  mutation del_doc_req($id: Int!) {
    delete_party_doc_business_t(where: { id: { _eq: $id } }) { affected_rows }
  }
`;

const Q_ALL_DOC_TYPE_LOV = `
  query all_doc_type_lov {
    common_lov_t(
      where: { field_name: { _eq: "Document Required" }, active_flag: { _eq: true } }
      order_by: [{ value: asc }]
    ) { lov_id value }
  }
`;

const Q_DOC_NAMES_FOR_BIZ_LOV = `
  query doc_names_for_biz_lov($b_lov_id: Int!) {
    party_doc_business_t(
      where: { b_id: { _eq: $b_lov_id } }
      distinct_on: doc_id
    ) {
      lov_t { value }
    }
  }
`;

const M_INSERT_DOC_REQ = `
  mutation ins_doc_req($objects: [party_doc_business_t_insert_input!]!) {
    insert_party_doc_business_t(objects: $objects) { affected_rows }
  }
`;

const Q_ASSETS = `
  query assets($where: party_client_asset_t_bool_exp = {}) {
    party_client_asset_t(where: $where, order_by: [{ asset_name: asc }]) {
      asset_id asset_name asset_type_id purchase_date sold_date active_flag purchase_from gstn
      lov_asset_type: lov_t { value }
    }
  }
`;

const Q_ACCOUNTS = `
  query accounts($where: fins_account_t_bool_exp = {}) {
    fins_account_t(where: $where, order_by: [{ account_number: asc }]) {
      account_id account_number acct_email stmt_pwd active_flag
      ins_id ins_branch_id account_type_id od_cc_limit stmt_mail_sub cv_loan_typ vehicle_id
      fin_ins_t { ins_name lov_t { value } } fin_ins_branch_t { branch_name } lov_t { value }
    }
  }
`;

const Q_PARTY_LEDGER = `
  query party_ledger($where: party_client_party_ledger_t_bool_exp = {}) {
    party_client_party_ledger_t(where: $where, order_by: [{ balance_date: desc }]) {
      balance_id party_id detail_id balance_date amount
      client_party_t { name pan_no gst_no start_date end_date active_flag }
      lov_t { value }
    }
  }
`;

const Q_PARTY_CLIENTS = `
  query party_clients($client_id: Int!) {
    party_client_party_t(where: { client_id: { _eq: $client_id }, active_flag: { _eq: true } }, order_by: [{ name: asc }]) {
      party_id name pan_no gst_no
    }
  }
`;

const Q_INVESTMENTS = `
  query investments($where: party_client_investment_t_bool_exp = {}) {
    party_client_investment_t(where: $where, order_by: [{ start_date: desc }]) {
      investment_id investment_type_id invst_name invst_pan account_no amount
      bank_name_id branch_name_id start_date end_date active_flag
      fin_ins_t { ins_name } fin_ins_branch_t { branch_name } lov_t { value }
    }
  }
`;

const Q_STOCKS = `
  query stocks($client_id: Int!) {
    party_stock_t(where: { client_id: { _eq: $client_id }, active_flag: { _eq: true } }, order_by: [{ stock_date: desc }]) {
      stock_id name quantity value stock_date
    }
  }
`;

const Q_ATTACHMENTS = `
  query attachments($ref_table: String, $ref_id: Int) {
    common_attachment_t(
      where: { ref_table: { _eq: $ref_table }, ref_id: { _eq: $ref_id }, removed_flag: { _eq: false } }
      order_by: [{ added_at: desc }]
    ) { attachment_id attachment_type_id attach_path attach_url ref_id ref_table attach_bkt processed added_at }
  }
`;

const Q_FIN_INST = `
  query fin_inst {
    fins_fin_ins_t(where: { active_flag: { _eq: true } }, order_by: [{ ins_name: asc }]) {
      ins_id ins_name lov_t { value }
    }
  }
`;

const Q_BRANCHES = `
  query branches($ins_id: Int!) {
    fins_fin_ins_branch_t(where: { ins_id: { _eq: $ins_id }, active_flag: { _eq: true } }, order_by: [{ branch_name: asc }]) {
      ins_branch_id branch_name
    }
  }
`;

// --- Mutations ----------------------------------------------------------------

const M_UPDATE_BIZ_MANY = `
  mutation update_biz_many($updates: [party_business_t_updates!]!) {
    update_party_business_t_many(updates: $updates) { returning { busisness_id } }
  }
`;

const M_INSERT_BIZ_MANY = `
  mutation insert_biz_many($objects: [party_business_t_insert_input!] = {}) {
    insert_party_business_t(objects: $objects) { returning { busisness_id } }
  }
`;

const M_INSERT_ASSET = `
  mutation ins_asset($objects: [party_client_asset_t_insert_input!]!) {
    insert_party_client_asset_t(objects: $objects) { returning { asset_id } }
  }
`;

const M_UPDATE_ASSET = `
  mutation upd_asset($asset_id: Int!, $_set: party_client_asset_t_set_input = {}) {
    update_party_client_asset_t_by_pk(pk_columns: { asset_id: $asset_id }, _set: $_set) { asset_id }
  }
`;

const M_INSERT_INVEST = `
  mutation ins_invest($object: party_client_investment_t_insert_input = {}) {
    insert_party_client_investment_t_one(object: $object) { investment_id }
  }
`;

const M_UPDATE_INVEST = `
  mutation upd_invest($investment_id: Int!, $_set: party_client_investment_t_set_input = {}) {
    update_party_client_investment_t_by_pk(pk_columns: { investment_id: $investment_id }, _set: $_set) { investment_id }
  }
`;

const M_INSERT_STOCK = `
  mutation ins_stock($object: party_stock_t_insert_input = {}) {
    insert_party_stock_t_one(object: $object) { stock_id }
  }
`;

const M_UPDATE_STOCK = `
  mutation upd_stock($stock_id: Int!, $_set: party_stock_t_set_input = {}) {
    update_party_stock_t_by_pk(pk_columns: { stock_id: $stock_id }, _set: $_set) { stock_id }
  }
`;

const M_INSERT_PARTY_CLIENT = `
  mutation ins_party_client($object: party_client_party_t_insert_input = {}) {
    insert_party_client_party_t_one(object: $object) { party_id }
  }
`;

const M_UPDATE_PARTY_CLIENT = `
  mutation upd_party_client($party_id: Int!, $_set: party_client_party_t_set_input = {}) {
    update_party_client_party_t_by_pk(pk_columns: { party_id: $party_id }, _set: $_set) { party_id }
  }
`;

const M_INSERT_PARTY_LEDGER = `
  mutation ins_party_ledger($object: party_client_party_ledger_t_insert_input = {}) {
    insert_party_client_party_ledger_t_one(object: $object) { balance_id }
  }
`;

const M_UPDATE_PARTY_LEDGER = `
  mutation upd_party_ledger($balance_id: Int!, $_set: party_client_party_ledger_t_set_input = {}) {
    update_party_client_party_ledger_t_by_pk(pk_columns: { balance_id: $balance_id }, _set: $_set) { balance_id }
  }
`;

const M_INSERT_ACCOUNT = `
  mutation ins_account($objects: [fins_account_t_insert_input!] = {}) {
    insert_fins_account_t(objects: $objects) { returning { account_id account_number ins_id } }
  }
`;

const M_UPDATE_ACCOUNT = `
  mutation upd_account($account_id: Int!, $_set: fins_account_t_set_input = {}) {
    update_fins_account_t_by_pk(pk_columns: { account_id: $account_id }, _set: $_set) { account_id }
  }
`;

const Q_DUP_ACCOUNT = `
  query dup_account($normalized: String!, $account_id: Int) {
    fins_account_t(where: { normalized_account_number: { _eq: $normalized }, active_flag: { _eq: true }, account_id: { _neq: $account_id } }) {
      account_id client_id ins_id ins_branch_id account_type_id cv_loan_typ
      client_t { legal_name }
      fin_ins_t { ins_name }
    }
  }
`;

const M_INSERT_ATTACHMENT = `
  mutation ins_attach($object: common_attachment_t_insert_input!) {
    insert_common_attachment_t(objects: [$object]) { returning { attachment_id } }
  }
`;

const M_REMOVE_ATTACHMENT = `
  mutation remove_attach($attachment_id: Int!) {
    update_common_attachment_t_by_pk(pk_columns: { attachment_id: $attachment_id }, _set: { removed_flag: true }) { attachment_id }
  }
`;

const M_INSERT_OTHER_DOC = `
  mutation ins_other_doc($object: party_other_document_t_insert_input = {}) {
    insert_party_other_document_t_one(object: $object) { od_id doc_type_id client_id }
  }
`;

const Q_ASSET_RECORD_COUNT = `
  query asset_rec_count($clientId: Int!, $typeIds: [Int!]!) {
    party_client_asset_t_aggregate(where: { client_id: { _eq: $clientId }, asset_type_id: { _in: $typeIds }, active_flag: { _eq: true } }) {
      aggregate { count }
    }
  }
`;
const Q_ALL_CLIENT_ASSET_COUNT = `
  query all_client_asset_count($clientId: Int!) {
    party_client_asset_t_aggregate(where: { client_id: { _eq: $clientId }, active_flag: { _eq: true } }) {
      aggregate { count }
    }
  }
`;
const Q_ACCOUNT_RECORD_COUNT = `
  query account_rec_count($clientId: Int!, $typeIds: [Int!]!) {
    fins_account_t_aggregate(where: { client_id: { _eq: $clientId }, account_type_id: { _in: $typeIds }, active_flag: { _eq: true } }) {
      aggregate { count }
    }
  }
`;
const Q_LEDGER_RECORD_COUNT = `
  query ledger_rec_count($clientId: Int!) {
    party_client_party_ledger_t_aggregate(where: { client_party_t: { client_id: { _eq: $clientId } }, active_flag: { _eq: true } }) {
      aggregate { count }
    }
  }
`;
const Q_INVEST_RECORD_COUNT = `
  query invest_rec_count($clientId: Int!, $typeIds: [Int!]!) {
    party_client_investment_t_aggregate(where: { client_id: { _eq: $clientId }, investment_type_id: { _in: $typeIds }, active_flag: { _eq: true } }) {
      aggregate { count }
    }
  }
`;
const Q_STOCK_RECORD_COUNT = `
  query stock_rec_count($clientId: Int!) {
    party_stock_t_aggregate(where: { client_id: { _eq: $clientId }, active_flag: { _eq: true } }) {
      aggregate { count }
    }
  }
`;
const Q_OTHER_DOC_RECORD_COUNT = `
  query other_doc_rec_count($clientId: Int!, $docId: Int!) {
    party_other_document_t_aggregate(where: { client_id: { _eq: $clientId }, doc_type_id: { _eq: $docId } }) {
      aggregate { count }
    }
  }
`;

const Q_PAYMENTS = `
  query payments($asset_id: Int!) {
    party_asset_payment_t(
      where: { asset_id: { _eq: $asset_id }, active_flag: { _eq: true } }
      order_by: [{ payment_date: desc }]
    ) {
      payment_id account_no amount payment_date ref_no payment_mode_id ins_id ins_branch_id
      fin_ins_t { ins_name } fin_ins_branch_t { branch_name } lov_t { value }
      fins_account_t { account_id cv_loan_typ account_type_id }
    }
  }
`;

const M_INSERT_PAYMENT = `
  mutation ins_payment($objects: [party_asset_payment_t_insert_input!]!) {
    insert_party_asset_payment_t(objects: $objects) { returning { payment_id } }
  }
`;

const M_UPDATE_PAYMENT_MANY = `
  mutation upd_payment_many($updates: [party_asset_payment_t_updates!]!) {
    update_party_asset_payment_t_many(updates: $updates) { returning { payment_id } }
  }
`;


const M_WARNING_LOG = `
  mutation ins_warn_log($objects: [sysadmin_warninglog_insert_input!]!) {
    insert_sysadmin_warninglog(objects: $objects) { returning { log_id } }
  }
`;

const M_INSERT_LOAN_COLLATERAL = `
  mutation ins_loan_collateral($objects: [fins_loan_collateral_t_insert_input!]!) {
    insert_fins_loan_collateral_t(objects: $objects) { returning { map_id } }
  }
`;

const Q_DUP_COLLATERAL = `
  query dup_collateral($account_id: Int!, $asset_id: Int!) {
    fins_loan_collateral_t(where: { account_id: { _eq: $account_id }, asset_id: { _eq: $asset_id }, active_flag: { _eq: true } }) { map_id }
  }
`;

const Q_ATTACHMENTS_FOR_REFS = `
  query attachments_for_refs($ref_table: String!, $ref_ids: [Int!]!) {
    common_attachment_t(
      where: { ref_table: { _eq: $ref_table }, ref_id: { _in: $ref_ids }, removed_flag: { _eq: false } }
    ) { ref_id }
  }
`;

const Q_OTHER_DOC_BY_CLIENT = `
  query other_doc_by_client($client_id: Int!, $doc_type_id: Int!) {
    party_other_document_t(
      where: {
        client_id: { _eq: $client_id },
        doc_type_id: { _eq: $doc_type_id },
        active_flag: { _eq: true }
      }
    ) { od_id }
  }
`;

const Q_DIRECT_DOCS_FULL = `
  query direct_docs_full($client_id: Int!, $doc_type_id: Int!) {
    party_other_document_t(
      where: { client_id: { _eq: $client_id }, doc_type_id: { _eq: $doc_type_id }, active_flag: { _eq: true } }
      order_by: [{ od_id: desc }]
    ) { od_id doc_name }
  }
`;

const Q_DIRECT_DOC_ATTACHMENTS = `
  query direct_doc_attachments($ref_ids: [Int!]!) {
    common_attachment_t(
      where: { ref_table: { _eq: "other_document_t" }, ref_id: { _in: $ref_ids }, removed_flag: { _eq: false } }
      order_by: [{ attachment_id: desc }]
    ) { attachment_id attachment_type_id attach_path attach_url ref_id ref_table attach_bkt processed }
  }
`;

const Q_EXISTING_WARNINGS = `
  query existing_warnings($client_id: Int!, $ref_table: String!, $ref_ids: [bigint!]!) {
    common_missing_attachment_t(
      where: { client_id: { _eq: $client_id }, ref_table: { _eq: $ref_table }, ref_id: { _in: $ref_ids }, active_flag: { _eq: true } }
    ) { missing_id ref_id }
  }
`;

const M_INSERT_MISSING_ATTACH = `
  mutation ins_missing_attach($objects: [common_missing_attachment_t_insert_input!]!) {
    insert_common_missing_attachment_t(objects: $objects) { returning { missing_id } }
  }
`;

const M_RESOLVE_MISSING_ATTACH = `
  mutation resolve_missing_attach($client_id: Int!, $ref_table: String!, $ref_id: bigint!) {
    update_common_missing_attachment_t(
      where: { client_id: { _eq: $client_id }, ref_table: { _eq: $ref_table }, ref_id: { _eq: $ref_id }, active_flag: { _eq: true } }
      _set: { active_flag: false }
    ) { affected_rows }
  }
`;

const Q_DUP_ASSET = `
  query dup_asset($where: party_client_asset_t_bool_exp!) {
    party_client_asset_t(where: $where) { asset_id }
  }
`;

const Q_DUP_INVEST = `
  query dup_invest($client_id: Int!, $bank_name_id: Int!, $account_no: String!) {
    party_client_investment_t(
      where: { client_id: { _eq: $client_id }, bank_name_id: { _eq: $bank_name_id }, account_no: { _eq: $account_no }, active_flag: { _eq: true } }
    ) { investment_id }
  }
`;

const Q_DUP_STOCK = `
  query dup_stock($normalized_name: String!, $client_id: Int!) {
    party_stock_t(
      where: { normalized_name: { _eq: $normalized_name }, active_flag: { _eq: true }, client_id: { _eq: $client_id } }
    ) { stock_id }
  }
`;

const Q_DUP_PARTY_CLIENT = `
  query dup_party_client($client_id: Int!, $pan_no: String!, $gst_no: String!) {
    party_client_party_t(
      where: {
        client_id: { _eq: $client_id }, active_flag: { _eq: true }
        _or: [
          { pan_no: { _eq: $pan_no, _is_null: false } }
          { gst_no: { _eq: $gst_no, _is_null: false } }
        ]
      }
    ) { party_id }
  }
`;

const Q_DUP_PAYMENT = `
  query dup_payment($where: party_asset_payment_t_bool_exp = {}) {
    party_asset_payment_t(where: $where) { payment_id }
  }
`;

const Q_SALE_RECEIPTS = `
  query sale_receipts($asset_id: Int!) {
    party_asset_sale_receipt_t(
      where: { asset_id: { _eq: $asset_id }, active_flag: { _eq: true } }
      order_by: [{ receipt_date: desc }]
    ) {
      receipt_id receipt_date receipt_mode amount account_id ref_no
      ins_id ins_branch_id
      other_account_no other_ifsc_code other_person_name other_person_mobile
      fin_ins_t { ins_name }
      fin_ins_branch_t { branch_name }
      account_t { account_id account_number lov_t { value } }
    }
  }
`;

const M_INSERT_SALE_RECEIPT = `
  mutation ins_sale_receipt($objects: [party_asset_sale_receipt_t_insert_input!]!) {
    insert_party_asset_sale_receipt_t(objects: $objects) { returning { receipt_id } }
  }
`;

const M_UPDATE_SALE_RECEIPT = `
  mutation upd_sale_receipt($receipt_id: Int!, $_set: party_asset_sale_receipt_t_set_input = {}) {
    update_party_asset_sale_receipt_t_by_pk(pk_columns: { receipt_id: $receipt_id }, _set: $_set) { receipt_id }
  }
`;

const Q_CLIENT_LOAN_ACCOUNTS = `
  query client_loan_accounts($client_id: Int!) {
    fins_account_t(
      where: { client_id: { _eq: $client_id }, active_flag: { _eq: true } }
      order_by: [{ fin_ins_t: { ins_name: asc } }, { account_number: asc }]
    ) { account_id account_number ins_id ins_branch_id fin_ins_t { ins_name } lov_t { value } }
  }
`;

// --- Types --------------------------------------------------------------------

interface LovItem { lov_id: number; value: string; field_name?: string; addl_value1?: string | null; }
interface ClientRow { client_id: number; legal_name: string; lov_t?: { value: string } | null; }
interface BizType { busisness_id: number; lov_t: { value: string; lov_id: number }; active_flag: boolean; }
interface DocReq { id: number; doc_id: number; lov_t: { lov_id: number; value: string; addl_value1?: string | null }; }
interface AssetRow { asset_id: number; asset_name: string; asset_type_id: number; purchase_date: string | null; sold_date: string | null; active_flag: boolean; lov_asset_type?: { value: string } | null; purchase_from?: string | null; gstn?: string | null; }
interface AccountRow { account_id: number; account_number: string; acct_email: string | null; stmt_pwd: string | null; active_flag: boolean; ins_id: number; ins_branch_id: number | null; account_type_id: number; od_cc_limit: string | null; stmt_mail_sub: string | null; cv_loan_typ: number | null; vehicle_id: string | null; fin_ins_t?: { ins_name: string; lov_t?: { value: string } | null } | null; fin_ins_branch_t?: { branch_name: string } | null; lov_t?: { value: string } | null; }
interface LedgerRow { balance_id: number; party_id: number; detail_id: number; balance_date: string; amount: number; client_party_t?: { name: string; pan_no: string | null; gst_no: string | null; start_date: string | null; end_date: string | null; active_flag: boolean } | null; lov_t?: { value: string } | null; }
interface InvestRow { investment_id: number; investment_type_id: number; invst_name: string | null; invst_pan: string | null; account_no: string | null; amount: number; bank_name_id: number | null; branch_name_id: number | null; start_date: string | null; end_date: string | null; active_flag: boolean; fin_ins_t?: { ins_name: string } | null; fin_ins_branch_t?: { branch_name: string } | null; lov_t?: { value: string } | null; }
interface StockRow { stock_id: number; name: string; quantity: number; value: number; stock_date: string; }
interface AttachRow { attachment_id: number; attachment_type_id: number; attach_path: string; attach_url: string; ref_id: number; ref_table: string; attach_bkt: string; processed: boolean | null; added_at?: string | null; }
interface DirectDocRow { od_id: number; doc_name: string | null; attachments: AttachRow[]; }
interface FinInst { ins_id: number; ins_name: string; lov_t?: { value: string } | null; }
interface Branch { ins_branch_id: number; branch_name: string; }
interface PartyClientRow { party_id: number; name: string; pan_no: string | null; gst_no: string | null; }
interface PaymentRow {
  payment_id: number; account_no: string | null; amount: number; payment_date: string;
  ref_no: string | null; payment_mode_id: number | null; ins_id: number | null; ins_branch_id: number | null;
  fin_ins_t?: { ins_name: string } | null; fin_ins_branch_t?: { branch_name: string } | null;
  lov_t?: { value: string } | null; fins_account_t?: { account_id: number | null; cv_loan_typ: number | null; account_type_id: number | null } | null;
}
interface SaleReceiptRow {
  receipt_id: number; receipt_date: string; receipt_mode: "CASH" | "EFT"; amount: number;
  account_id: number | null; ref_no: string | null; ins_id: number | null; ins_branch_id: number | null;
  other_account_no: string | null; other_ifsc_code: string | null;
  other_person_name: string | null; other_person_mobile: string | null;
  fin_ins_t?: { ins_name: string } | null; fin_ins_branch_t?: { branch_name: string } | null;
  account_t?: { account_id: number; account_number: string; lov_t?: { value: string } | null } | null;
}
interface LoanAccountRow { account_id: number; account_number: string; ins_id: number | null; ins_branch_id: number | null; fin_ins_t?: { ins_name: string } | null; lov_t?: { value: string } | null; }

type ActivePanel = "assets" | "accounts" | "ledger" | "investments" | "stocks" | "direct-upload" | null;

// --- Attachment type filter map -----------------------------------------------

const ATTACH_TYPE_FILTER: Record<string, string[]> = {
  A: ["TaxInv/PurchaseDeed", "RC Proof"],
  P: ["Payment Proof"],
  L: ["Ledger Report", "Loan Report"],
  RL: ["Repayment Schedule"],
  I: ["Investment Proof"],
  Part: ["Partnership Deed"],
  Other: ["Other"],
};

const ASSET_MODE_MAP: Record<string, string> = {
  "Commercial Vehicle": "C",
  "List of Machines": "M",
  "List Of Other Assets": "OA",
};

const ACCOUNT_MODE_MAP: Record<string, string> = {
  "Bank Account": "A",
  "Fastag Account": "F",
  "Power and Fuel Account": "P",
  "List of Loans /OD/CC": "All",
  "List of credit cards": "CC",
};

const LEDGER_MODE_MAP: Record<string, string> = {
  "List of loans & Advances": "L&A",
  "List of Creditor & Debtors": "CD",
  "List of Creditor & Debitors": "CD",  // DB legacy spelling (Appsmith)
};

const INVEST_MODE_MAP: Record<string, string> = {
  "List of Other Investment": "O",
  "Fixed Deposits": "FD",
};

// Asset type LOV ids used for filtering
const ASSET_TYPE_LABELS: Record<string, string[]> = {
  C: ["Commercial Vehicle"],
  M: ["Machine"],
  OA: ["Other Asset"],
};

// Human-readable names per account panelMode
const ACCOUNT_PANEL_NAMES: Record<string, string> = {
  A: "Bank Account",
  P: "Power & Fuel Account",
  F: "Fastag Account",
  All: "Loan Account",
  CC: "Credit Card",
};

// addl_value1 filter for Account Type LOV per panelMode
const ACCOUNT_TYPE_ADDL1_MAP: Record<string, string> = {
  A: "Bank",
  P: "Fuel",
  All: "Loan",
  F: "Fastag",
};

// Account type labels for filtering
const ACCOUNT_TYPE_LABELS: Record<string, string[]> = {
  A: ["Current Account", "Savings Account"],
  F: ["Fastag"],
  P: ["Fuel Account", "Power and Fuel"],
  All: ["Jewel Loan", "Personal Loan", "Term Loan", "CV Loan", "OD Account", "CC Account"],
  CC: ["Credit Card"],
};

// Ledger detail type labels
const LEDGER_TYPE_LABELS: Record<string, string[]> = {
  "L&A": ["Loan", "Advance"],
  CD: ["Debitor", "Creditor"],
};

// Investment type labels
const INVEST_TYPE_LABELS: Record<string, string[]> = {
  O: ["Other Investment"],
  FD: ["FD", "Fixed Deposit"],
};

// Tab display label: use addl_value1 from LOV if set, otherwise fall back to value

// Mandatory attachment type per panel mode (for on-tab-leave check)
const MANDATORY_ATTACH_TYPE: Record<string, string> = {
  assets_vehicle: "RC Proof",
  assets_other:   "TaxInv/PurchaseDeed",
  investments:    "Investment Proof",
  ledger_loan:    "Loan Report",
  ledger_cd:      "Ledger Report",
  accounts_loan:  "Repayment Schedule",
  direct_part:    "Partnership Deed",
};

interface MissingDocItem { ref_table: string; ref_id: number; record_name: string; missing_type: string; }

// --- FSelect -----------------------------------------------------------------

interface FSelectProps {
  label: string; value: number | string | null;
  options: { label: string; value: number | string }[];
  onChange: (v: number | string | null) => void;
  placeholder?: string; disabled?: boolean; required?: boolean;
}

function FSelect({ label, value, options, onChange, placeholder = "Select...", disabled = false, required = false }: FSelectProps) {
  const labelText = required ? `${label} *` : label;
  return (
    <SearchSelect
      label={labelText}
      value={String(value ?? "")}
      options={options.map(o => ({ label: o.label, value: String(o.value) }))}
      onChange={v => onChange(v === "" ? null : (isNaN(Number(v)) ? v : Number(v)))}
      placeholder={placeholder}
      disabled={disabled}
    />
  );
}

// --- Modal --------------------------------------------------------------------

function Modal({ open, onClose, title, children, size = "md", hideClose = false }: {
  open: boolean; onClose: () => void; title: string;
  children: React.ReactNode; size?: "sm" | "md" | "lg" | "xl"; hideClose?: boolean;
}) {
  if (!open) return null;
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${widths[size]} max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="text-base font-bold text-gray-800">{title}</h3>
          {!hideClose && <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors text-xl leading-none">&times;</button>}
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

// --- Helpers ------------------------------------------------------------------

function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtAmt(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}

function normalizeStr(s: string) {
  return s.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function todayStr() {
  return new Date().toISOString().split("T")[0];
}



// --- Main Page ----------------------------------------------------------------

export default function RequirementsPage() {
  const { data: session, status } = useSession();
  const { toasts, showToast } = useToast();
  const toast = (msg: string, type: ToastType = "info") => showToast(type, msg);

  // -- Filter state --
  const [selectedGroup, setSelectedGroup] = useState<number | null>(null);
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);

  // -- LOV data --
  const [allLov, setAllLov] = useState<LovItem[]>([]);
  const [lovLoaded, setLovLoaded] = useState(false);
  const [lovError, setLovError] = useState<string | null>(null);
  const [lovRetry, setLovRetry] = useState(0);
  const [finInsts, setFinInsts] = useState<FinInst[]>([]);

  // -- Business type state --
  const [bizTypes, setBizTypes] = useState<BizType[]>([]);
  const [selectedBizIds, setSelectedBizIds] = useState<number[]>([]);
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizEditMode, setBizEditMode] = useState(true);
  const [filterEditMode, setFilterEditMode] = useState(true);

  // -- Document requirement --
  const [docReqs, setDocReqs] = useState<DocReq[]>([]);
  const [selectedDocReq, setSelectedDocReq] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [panelMode, setPanelMode] = useState<string>("");

  // -- Add requirement modal --
  const [addReqFilteredDocTypes, setAddReqFilteredDocTypes] = useState<DocReq[]>([]);
  const [showAddReqModal, setShowAddReqModal] = useState(false);
  const [addReqBizId, setAddReqBizId] = useState<number | null>(null);
  const [addReqDocId, setAddReqDocId] = useState<number | null>(null);
  const [addReqSaving, setAddReqSaving] = useState(false);
  const [addReqExistingDocNames, setAddReqExistingDocNames] = useState<string[]>([]);
  const [addReqLoadingDocs, setAddReqLoadingDocs] = useState(false);

  // -- Payments modal (for assets) --
  const [paymentsModal, setPaymentsModal] = useState(false);
  const [paymentAssetId, setPaymentAssetId] = useState<number | null>(null);
  const [paymentAssetName, setPaymentAssetName] = useState("");
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [payEditId, setPayEditId] = useState<number | null>(null);
  const [payAccNo, setPayAccNo] = useState("");
  const [payBankId, setPayBankId] = useState<number | null>(null);
  const [payBranchId, setPayBranchId] = useState<number | null>(null);
  const [payBranches, setPayBranches] = useState<Branch[]>([]);
  const [payAmount, setPayAmount] = useState("");
  const [payModeId, setPayModeId] = useState<number | null>(null);
  const [payRefNo, setPayRefNo] = useState("");
  const [payDate, setPayDate] = useState("");
  const [payCvLoan, setPayCvLoan] = useState<number | null>(null);
  const [payAccTypeId, setPayAccTypeId] = useState<number | null>(null);
  const [payFile, setPayFile] = useState<File | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);
  const [payAccCrossClientConfirm, setPayAccCrossClientConfirm] = useState(false);
  const [payAccCrossClientMsg, setPayAccCrossClientMsg] = useState("");
  const [payAccCrossClientMatch, setPayAccCrossClientMatch] = useState<{ ins_id: number | null; ins_branch_id: number | null; account_type_id: number | null; cv_loan_typ: number | null; account_id: number } | null>(null);
  const [payAccAutoSelected, setPayAccAutoSelected] = useState(false);
  const [payFileCheck, setPayFileCheck] = useState<FileCheckState>(null);
  const [directFileCheck, setDirectFileCheck] = useState<FileCheckState>(null);
  const [bankAccRepayCheck, setBankAccRepayCheck] = useState<FileCheckState>(null);
  const [attachFileCheck, setAttachFileCheck] = useState<FileCheckState>(null);
  // Separate state for the Replace flow — avoids cross-contamination with Add New
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceFileCheck, setReplaceFileCheck] = useState<FileCheckState>(null);
  const [payExistingRepayFile, setPayExistingRepayFile] = useState<{ attachment_id: number; attach_path: string; attach_bkt: string } | null>(null);
  const [payRepayLoadingId, setPayRepayLoadingId] = useState<number | null>(null);
  const [payRowRepayMap, setPayRowRepayMap] = useState<Record<number, { attach_path: string; attach_bkt: string } | "none">>({});

  // -- Sale Receipt modal (for sold assets) --
  const [saleReceiptModal, setSaleReceiptModal] = useState(false);
  const [saleReceiptAssetId, setSaleReceiptAssetId] = useState<number | null>(null);
  const [saleReceiptAssetName, setSaleReceiptAssetName] = useState("");
  const [receipts, setReceipts] = useState<SaleReceiptRow[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);
  const [rcpEditId, setRcpEditId] = useState<number | null>(null);
  const [rcpMode, setRcpMode] = useState<"CASH" | "EFT">("CASH");
  const [rcpDate, setRcpDate] = useState("");
  const [rcpAmount, setRcpAmount] = useState("");
  const [rcpBankId, setRcpBankId] = useState<number | null>(null);
  const [rcpBranchId, setRcpBranchId] = useState<number | null>(null);
  const [rcpBranches, setRcpBranches] = useState<Branch[]>([]);
  const [rcpAccId, setRcpAccId] = useState<number | null>(null);
  const [rcpRefNo, setRcpRefNo] = useState("");
  const [rcpIsOther, setRcpIsOther] = useState(false);
  const [rcpOtherAccNo, setRcpOtherAccNo] = useState("");
  const [rcpOtherIfsc, setRcpOtherIfsc] = useState("");
  const [rcpOtherPersonName, setRcpOtherPersonName] = useState("");
  const [rcpOtherPersonMobile, setRcpOtherPersonMobile] = useState("");
  const [clientLoanAccounts, setClientLoanAccounts] = useState<LoanAccountRow[]>([]);
  const [savingReceipt, setSavingReceipt] = useState(false);

  // -- Data panels --
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [investments, setInvestments] = useState<InvestRow[]>([]);
  const [stocks, setStocks] = useState<StockRow[]>([]);
  const [partyClients, setPartyClients] = useState<PartyClientRow[]>([]);
  const [loadingPanel, setLoadingPanel] = useState(false);

  // -- Attachment modal --
  const [attachModal, setAttachModal] = useState<{ open: boolean; refTable: string; refId: number; attachMode: string }>({ open: false, refTable: "", refId: 0, attachMode: "" });
  const [attachments, setAttachments] = useState<AttachRow[]>([]);
  const [loadingAttach, setLoadingAttach] = useState(false);
  const [attachFile, setAttachFile] = useState<File | null>(null);
  const [attachTypeId, setAttachTypeId] = useState<number | null>(null);
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [attachFileKey, setAttachFileKey] = useState(0);
  const [replacingAttachId, setReplacingAttachId] = useState<number | null>(null); // attachment_id being replaced

  // -- Asset modal --
  const [assetModal, setAssetModal] = useState(false);
  const [assetEditId, setAssetEditId] = useState<number | null>(null);
  const [assetName, setAssetName] = useState("");
  const [assetTypeId, setAssetTypeId] = useState<number | null>(null);
  const [assetPurchaseDate, setAssetPurchaseDate] = useState("");
  const [assetSoldDate, setAssetSoldDate] = useState("");
  const [assetPurchaseFrom, setAssetPurchaseFrom] = useState("");
  const [assetGstn, setAssetGstn] = useState("");
  const [savingAsset, setSavingAsset] = useState(false);

  // -- Investment modal --
  const [investModal, setInvestModal] = useState(false);
  const [investEditId, setInvestEditId] = useState<number | null>(null);
  const [investTypeId, setInvestTypeId] = useState<number | null>(null);
  const [investName, setInvestName] = useState("");
  const [investPan, setInvestPan] = useState("");
  const [investAccNo, setInvestAccNo] = useState("");
  const [investAmount, setInvestAmount] = useState("");
  const [investBankId, setInvestBankId] = useState<number | null>(null);
  const [investBranchId, setInvestBranchId] = useState<number | null>(null);
  const [investStartDate, setInvestStartDate] = useState("");
  const [investEndDate, setInvestEndDate] = useState("");
  const [investBranches, setInvestBranches] = useState<Branch[]>([]);
  const [savingInvest, setSavingInvest] = useState(false);

  // -- Stock modal --
  const [stockModal, setStockModal] = useState(false);
  const [stockEditId, setStockEditId] = useState<number | null>(null);
  const [stockName, setStockName] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [stockValue, setStockValue] = useState("");
  const [stockDate, setStockDate] = useState("");
  const [savingStock, setSavingStock] = useState(false);

  // -- Ledger modal --
  const [ledgerModal, setLedgerModal] = useState(false);
  const [ledgerEditId, setLedgerEditId] = useState<number | null>(null);
  const [ledgerPartyId, setLedgerPartyId] = useState<number | null>(null);
  const [ledgerDetailId, setLedgerDetailId] = useState<number | null>(null);
  const [ledgerDate, setLedgerDate] = useState("");
  const [ledgerAmount, setLedgerAmount] = useState("");
  const [ledgerPartyName, setLedgerPartyName] = useState("");
  const [ledgerPartyPan, setLedgerPartyPan] = useState("");
  const [ledgerPartyGst, setLedgerPartyGst] = useState("");
  const [ledgerPartyType, setLedgerPartyType] = useState<number | null>(null);
  const [ledgerPartyStart, setLedgerPartyStart] = useState("");
  const [ledgerPartyEnd, setLedgerPartyEnd] = useState("");
  const [ledgerPartyActiveFlag, setLedgerPartyActiveFlag] = useState(true);
  const [ledgerPartyMatches, setLedgerPartyMatches] = useState<PartyClientRow[]>([]);
  const [savingLedger, setSavingLedger] = useState(false);

  // -- Direct upload modal --
  const [directUploadModal, setDirectUploadModal] = useState(false);
  const [directDocType, setDirectDocType] = useState("");
  const [directFile, setDirectFile] = useState<File | null>(null);
  const [directFileKey, setDirectFileKey] = useState(0);
  const [directDocName, setDirectDocName] = useState("");
  const [directDocTypeId, setDirectDocTypeId] = useState<number | null>(null);
  const [uploadingDirect, setUploadingDirect] = useState(false);
  const [directDocs, setDirectDocs] = useState<DirectDocRow[]>([]);
  const [loadingDirectDocs, setLoadingDirectDocs] = useState(false);

  // -- Bank Account modal --
  const [bankAccModal, setBankAccModal] = useState(false);
  const [bankAccEditId, setBankAccEditId] = useState<number | null>(null);
  const [bankAccInsId, setBankAccInsId] = useState<number | null>(null);
  const [bankAccBranchId, setBankAccBranchId] = useState<number | null>(null);
  const [bankAccTypeId, setBankAccTypeId] = useState<number | null>(null);
  const [bankAccNum, setBankAccNum] = useState("");
  const [bankAccEmail, setBankAccEmail] = useState("");
  const [bankAccPwd, setBankAccPwd] = useState("");
  const [bankAccOdLimit, setBankAccOdLimit] = useState("");
  const [bankAccStmtSub, setBankAccStmtSub] = useState("");
  const [bankAccVehicleNo, setBankAccVehicleNo] = useState("");
  const [bankAccCvLoan, setBankAccCvLoan] = useState<number | null>(null);
  const [bankAccBranches, setBankAccBranches] = useState<Branch[]>([]);
  const [savingBankAcc, setSavingBankAcc] = useState(false);
  const [bankAccRepayFile, setBankAccRepayFile] = useState<File | null>(null);
  const [bankAccExistingRepayFile, setBankAccExistingRepayFile] = useState<{ attachment_id: number; attach_path: string; attach_bkt: string } | null>(null);

  // Ref: if set after saveAsset, open sale receipts for this asset
  const pendingReceiptsAsset = useRef<{ id: number; name: string } | null>(null);

  // -- PDF viewer modal --
  const [pdfViewerModal, setPdfViewerModal] = useState(false);
  const [pdfViewerKey, setPdfViewerKey] = useState("");
  const [pdfViewerBucket, setPdfViewerBucket] = useState("");
  const [pdfViewerTitle, setPdfViewerTitle] = useState("");

  // -- Missing doc warning modal --
  const [missingDocModal, setMissingDocModal] = useState(false);
  const [missingDocItems, setMissingDocItems] = useState<MissingDocItem[]>([]);
  const [missingDocReasonId, setMissingDocReasonId] = useState<number | null>(null);
  const [missingDocPendingDocId, setMissingDocPendingDocId] = useState<number | null>(null);
  const [missingDocPendingLabel, setMissingDocPendingLabel] = useState("");
  const [savingMissingWarning, setSavingMissingWarning] = useState(false);
  const [checkingMissingDocs, setCheckingMissingDocs] = useState(false);

  // -- Branch add modal (IFSC) --
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [branchIfsc, setBranchIfsc] = useState("");
  const [branchNameInput, setBranchNameInput] = useState("");
  const [branchAddrInput, setBranchAddrInput] = useState("");
  const [branchIfscResult, setBranchIfscResult] = useState<any>(null);
  const [addingBranch, setAddingBranch] = useState(false);

  // -----------------------------------------------------------------------------
  // Load all LOVs + financial institutions on auth
  // -----------------------------------------------------------------------------

  useEffect(() => {
    if (status !== "authenticated" || lovLoaded) return;
    setLovError(null);
    (async () => {
      try {
        const [lovRes, instRes] = await Promise.all([
          gql(Q_LOV),
          gql(Q_FIN_INST),
        ]);
        setAllLov(lovRes.common_lov_t ?? []);
        setFinInsts(instRes.fins_fin_ins_t ?? []);
        setLovLoaded(true);
      } catch (e: any) {
        setLovError(e.message || "Unknown error");
      }
    })();
  }, [status, lovLoaded, lovRetry]);

  // --- LOV helpers -------------------------------------------------------------

  function getLov(fieldName: string) {
    return allLov.filter(l => l.field_name === fieldName).map(l => ({ label: l.value, value: l.lov_id }));
  }

  function getLovLabel(fieldName: string, id: number | null | undefined) {
    if (!id) return "—";
    return allLov.find(l => l.field_name === fieldName && l.lov_id === id)?.value ?? String(id);
  }

  const groupOptions = getLov("Group");
  const assetTypeOptions = getLov("Asset Type");
  const attachTypeOptions = getLov("Attachment Type");
  const investTypeOptions = getLov("Investment Type");
  const paymentTypeOptions = getLov("Payment Type");
  const clientPartyTypeOptions = getLov("Client Party Type");
  const ledgerTypeOptions = (() => {
    const labels = LEDGER_TYPE_LABELS[panelMode] ?? [];
    if (!labels.length) return clientPartyTypeOptions;
    return clientPartyTypeOptions.filter(o => labels.some(l => o.label.toLowerCase() === l.toLowerCase()));
  })();

  // --- Load clients on group change -----------------------------------------

  useEffect(() => {
    setSelectedClient(null);
    setClients([]);
    setBizTypes([]);
    setSelectedBizIds([]);
    setDocReqs([]);
    setSelectedDocReq(null);
    setActivePanel(null);
    setFilterEditMode(true);
    if (!selectedGroup || status !== "authenticated") return;
    setLoadingClients(true);
    gql(Q_CLIENTS, { group: selectedGroup })
      .then(d => setClients(d.party_client_t ?? []))
      .catch(() => toast("Failed to load clients", "error"))
      .finally(() => setLoadingClients(false));
  }, [selectedGroup, status]);

  // --- Load business types on client change ---------------------------------

  useEffect(() => {
    setBizTypes([]);
    setSelectedBizIds([]);
    setDocReqs([]);
    setSelectedDocReq(null);
    setActivePanel(null);
    setBizEditMode(true);
    if (!selectedClient) return;
    gql(Q_BUSINESS_TYPES, { client_id: selectedClient })
      .then(d => {
        const rows: BizType[] = d.party_business_t ?? [];
        setBizTypes(rows);
        const activeIds = rows.filter(r => r.active_flag).map(r => r.lov_t.lov_id);
        setSelectedBizIds(activeIds);
        // If client already has saved biz types, skip step 1 and go straight to step 2
        if (activeIds.length > 0) setBizEditMode(false);
      })
      .catch(() => toast("Failed to load business types", "error"));
  }, [selectedClient]);

  // --- Derive doc requirements from selected biz types ---------------------

  useEffect(() => {
    setDocReqs([]);
    setSelectedDocReq(null);
    setActivePanel(null);
    if (!selectedBizIds.length || !selectedClient) return;
    (async () => {
      try {
        const rows: DocReq[] = (await gql(Q_DOC_REQS, { b_lov_ids: selectedBizIds })).party_doc_business_t ?? [];
        // Only show tabs where this client already has =1 record for that doc type
        const counts = await Promise.all(rows.map(r => getDocRecordCount(r.doc_id, r.lov_t.value)));
        setDocReqs(rows.filter((_, i) => counts[i] > 0));
      } catch {
        toast("Failed to load document requirements", "error");
      }
    })();
  }, [selectedBizIds, bizTypes, selectedClient]);

  // --- Fetch existing doc types for selected biz type in Add Req modal ------

  useEffect(() => {
    setAddReqDocId(null);
    setAddReqExistingDocNames([]);
    setAddReqFilteredDocTypes([]);
    if (!addReqBizId) return;
    setAddReqLoadingDocs(true);
    const bizLovId = bizTypes.find(b => b.busisness_id === addReqBizId)?.lov_t.lov_id;
    if (!bizLovId) { setAddReqLoadingDocs(false); return; }
    (async () => {
      try {
        // Query doc types already configured for this business TYPE + full LOV in parallel
        const [scopedRes, lovRes] = await Promise.all([
          gql(Q_DOC_NAMES_FOR_BIZ_LOV, { b_lov_id: bizLovId }),
          gql(Q_ALL_DOC_TYPE_LOV),
        ]);

        // Names already configured for this specific business type (= already showing as tabs)
        const scopedNames: string[] = (scopedRes.party_doc_business_t ?? [])
          .map((r: { lov_t: { value: string } | null }) => r.lov_t?.value ?? "")
          .filter(Boolean);

        // Exclude only tabs already showing (those with =1 record) — not all configured types
        const existingTabNames = docReqs.map(d => d.lov_t.value);
        setAddReqExistingDocNames(existingTabNames);

        // Show all doc types configured for this business type (dropdown filtered in JSX)
        const allLovItems: { lov_id: number; value: string }[] = lovRes.common_lov_t ?? [];
        setAddReqFilteredDocTypes(
          allLovItems
            .filter(l => scopedNames.includes(l.value))
            .map(l => ({ id: 0, doc_id: l.lov_id, lov_t: { lov_id: l.lov_id, value: l.value } }))
        );
      } catch {
        // silent
      } finally {
        setAddReqLoadingDocs(false);
      }
    })();
  }, [addReqBizId, bizTypes, docReqs]);

  // --- Save business types ---------------------------------------------------

  async function saveBizTypes() {
    if (!selectedClient) return;
    setSavingBiz(true);
    try {
      const bizLov = getLov("Business Type");
      const updateRows: { where: object; _set: object }[] = [];
      const insertObjects: object[] = [];

      for (const lovId of bizLov.map(o => Number(o.value))) {
        const existing = bizTypes.find(b => b.lov_t.lov_id === lovId);
        const nowSelected = selectedBizIds.includes(lovId);

        if (existing) {
          if (existing.active_flag && !nowSelected) {
            updateRows.push({ where: { busisness_id: { _eq: existing.busisness_id } }, _set: { active_flag: false, end_date: todayStr() } });
          } else if (!existing.active_flag && nowSelected) {
            updateRows.push({ where: { busisness_id: { _eq: existing.busisness_id } }, _set: { active_flag: true, end_date: null } });
          }
        } else if (nowSelected) {
          insertObjects.push({ client_id: selectedClient, busisness_lov_id: lovId, active_flag: true, created_by: session?.user?.userId ?? null });
        }
      }

      if (updateRows.length) await gql(M_UPDATE_BIZ_MANY, { updates: updateRows });
      if (insertObjects.length) await gql(M_INSERT_BIZ_MANY, { objects: insertObjects });

      // Refresh
      const d = await gql(Q_BUSINESS_TYPES, { client_id: selectedClient });
      const rows: BizType[] = d.party_business_t ?? [];
      setBizTypes(rows);
      setSelectedBizIds(rows.filter(r => r.active_flag).map(r => r.lov_t.lov_id));
      setBizEditMode(false);
      toast("Business types saved", "success");
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingBiz(false);
    }
  }

  // --- Add document requirement --------------------------------------------

  async function addDocReq() {
    if (!addReqBizId || !addReqDocId) { toast("Select a business type and document type", "warning"); return; }
    setAddReqSaving(true);
    try {
      const bizLovId = bizTypes.find(b => b.busisness_id === addReqBizId)?.lov_t.lov_id;
      if (!bizLovId) { toast("Could not resolve business type", "error"); return; }
      await gql(M_INSERT_DOC_REQ, {
        objects: [{ b_id: bizLovId, doc_id: addReqDocId, active_flag: true, created_by: session?.user?.userId ?? null }],
      });
      toast("Requirement added", "success");
      setShowAddReqModal(false);
      const savedDocId = addReqDocId;
      setAddReqBizId(null);
      setAddReqDocId(null);
      // Refresh tabs: include all with =1 record PLUS the newly added one (0 records yet)
      if (selectedBizIds.length && selectedClient) {
        const rows: DocReq[] = (await gql(Q_DOC_REQS, { b_lov_ids: selectedBizIds })).party_doc_business_t ?? [];
        const counts = await Promise.all(rows.map(r => getDocRecordCount(r.doc_id, r.lov_t.value)));
        const visible = rows.filter((r, i) => counts[i] > 0 || r.doc_id === savedDocId);
        setDocReqs(visible);
        // Auto-open the newly added tab so user can add records immediately
        const newRow = visible.find(r => r.doc_id === savedDocId);
        if (newRow) {
          setSelectedDocReq(newRow.doc_id);
          loadPanel(newRow.lov_t.value);
        }
      }
    } catch (e: any) {
      toast(e.message || "Failed to add requirement", "error");
    } finally {
      setAddReqSaving(false);
    }
  }

  // --- Remove document requirement ------------------------------------------

  async function getDocRecordCount(docId: number, docLabel: string): Promise<number> {
    const clientId = selectedClient;
    if (!clientId) return 0;
    if (ASSET_MODE_MAP[docLabel]) {
      const mode = ASSET_MODE_MAP[docLabel];
      const typeLabels = ASSET_TYPE_LABELS[mode] ?? [];
      const typeIds = allLov.filter(l => l.field_name === "Asset Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
      if (!typeIds.length) {
        // No matching LOV type entries — mirror loadPanel fallback: count all assets for client
        const r = await gql(Q_ALL_CLIENT_ASSET_COUNT, { clientId });
        return r.party_client_asset_t_aggregate?.aggregate?.count ?? 0;
      }
      const r = await gql(Q_ASSET_RECORD_COUNT, { clientId, typeIds });
      return r.party_client_asset_t_aggregate?.aggregate?.count ?? 0;
    } else if (ACCOUNT_MODE_MAP[docLabel]) {
      const mode = ACCOUNT_MODE_MAP[docLabel];
      const addl1 = ACCOUNT_TYPE_ADDL1_MAP[mode];
      const typeLabels = ACCOUNT_TYPE_LABELS[mode] ?? [];
      const typeIds = allLov.filter(l =>
        l.field_name === "Account Type" &&
        (addl1 ? l.addl_value1 === addl1 : typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase())))
      ).map(l => l.lov_id);
      if (!typeIds.length) return 0;
      const r = await gql(Q_ACCOUNT_RECORD_COUNT, { clientId, typeIds });
      return r.fins_account_t_aggregate?.aggregate?.count ?? 0;
    } else if (LEDGER_MODE_MAP[docLabel]) {
      const r = await gql(Q_LEDGER_RECORD_COUNT, { clientId });
      return r.party_client_party_ledger_t_aggregate?.aggregate?.count ?? 0;
    } else if (INVEST_MODE_MAP[docLabel]) {
      const mode = INVEST_MODE_MAP[docLabel];
      const typeLabels = INVEST_TYPE_LABELS[mode] ?? [];
      const typeIds = allLov.filter(l => l.field_name === "Investment Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
      if (!typeIds.length) return 0;
      const r = await gql(Q_INVEST_RECORD_COUNT, { clientId, typeIds });
      return r.party_client_investment_t_aggregate?.aggregate?.count ?? 0;
    } else if (docLabel === "Closing Stock") {
      const r = await gql(Q_STOCK_RECORD_COUNT, { clientId });
      return r.party_stock_t_aggregate?.aggregate?.count ?? 0;
    } else {
      // Look up the matching Attachment Type LOV by value
      // "Other Document (Pdf)" requirement maps to Attachment Type "Other"
      const attachTypeName = docLabel === "Other Document (Pdf)" ? "Other" : docLabel;
      const attachLov = allLov.find(l => l.field_name === "Attachment Type" && l.value === attachTypeName);
      const r = await gql(Q_OTHER_DOC_BY_CLIENT, { client_id: clientId, doc_type_id: attachLov?.lov_id ?? 0 });
      return (r.party_other_document_t ?? []).length;
    }
  }

  async function removeDocReq(id: number, docId: number, docLabel: string) {
    try {
      const count = await getDocRecordCount(docId, docLabel);
      if (count > 0) {
        toast(`Cannot remove "${docLabel}" — ${count} record${count !== 1 ? "s" : ""} already exist for this type`, "warning");
        return;
      }
    } catch {
      toast("Could not verify records — remove aborted", "error");
      return;
    }
    if (!confirm(`Remove "${docLabel}" from this business type?`)) return;
    try {
      await gql(M_DELETE_DOC_REQ, { id });
      setDocReqs(prev => prev.filter(d => d.id !== id));
      if (selectedDocReq === docReqs.find(d => d.id === id)?.doc_id) {
        setSelectedDocReq(null);
        setActivePanel(null);
      }
      toast(`"${docLabel}" removed`, "success");
    } catch (e: any) {
      toast(e.message || "Failed to remove requirement", "error");
    }
  }

  // --- Load data panel ------------------------------------------------------

  async function loadPanel(docLabel: string) {
    if (!selectedClient) return;
    setLoadingPanel(true);
    setActivePanel(null);
    try {
      if (ASSET_MODE_MAP[docLabel]) {
        const mode = ASSET_MODE_MAP[docLabel];
        const typeLabels = ASSET_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l => l.field_name === "Asset Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
        const where = { client_id: { _eq: selectedClient }, active_flag: { _eq: true }, ...(typeIds.length ? { asset_type_id: { _in: typeIds } } : {}) };
        const d = await gql(Q_ASSETS, { where });
        setAssets(d.party_client_asset_t ?? []);
        setPanelMode(mode);
        setActivePanel("assets");
      } else if (ACCOUNT_MODE_MAP[docLabel]) {
        const mode = ACCOUNT_MODE_MAP[docLabel];
        const addl1 = ACCOUNT_TYPE_ADDL1_MAP[mode];
        const typeLabels = ACCOUNT_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l =>
          l.field_name === "Account Type" &&
          (addl1 ? l.addl_value1 === addl1 : typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase())))
        ).map(l => l.lov_id);
        const where = { client_id: { _eq: selectedClient }, active_flag: { _eq: true }, ...(typeIds.length ? { account_type_id: { _in: typeIds } } : {}) };
        const d = await gql(Q_ACCOUNTS, { where });
        setAccounts(d.fins_account_t ?? []);
        setPanelMode(mode);
        setActivePanel("accounts");
      } else if (LEDGER_MODE_MAP[docLabel]) {
        const mode = LEDGER_MODE_MAP[docLabel];
        const ledgerTypeLabels = LEDGER_TYPE_LABELS[mode] ?? [];
        const ledgerTypeIds = allLov
          .filter(l => l.field_name === "Client Party Type" && ledgerTypeLabels.some(tl => l.value.toLowerCase() === tl.toLowerCase()))
          .map(l => l.lov_id);
        const where = {
          client_party_t: { client_id: { _eq: selectedClient } },
          active_flag: { _eq: true },
          ...(ledgerTypeIds.length ? { detail_id: { _in: ledgerTypeIds } } : {}),
        };
        const [ledgerRes, partyRes] = await Promise.all([
          gql(Q_PARTY_LEDGER, { where }),
          gql(Q_PARTY_CLIENTS, { client_id: selectedClient }),
        ]);
        setLedger(ledgerRes.party_client_party_ledger_t ?? []);
        setPartyClients(partyRes.party_client_party_t ?? []);
        setPanelMode(mode);
        setActivePanel("ledger");
      } else if (INVEST_MODE_MAP[docLabel]) {
        const mode = INVEST_MODE_MAP[docLabel];
        const typeLabels = INVEST_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l => l.field_name === "Investment Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
        const where = { client_id: { _eq: selectedClient }, active_flag: { _eq: true }, ...(typeIds.length ? { investment_type_id: { _in: typeIds } } : {}) };
        const d = await gql(Q_INVESTMENTS, { where });
        setInvestments(d.party_client_investment_t ?? []);
        setPanelMode(mode);
        setActivePanel("investments");
      } else if (docLabel === "Closing Stock") {
        const d = await gql(Q_STOCKS, { client_id: selectedClient });
        setStocks(d.party_stock_t ?? []);
        setActivePanel("stocks");
      } else if (docLabel === "Partnership Deed") {
        setDirectDocType("Partnership Deed");
        setPanelMode("Part");
        setActivePanel("direct-upload");
        const partLov = allLov.find(l => l.field_name === "Attachment Type" && l.value === "Partnership Deed");
        setDirectDocTypeId(partLov?.lov_id ?? null);
        loadDirectDocs(partLov?.lov_id ?? 0);
      } else if (docLabel === "Other Document (Pdf)") {
        setDirectDocType("Other Document");
        setPanelMode("Other");
        setActivePanel("direct-upload");
        const otherLov = allLov.find(l => l.field_name === "Attachment Type" && l.value === "Other");
        setDirectDocTypeId(otherLov?.lov_id ?? null);
        loadDirectDocs(otherLov?.lov_id ?? 0);
      } else {
        // Fallback for any other direct-upload document type (e.g. Form-16)
        setDirectDocType(docLabel);
        setPanelMode("Other");
        setActivePanel("direct-upload");
        const fallbackLov = allLov.find(l => l.field_name === "Attachment Type" && l.value === docLabel);
        setDirectDocTypeId(fallbackLov?.lov_id ?? null);
        loadDirectDocs(fallbackLov?.lov_id ?? 0);
      }
    } catch (e: any) {
      toast(e.message || "Failed to load data", "error");
    } finally {
      setLoadingPanel(false);
    }
  }

  // --- Open attachment modal ------------------------------------------------

  async function openAttachments(refTable: string, refId: number, attachMode: string, defaultTypeLabel?: string) {
    const defaultId = defaultTypeLabel
      ? (attachTypeOptions.find(o => o.label.toLowerCase().includes(defaultTypeLabel.toLowerCase()))?.value as number ?? null)
      : null;
    setAttachModal({ open: true, refTable, refId, attachMode });
    setAttachFile(null);
    setAttachFileCheck(null);
    setAttachTypeId(defaultId);
    setReplacingAttachId(null);
    setReplaceFile(null);
    setReplaceFileCheck(null);
    setLoadingAttach(true);
    try {
      const d = await gql(Q_ATTACHMENTS, { ref_table: refTable, ref_id: refId });
      setAttachments(d.common_attachment_t ?? []);
    } catch {
      toast("Failed to load attachments", "error");
    } finally {
      setLoadingAttach(false);
    }
  }

  // --- Upload attachment ----------------------------------------------------

  async function uploadAttachment() {
    if (!attachFile || !attachTypeId || !attachModal.refId) {
      toast("Select file and attachment type", "warning");
      return;
    }
    setUploadingAttach(true);
    try {
      // Hash-based duplicate check before upload
      const hashFd = new FormData();
      hashFd.append("file", attachFile);
      hashFd.append("ref_table", attachModal.refTable);
      hashFd.append("ref_id", String(attachModal.refId));
      const hashRes = await fetch("/api/client/check-attachment-hash-with-ref", { method: "POST", body: hashFd });
      const hashData = JSON.parse(await decrypt(await hashRes.text())) as HashCheckResult;
      if (hashData.status === false) {
        toast(buildDupMsg(hashData, "Duplicate file — already uploaded for this record"), "warning");
        setUploadingAttach(false);
        return;
      }

      const attachTypeName = getLovLabel("Attachment Type", attachTypeId);
      const fd = new FormData();
      fd.append("file", attachFile);
      fd.append("ref_id", String(attachModal.refId));
      fd.append("ref_table", attachModal.refTable);
      fd.append("attachment_type", attachTypeName);
      fd.append("bucket", "master-docs");
      if (hashData.sha256_hash) fd.append("doc_hash", hashData.sha256_hash);
      const j = await attachPost(fd);
      if (!j.success) throw new Error(j.error || "Upload failed");
      const d = await gql(Q_ATTACHMENTS, { ref_table: attachModal.refTable, ref_id: attachModal.refId });
      setAttachments(d.common_attachment_t ?? []);
      setAttachFile(null);
      setAttachFileCheck(null);
      setAttachTypeId(null);
      setAttachFileKey(k => k + 1);
      toast("Attachment uploaded", "success");
      // Resolve any pending missing-doc records for this record
      gql(M_RESOLVE_MISSING_ATTACH, { client_id: selectedClient, ref_table: attachModal.refTable, ref_id: attachModal.refId }).catch(() => null);
    } catch (e: any) {
      toast(e.message || "Upload failed", "error");
    } finally {
      setUploadingAttach(false);
    }
  }

  // --- Payments (for assets) ------------------------------------------------

  async function openPayments(assetId: number, assetName: string) {
    setPaymentAssetId(assetId);
    setPaymentAssetName(assetName);
    setPayments([]);
    setPayRowRepayMap({});
    resetPayForm();
    setPaymentsModal(true);
    setLoadingPayments(true);
    try {
      const d = await gql(Q_PAYMENTS, { asset_id: assetId });
      setPayments(d.party_asset_payment_t ?? []);
    } catch (e: any) {
      toast(e.message || "Failed to load payments", "error");
    } finally {
      setLoadingPayments(false);
    }
  }

  function resetPayForm() {
    setPayEditId(null); setPayAccNo(""); setPayBankId(null); setPayBranchId(null);
    setPayBranches([]); setPayAmount(""); setPayModeId(null); setPayRefNo("");
    setPayDate(""); setPayCvLoan(null); setPayAccTypeId(null); setPayFile(null);
    setPayAccCrossClientConfirm(false); setPayAccCrossClientMsg(""); setPayAccCrossClientMatch(null);
    setPayAccAutoSelected(false);
    setPayFileCheck(null);
    setPayExistingRepayFile(null);
  }

  function openEditPayment(row: PaymentRow) {
    setPayEditId(row.payment_id);
    setPayAccNo(row.account_no ?? "");
    setPayBankId(row.ins_id);
    setPayBranchId(row.ins_branch_id);
    setPayAmount(String(row.amount));
    setPayModeId(row.payment_mode_id);
    setPayRefNo(row.ref_no ?? "");
    setPayDate(row.payment_date?.split("T")[0] ?? "");
    setPayAccTypeId(row.fins_account_t?.account_type_id ?? null);
    setPayCvLoan(row.fins_account_t?.cv_loan_typ ?? null);
    if (row.ins_id) loadPayBranches(row.ins_id);
    if (row.fins_account_t?.account_id) {
      loadPayAccRepaySchedule(row.fins_account_t.account_id);
    } else if (row.account_no) {
      // Fallback for older records where account_id FK was not saved
      gql(Q_DUP_ACCOUNT, { normalized: normalizeStr(row.account_no), account_id: -1 })
        .then(r => {
          const acc = (r.fins_account_t ?? [])[0];
          if (acc?.account_id) loadPayAccRepaySchedule(acc.account_id);
          else setPayExistingRepayFile(null);
        })
        .catch(() => setPayExistingRepayFile(null));
    } else {
      setPayExistingRepayFile(null);
    }
  }

  async function loadPayBranches(insId: number) {
    try {
      const d = await gql(Q_BRANCHES, { ins_id: insId });
      setPayBranches(d.fins_fin_ins_branch_t ?? []);
    } catch { setPayBranches([]); }
  }

  async function checkPayAccNo() {
    const norm = normalizeStr(payAccNo);
    if (!norm) return;
    try {
      const res = await gql(Q_DUP_ACCOUNT, { normalized: norm, account_id: -1 });
      const match = (res.fins_account_t ?? [])[0];
      if (!match) return;
      if (match.client_id === selectedClient) {
        setPayBankId(match.ins_id ?? null);
        setPayBranchId(match.ins_branch_id ?? null);
        setPayAccTypeId(match.account_type_id ?? null);
        setPayCvLoan(match.cv_loan_typ ?? null);
        if (match.ins_id) loadPayBranches(match.ins_id);
        setPayAccAutoSelected(true);
        toast("Existing account auto-selected", "success");
        loadPayAccRepaySchedule(match.account_id);
      } else {
        const clientName = match.client_t?.legal_name ?? `Client #${match.client_id}`;
        setPayAccCrossClientMsg(`Account "${payAccNo}" already exists for another client (${clientName}). Confirming will log a warning and save this as a new record for the current client.`);
        setPayAccCrossClientMatch({ ins_id: match.ins_id ?? null, ins_branch_id: match.ins_branch_id ?? null, account_type_id: match.account_type_id ?? null, cv_loan_typ: match.cv_loan_typ ?? null, account_id: match.account_id });
        setPayAccCrossClientConfirm(true);
      }
    } catch { /* non-blocking */ }
  }

  async function confirmPayAccCrossClient() {
    await gql(M_WARNING_LOG, {
      objects: [{ client_id: selectedClient, message: `Account number ${payAccNo} already belongs to another client`, created_by: session?.user?.userId ?? null, approve_flag: false }]
    }).catch(() => null);
    // Auto-fill bank / branch / account type from the matched cross-client account
    if (payAccCrossClientMatch) {
      setPayBankId(payAccCrossClientMatch.ins_id);
      setPayBranchId(payAccCrossClientMatch.ins_branch_id);
      setPayAccTypeId(payAccCrossClientMatch.account_type_id);
      setPayCvLoan(payAccCrossClientMatch.cv_loan_typ);
      if (payAccCrossClientMatch.ins_id) loadPayBranches(payAccCrossClientMatch.ins_id);
      loadPayAccRepaySchedule(payAccCrossClientMatch.account_id);
    }
    setPayAccCrossClientConfirm(false);
    setPayAccCrossClientMsg("");
    setPayAccCrossClientMatch(null);
  }

  function cancelPayAccCrossClient() {
    setPayAccCrossClientConfirm(false);
    setPayAccCrossClientMsg("");
    setPayAccCrossClientMatch(null);
    setPayAccNo("");
  }

  async function loadPayAccRepaySchedule(accountId: number) {
    setPayExistingRepayFile(null);
    try {
      const d = await gql(Q_ATTACHMENTS, { ref_table: "account_t", ref_id: accountId });
      const list: AttachRow[] = d.common_attachment_t ?? [];
      const repayTypeId = allLov.find(l => l.field_name === "Attachment Type" && l.value === "Repayment Schedule")?.lov_id;
      const found = repayTypeId ? list.find(a => a.attachment_type_id === repayTypeId) : null;
      if (found) {
        setPayExistingRepayFile({ attachment_id: found.attachment_id, attach_path: found.attach_path, attach_bkt: found.attach_bkt });
        // If the user had already selected a new file before entering the account number,
        // clear it — the existing schedule is sufficient and we must not create a duplicate.
        setPayFile(prev => {
          if (prev) toast("Existing repayment schedule found — your selected file has been cleared. Select a new file only to replace it.", "warning");
          return null;
        });
      }
    } catch { /* non-blocking */ }
  }

  async function loadBankAccExistingRepay(accountId: number) {
    setBankAccExistingRepayFile(null);
    try {
      const d = await gql(Q_ATTACHMENTS, { ref_table: "account_t", ref_id: accountId });
      const list: AttachRow[] = d.common_attachment_t ?? [];
      const repayTypeId = allLov.find(l => l.field_name === "Attachment Type" && l.value === "Repayment Schedule")?.lov_id;
      const found = repayTypeId ? list.find(a => a.attachment_type_id === repayTypeId) : null;
      if (found) setBankAccExistingRepayFile({ attachment_id: found.attachment_id, attach_path: found.attach_path, attach_bkt: found.attach_bkt });
    } catch { /* non-blocking */ }
  }

  async function viewPayRowSchedule(paymentId: number, accountId: number) {
    const cached = payRowRepayMap[accountId];
    if (cached === "none") { toast("No repayment schedule uploaded for this account", "warning"); return; }
    if (cached) {
      setPdfViewerKey(cached.attach_path);
      setPdfViewerBucket(cached.attach_bkt);
      setPdfViewerTitle("Repayment Schedule");
      setPdfViewerModal(true);
      return;
    }
    setPayRepayLoadingId(paymentId);
    try {
      const d = await gql(Q_ATTACHMENTS, { ref_table: "account_t", ref_id: accountId });
      const list: AttachRow[] = d.common_attachment_t ?? [];
      const repayTypeId = allLov.find(l => l.field_name === "Attachment Type" && l.value === "Repayment Schedule")?.lov_id;
      const found = repayTypeId ? list.find(a => a.attachment_type_id === repayTypeId) : null;
      if (found) {
        const info = { attach_path: found.attach_path, attach_bkt: found.attach_bkt };
        setPayRowRepayMap(prev => ({ ...prev, [accountId]: info }));
        setPdfViewerKey(found.attach_path);
        setPdfViewerBucket(found.attach_bkt);
        setPdfViewerTitle("Repayment Schedule");
        setPdfViewerModal(true);
      } else {
        setPayRowRepayMap(prev => ({ ...prev, [accountId]: "none" }));
        toast("No repayment schedule uploaded for this account", "warning");
      }
    } catch { toast("Failed to load repayment schedule", "error"); }
    finally { setPayRepayLoadingId(null); }
  }

  async function handlePayFileSelect(file: File | null) {
    setPayFile(file);
    if (!file) { setPayFileCheck(null); return; }
    setPayFileCheck('checking');
    checkDupHashReq(file, true).then(r => setPayFileCheck(r));
  }

  async function savePayment() {
    if (!payAmount || !payModeId || !payDate || !paymentAssetId) {
      toast("Amount, mode and date are required", "warning");
      return;
    }
    const pmLabel = getLovLabel("Payment Type", payModeId).toLowerCase();
    const isCash = pmLabel.includes("cash");
    const isLoan = pmLabel.includes("loan") || pmLabel.includes("emi") || pmLabel.includes("mortgage");
    if (!isCash && !payBankId) {
      toast("Bank is required for non-cash payments", "warning");
      return;
    }
    if (isLoan && !payAccTypeId) {
      toast("Account Type is required for loan payments", "warning");
      return;
    }
    if (isLoan && allLov.find(l => l.lov_id === payAccTypeId)?.value === "CV Loan" && !payCvLoan) {
      toast("CV Loan Type is required for CV Loan payments", "warning");
      return;
    }
    // Skip mandatory check if editing an existing payment or if account already exists in system
    if (isLoan && !payFile && !payExistingRepayFile && !payAccAutoSelected && !payEditId) {
      toast("Repayment schedule is mandatory for loan payments", "warning");
      return;
    }
    if (!isCash && !isLoan && !payFile) {
      toast("Payment proof is mandatory for EFT/Cheque payments", "warning");
      return;
    }
    if (payFileCheck !== null && payFileCheck !== 'checking' && !payFileCheck.ok) {
      toast(payFileCheck.err ?? "Duplicate file — please select a different file", "warning");
      return;
    }
    setSavingPayment(true);
    try {
      // Duplicate check for payment
      if (!payEditId && payAccNo.trim()) {
        const norm = normalizeStr(payAccNo);
        const dup = await gql(Q_DUP_PAYMENT, {
          where: { asset_id: { _eq: paymentAssetId }, account_no: { _eq: norm }, active_flag: { _eq: true } },
        });
        if ((dup.party_asset_payment_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate payment for account ${payAccNo} on asset ${paymentAssetName}`, created_by: session?.user?.userId ?? null, approve_flag: false }] }).catch(() => null);
          toast("Note: Another payment already exists for this account on this asset", "warning");
        }
      }

      // For loan payments: create/find account in fins_account_t
      let loanAccountId: number | null = null;
      if (isLoan && payBankId && payAccNo.trim() && payAccTypeId) {
        const norm = normalizeStr(payAccNo);
        const accTypeLabel = allLov.find(l => l.lov_id === payAccTypeId)?.value ?? "";
        const isCvLoanType = accTypeLabel === "CV Loan";
        // Check for existing account (account_id: -1 ensures _neq is never null)
        const dupAcc = await gql(Q_DUP_ACCOUNT, { normalized: norm, account_id: -1 });
        if ((dupAcc.fins_account_t ?? []).length > 0) {
          loanAccountId = dupAcc.fins_account_t[0].account_id;
        } else {
          const accRes = await gql(M_INSERT_ACCOUNT, {
            objects: [{
              client_id: selectedClient,
              ins_id: payBankId,
              ins_branch_id: payBranchId,
              account_number: payAccNo.trim().toUpperCase(),
              normalized_account_number: norm,
              account_type_id: payAccTypeId,
              cv_loan_typ: isCvLoanType ? payCvLoan : null,
              active_flag: true,
              creation_date: nowTimestamp(),
              created_by: session?.user?.userId ?? null,
              last_updated_date: nowTimestamp(),
              last_updated_by: session?.user?.userId ?? null,
            }],
          });
          loanAccountId = accRes.insert_fins_account_t?.returning?.[0]?.account_id ?? null;
        }
        // Upload repayment schedule linked to fins_account_t
        if (payFile && loanAccountId) {
          try {
            const fd = new FormData();
            fd.append("file", payFile);
            fd.append("ref_table", "account_t");
            fd.append("ref_id", String(loanAccountId));
            fd.append("attachment_type", "Repayment Schedule");
            if (typeof payFileCheck === 'object' && payFileCheck?.hash) fd.append("doc_hash", payFileCheck.hash);
            const r = await attachPost(fd);
            if (!r.ok) { toast(r.error || "Repayment schedule upload failed", "warning"); return; }
          } catch (e: any) { toast(e.message || "Repayment schedule upload failed", "warning"); return; }
        }

        // Create loan collateral mapping (asset ? account) if not already present
        if (loanAccountId && paymentAssetId) {
          try {
            const dupColl = await gql(Q_DUP_COLLATERAL, { account_id: loanAccountId, asset_id: paymentAssetId });
            if (!(dupColl.fins_loan_collateral_t ?? []).length) {
              await gql(M_INSERT_LOAN_COLLATERAL, {
                objects: [{
                  account_id: loanAccountId,
                  asset_id: paymentAssetId,
                  active_flag: true,
                  created_by: session?.user?.userId ?? null,
                  created_at: nowTimestamp(),
                  last_updated_by: session?.user?.userId ?? null,
                  last_updated_at: nowTimestamp(),
                }],
              });
            }
          } catch { /* non-blocking — loan collateral is informational */ }
        }
      }

      const base = {
        asset_id: paymentAssetId,
        account_no: payAccNo.trim() ? normalizeStr(payAccNo).toUpperCase() : null,
        ins_id: payBankId,
        ins_branch_id: payBranchId,
        amount: Number(payAmount),
        payment_mode_id: payModeId,
        ref_no: payRefNo.trim() || null,
        payment_date: payDate,
        ...(loanAccountId !== null ? { account_id: loanAccountId } : {}),
        updated_by: session?.user?.userId ?? null,
        updated_at: nowTimestamp(),
      };
      if (payEditId) {
        await gql(M_UPDATE_PAYMENT_MANY, { updates: [{ where: { payment_id: { _eq: payEditId } }, _set: base }] });
        toast("Payment updated", "success");
      } else {
        await gql(M_INSERT_PAYMENT, { objects: [{ ...base, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowTimestamp() }] });
        toast("Payment saved", "success");
      }
      resetPayForm();
      const d = await gql(Q_PAYMENTS, { asset_id: paymentAssetId });
      setPayments(d.party_asset_payment_t ?? []);
      // Trigger repayment schedule recalculation (fire-and-forget)
      fetch("/api/client/process-repayment", { method: "GET" }).catch(() => null);
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingPayment(false);
    }
  }

  // --- Sale Receipts (for sold assets) -------------------------------------

  async function openSaleReceipts(assetId: number, assetName: string) {
    setSaleReceiptAssetId(assetId);
    setSaleReceiptAssetName(assetName);
    setReceipts([]);
    resetRcpForm();
    setSaleReceiptModal(true);
    setLoadingReceipts(true);
    if (selectedClient && clientLoanAccounts.length === 0) {
      gql(Q_CLIENT_LOAN_ACCOUNTS, { client_id: selectedClient })
        .then(d => setClientLoanAccounts(d.fins_account_t ?? []))
        .catch(() => {});
    }
    try {
      const d = await gql(Q_SALE_RECEIPTS, { asset_id: assetId });
      setReceipts(d.party_asset_sale_receipt_t ?? []);
    } catch (e: any) {
      toast(e.message || "Failed to load receipts", "error");
    } finally {
      setLoadingReceipts(false);
    }
  }

  function resetRcpForm() {
    setRcpEditId(null); setRcpMode("CASH"); setRcpDate(""); setRcpAmount("");
    setRcpBankId(null); setRcpBranchId(null); setRcpBranches([]);
    setRcpAccId(null); setRcpRefNo("");
    setRcpIsOther(false); setRcpOtherAccNo(""); setRcpOtherIfsc("");
    setRcpOtherPersonName(""); setRcpOtherPersonMobile("");
  }

  function openEditReceipt(row: SaleReceiptRow) {
    setRcpEditId(row.receipt_id);
    setRcpMode(row.receipt_mode);
    setRcpDate(row.receipt_date?.split("T")[0] ?? "");
    setRcpAmount(String(row.amount));
    setRcpBankId(row.ins_id);
    setRcpBranchId(row.ins_branch_id);
    setRcpRefNo(row.ref_no ?? "");
    const isOther = !!row.other_account_no;
    setRcpIsOther(isOther);
    if (isOther) {
      setRcpAccId(null);
      setRcpOtherAccNo(row.other_account_no ?? "");
      setRcpOtherIfsc(row.other_ifsc_code ?? "");
      setRcpOtherPersonName(row.other_person_name ?? "");
      setRcpOtherPersonMobile(row.other_person_mobile ?? "");
    } else {
      setRcpAccId(row.account_id);
      setRcpOtherAccNo(""); setRcpOtherIfsc(""); setRcpOtherPersonName(""); setRcpOtherPersonMobile("");
    }
    if (row.ins_id) loadRcpBranches(row.ins_id);
  }

  async function loadRcpBranches(insId: number) {
    try {
      const d = await gql(Q_BRANCHES, { ins_id: insId });
      setRcpBranches(d.fins_fin_ins_branch_t ?? []);
    } catch { setRcpBranches([]); }
  }

  async function saveSaleReceipt() {
    if (!rcpDate || !rcpAmount || !saleReceiptAssetId) {
      toast("Date and amount are required", "warning");
      return;
    }
    if (rcpMode === "EFT" && !rcpIsOther && !rcpBankId) {
      toast("Bank is required for own-account EFT receipts", "warning");
      return;
    }
    if (rcpMode === "EFT" && rcpIsOther && !rcpOtherAccNo.trim()) {
      toast("Account number is required for other-person receipts", "warning");
      return;
    }
    const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
    if (rcpMode === "EFT" && rcpIsOther && rcpOtherIfsc.trim() && !IFSC_RE.test(rcpOtherIfsc.trim().toUpperCase())) {
      toast("Invalid IFSC format — expected 4 letters, 0, 6 alphanumeric (e.g. SBIN0001234)", "warning"); return;
    }
    if (rcpMode === "EFT" && rcpIsOther && rcpOtherPersonMobile.trim() && !/^[6-9]\d{9}$/.test(rcpOtherPersonMobile.trim())) {
      toast("Invalid mobile number — expected 10 digits starting with 6–9", "warning"); return;
    }
    setSavingReceipt(true);
    try {
      const base = {
        receipt_date: rcpDate,
        receipt_mode: rcpMode,
        amount: Number(rcpAmount),
        ins_id: rcpMode === "EFT" && !rcpIsOther ? rcpBankId : null,
        ins_branch_id: rcpMode === "EFT" && !rcpIsOther ? rcpBranchId : null,
        ref_no: rcpRefNo.trim() || null,
        account_id: rcpMode === "EFT" && !rcpIsOther ? rcpAccId : null,
        other_account_no: rcpMode === "EFT" && rcpIsOther ? rcpOtherAccNo.trim().toUpperCase() || null : null,
        other_ifsc_code: rcpMode === "EFT" && rcpIsOther ? rcpOtherIfsc.trim().toUpperCase() || null : null,
        other_person_name: rcpMode === "EFT" && rcpIsOther ? rcpOtherPersonName.trim() || null : null,
        other_person_mobile: rcpMode === "EFT" && rcpIsOther ? rcpOtherPersonMobile.trim() || null : null,
        updated_by: session?.user?.userId ?? null,
        updated_at: nowTimestamp(),
      };
      if (rcpEditId) {
        await gql(M_UPDATE_SALE_RECEIPT, { receipt_id: rcpEditId, _set: base });
        toast("Receipt updated", "success");
      } else {
        await gql(M_INSERT_SALE_RECEIPT, {
          objects: [{ ...base, asset_id: saleReceiptAssetId, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowTimestamp() }],
        });
        toast("Receipt saved", "success");
      }
      resetRcpForm();
      const d = await gql(Q_SALE_RECEIPTS, { asset_id: saleReceiptAssetId });
      setReceipts(d.party_asset_sale_receipt_t ?? []);
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingReceipt(false);
    }
  }

  // --- Save Asset -----------------------------------------------------------

  async function saveAsset() {
    if (!assetName.trim() || !assetTypeId || !assetPurchaseDate) {
      toast("Asset name, type and purchase date are required", "warning");
      return;
    }
    const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
    if (assetGstn.trim() && !GST_RE.test(assetGstn.trim().toUpperCase())) {
      toast("Invalid Seller GSTN format — expected 15-character GST number (e.g. 27AAAAA0000A1Z5)", "warning"); return;
    }
    if (!selectedClient) return;
    setSavingAsset(true);
    try {
      const normalized = normalizeStr(assetName);
      if (!assetEditId) {
        const dup = await gql(Q_DUP_ASSET, {
          where: { normalized_asset_name: { _eq: normalized }, client_id: { _eq: selectedClient }, active_flag: { _eq: true } },
        });
        if ((dup.party_client_asset_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate asset: ${assetName}`, created_by: session?.user?.userId ?? null, approve_flag: false }] }).catch(() => null);
          toast("Warning: An asset with this name already exists for this client", "warning");
          setSavingAsset(false);
          return;
        }
      }

      let savedAssetId: number;
      if (assetEditId) {
        await gql(M_UPDATE_ASSET, {
          asset_id: assetEditId,
          _set: {
            asset_name: assetName.trim(),
            normalized_asset_name: normalized,
            asset_type_id: assetTypeId,
            purchase_date: assetPurchaseDate,
            sold_date: assetSoldDate || null,
            purchase_from: assetPurchaseFrom.trim() || null,
            gstn: assetGstn.trim().toUpperCase() || null,
            updated_by: session?.user?.userId ?? null,
            updated_at: nowTimestamp(),
          },
        });
        savedAssetId = assetEditId;
        toast("Asset updated", "success");
      } else {
        const r = await gql(M_INSERT_ASSET, {
          objects: [{
            asset_name: assetName.trim(),
            normalized_asset_name: normalized,
            asset_type_id: assetTypeId,
            purchase_date: assetPurchaseDate,
            sold_date: assetSoldDate || null,
            purchase_from: assetPurchaseFrom.trim() || null,
            gstn: assetGstn.trim().toUpperCase() || null,
            client_id: selectedClient,
            active_flag: true,
            created_by: session?.user?.userId ?? null,
            created_at: nowTimestamp(),
            updated_by: session?.user?.userId ?? null,
            updated_at: nowTimestamp(),
          }],
        });
        savedAssetId = r.insert_party_client_asset_t.returning[0].asset_id;
        toast("Asset saved", "success");
      }

      closeAssetModal();
      await refreshCurrentPanel();
      // If triggered by sold-date blur, open receipts automatically
      const pending = pendingReceiptsAsset.current;
      pendingReceiptsAsset.current = null;
      if (pending) openSaleReceipts(pending.id, pending.name);
    } catch (e: any) {
      pendingReceiptsAsset.current = null;
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingAsset(false);
    }
  }

  function openAddAsset() {
    setAssetEditId(null); setAssetName("");
    // Auto-select first LOV type relevant to the current panel mode
    const modeTypeLabels = ASSET_TYPE_LABELS[panelMode] ?? [];
    const firstTypeId = panelMode === "OA"
      ? null  // multiple types available for Other Assets — let user choose
      : modeTypeLabels.length
        ? allLov.find(l => l.field_name === "Asset Type" && modeTypeLabels.some(tl => l.value === tl))?.lov_id ?? null
        : null;
    setAssetTypeId(firstTypeId);
    setAssetPurchaseDate(""); setAssetSoldDate("");
    setAssetPurchaseFrom(""); setAssetGstn("");
    setAssetModal(true);
  }

  function openEditAsset(row: AssetRow) {
    setAssetEditId(row.asset_id); setAssetName(row.asset_name);
    setAssetTypeId(row.asset_type_id);
    setAssetPurchaseDate(row.purchase_date?.split("T")[0] ?? "");
    setAssetSoldDate(row.sold_date?.split("T")[0] ?? "");
    setAssetPurchaseFrom(row.purchase_from ?? "");
    setAssetGstn(row.gstn ?? "");
    setAssetModal(true);
  }

  function closeAssetModal() {
    setAssetModal(false); setAssetEditId(null); setAssetName("");
    setAssetTypeId(null); setAssetPurchaseDate(""); setAssetSoldDate("");
    setAssetPurchaseFrom(""); setAssetGstn("");
  }

  // --- Save Investment ------------------------------------------------------

  async function saveInvestment() {
    if (!investTypeId || !investAmount || !investStartDate) {
      toast("Investment type, amount and start date are required", "warning");
      return;
    }
    if (!selectedClient) return;
    const isFD = getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fd") || getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fixed");
    if (isFD && (!investBankId || !investAccNo)) { toast("Bank and account number required for FD", "warning"); return; }
    if (!isFD && (!investName || !investPan)) { toast("Investment name and PAN required", "warning"); return; }
    if (!isFD && investPan.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(investPan.trim().toUpperCase())) { toast("Invalid PAN format — expected ABCDE1234F", "warning"); return; }

    setSavingInvest(true);
    try {
      // Duplicate check for FD by bank + account number
      if (!investEditId && isFD && investBankId && investAccNo.trim()) {
        const norm = normalizeStr(investAccNo).toUpperCase();
        const dup = await gql(Q_DUP_INVEST, { client_id: selectedClient, bank_name_id: investBankId, account_no: norm });
        if ((dup.party_client_investment_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate FD account: ${investAccNo}`, created_by: session?.user?.userId ?? null, approve_flag: false }] }).catch(() => null);
          toast("Warning: An FD with this account number already exists", "warning");
          setSavingInvest(false);
          return;
        }
      }
      const base = {
        investment_type_id: investTypeId,
        amount: Number(investAmount),
        start_date: investStartDate,
        end_date: investEndDate || null,
        client_id: selectedClient,
        updated_by: session?.user?.userId ?? null,
        updated_at: nowTimestamp(),
        ...(isFD ? { bank_name_id: investBankId, branch_name_id: investBranchId, account_no: normalizeStr(investAccNo).toUpperCase(), invst_name: null, invst_pan: null }
                 : { invst_name: investName.trim(), invst_pan: investPan.trim().toUpperCase(), bank_name_id: null, branch_name_id: null, account_no: null }),
      };

      if (investEditId) {
        await gql(M_UPDATE_INVEST, { investment_id: investEditId, _set: base });
        toast("Investment updated", "success");
      } else {
        await gql(M_INSERT_INVEST, { object: { ...base, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowTimestamp() } });
        toast("Investment saved", "success");
      }
      closeInvestModal();
      await refreshCurrentPanel();
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingInvest(false);
    }
  }

  function closeInvestModal() {
    setInvestModal(false); setInvestEditId(null); setInvestTypeId(null);
    setInvestName(""); setInvestPan(""); setInvestAccNo(""); setInvestAmount("");
    setInvestBankId(null); setInvestBranchId(null); setInvestStartDate(""); setInvestEndDate("");
    setInvestBranches([]);
  }

  function openEditInvest(row: InvestRow) {
    setInvestEditId(row.investment_id); setInvestTypeId(row.investment_type_id);
    setInvestName(row.invst_name ?? ""); setInvestPan(row.invst_pan ?? "");
    setInvestAccNo(row.account_no ?? ""); setInvestAmount(String(row.amount));
    setInvestBankId(row.bank_name_id); setInvestBranchId(row.branch_name_id);
    setInvestStartDate(row.start_date?.split("T")[0] ?? ""); setInvestEndDate(row.end_date?.split("T")[0] ?? "");
    if (row.bank_name_id) loadInvestBranches(row.bank_name_id);
    setInvestModal(true);
  }

  async function loadInvestBranches(insId: number) {
    try {
      const d = await gql(Q_BRANCHES, { ins_id: insId });
      setInvestBranches(d.fins_fin_ins_branch_t ?? []);
    } catch { setInvestBranches([]); }
  }

  // --- Save Stock -----------------------------------------------------------

  async function saveStock() {
    if (!stockName.trim() || !stockQty || !stockValue || !stockDate) {
      toast("All stock fields are required", "warning");
      return;
    }
    if (!selectedClient) return;
    setSavingStock(true);
    try {
      const base = {
        name: stockName.trim().replace(/\b\w/g, c => c.toUpperCase()),
        normalized_name: normalizeStr(stockName),
        quantity: Number(stockQty),
        value: Number(stockValue),
        stock_date: stockDate,
        updated_by: session?.user?.userId ?? null,
        updated_at: nowTimestamp(),
      };
      if (!stockEditId) {
        const dup = await gql(Q_DUP_STOCK, { normalized_name: base.normalized_name, client_id: selectedClient });
        if ((dup.party_stock_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate stock: ${stockName}`, created_by: session?.user?.userId ?? null, approve_flag: false }] }).catch(() => null);
          toast("Warning: A stock entry with this name already exists", "warning");
          setSavingStock(false);
          return;
        }
      }
      if (stockEditId) {
        await gql(M_UPDATE_STOCK, { stock_id: stockEditId, _set: base });
        toast("Stock updated", "success");
      } else {
        await gql(M_INSERT_STOCK, { object: { ...base, client_id: selectedClient, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowTimestamp() } });
        toast("Stock saved", "success");
      }
      closeStockModal();
      const d = await gql(Q_STOCKS, { client_id: selectedClient });
      setStocks(d.party_stock_t ?? []);
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingStock(false);
    }
  }

  function closeStockModal() {
    setStockModal(false); setStockEditId(null); setStockName("");
    setStockQty(""); setStockValue(""); setStockDate("");
  }

  function openEditStock(row: StockRow) {
    setStockEditId(row.stock_id); setStockName(row.name);
    setStockQty(String(row.quantity)); setStockValue(String(row.value));
    setStockDate(row.stock_date?.split("T")[0] ?? "");
    setStockModal(true);
  }

  // --- Save Ledger ----------------------------------------------------------

  async function saveLedger() {
    if (!ledgerPartyId && !ledgerPartyName.trim()) { toast("Party is required", "warning"); return; }
    if (!ledgerPartyId && !ledgerPartyPan.trim() && !ledgerPartyGst.trim()) { toast("PAN or GSTN is mandatory for a new party", "warning"); return; }
    const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
    const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
    if (!ledgerPartyId && ledgerPartyPan.trim() && !PAN_RE.test(ledgerPartyPan.trim().toUpperCase())) { toast("Invalid PAN format — expected ABCDE1234F", "warning"); return; }
    if (!ledgerPartyId && ledgerPartyGst.trim() && !GST_RE.test(ledgerPartyGst.trim().toUpperCase())) { toast("Invalid GSTIN format — expected 15-character GST number", "warning"); return; }
    if (!ledgerDetailId || !ledgerDate || !ledgerAmount) { toast("Type, date and amount are required", "warning"); return; }
    if (!selectedClient) return;
    setSavingLedger(true);
    try {
      let partyId = ledgerPartyId;
      if (!partyId && ledgerPartyName.trim()) {
        // Duplicate check for party client by PAN/GST
        if (ledgerPartyPan.trim() || ledgerPartyGst.trim()) {
          const dup = await gql(Q_DUP_PARTY_CLIENT, {
            client_id: selectedClient,
            pan_no: ledgerPartyPan.trim().toUpperCase() || "___NO_PAN___",
            gst_no: ledgerPartyGst.trim().toUpperCase() || "___NO_GST___",
          });
          if ((dup.party_client_party_t ?? []).length > 0) {
            await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate party: PAN ${ledgerPartyPan} GST ${ledgerPartyGst}`, created_by: session?.user?.userId ?? null, approve_flag: false }] }).catch(() => null);
            toast("Warning: A party with this PAN/GST already exists — select from 'Existing Party' instead", "warning");
            setSavingLedger(false);
            return;
          }
        }
        const res = await gql(M_INSERT_PARTY_CLIENT, {
          object: {
            client_id: selectedClient, name: ledgerPartyName.trim(),
            pan_no: ledgerPartyPan.trim().toUpperCase() || null,
            gst_no: ledgerPartyGst.trim().toUpperCase() || null,
            start_date: ledgerPartyStart || null,
            end_date: ledgerPartyEnd || null,
            active_flag: ledgerPartyActiveFlag,
            created_by: session?.user?.userId ?? null, updated_by: session?.user?.userId ?? null,
          },
        });
        partyId = res.insert_party_client_party_t_one?.party_id;
      }
      const base = {
        party_id: partyId!, detail_id: ledgerDetailId,
        balance_date: ledgerDate, amount: Number(ledgerAmount),
        client_id: selectedClient, active_flag: true, updated_by: session?.user?.userId ?? null, updated_at: nowTimestamp(),
      };
      if (ledgerEditId) {
        await gql(M_UPDATE_PARTY_LEDGER, { balance_id: ledgerEditId, _set: base });
        toast("Ledger entry updated", "success");
      } else {
        await gql(M_INSERT_PARTY_LEDGER, { object: { ...base, created_by: session?.user?.userId ?? null, created_at: nowTimestamp() } });
        toast("Ledger entry saved", "success");
      }
      closeLedgerModal();
      await refreshCurrentPanel();
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingLedger(false);
    }
  }

  function closeLedgerModal() {
    setLedgerModal(false); setLedgerEditId(null); setLedgerPartyId(null);
    setLedgerDetailId(null); setLedgerDate(""); setLedgerAmount("");
    setLedgerPartyName(""); setLedgerPartyPan(""); setLedgerPartyGst("");
    setLedgerPartyType(null); setLedgerPartyStart(""); setLedgerPartyEnd(""); setLedgerPartyActiveFlag(true);
    setLedgerPartyMatches([]);
  }

  function openEditLedger(row: LedgerRow) {
    setLedgerEditId(row.balance_id); setLedgerPartyId(row.party_id);
    setLedgerDetailId(row.detail_id); setLedgerDate(row.balance_date?.split("T")[0] ?? "");
    setLedgerAmount(String(row.amount));
    setLedgerPartyName(row.client_party_t?.name ?? "");
    setLedgerPartyPan(row.client_party_t?.pan_no ?? "");
    setLedgerPartyGst(row.client_party_t?.gst_no ?? "");
    setLedgerPartyType(null);
    setLedgerPartyStart(row.client_party_t?.start_date?.split("T")[0] ?? "");
    setLedgerPartyEnd(row.client_party_t?.end_date?.split("T")[0] ?? "");
    setLedgerModal(true);
  }

  // --- Direct upload --------------------------------------------------------

  async function saveDirectUpload() {
    if (!directFile) { toast("Select a file to upload", "warning"); return; }
    if (!selectedClient) return;
    setUploadingDirect(true);
    try {
      // Hash-based duplicate check (no ref_id yet — record created after upload)
      const dhFd = new FormData();
      dhFd.append("file", directFile);
      const dhRes = await fetch("/api/client/check-attachment-hash", { method: "POST", body: dhFd });
      const dhData = JSON.parse(await decrypt(await dhRes.text())) as HashCheckResult;
      if (dhData.status === false) {
        toast(buildDupMsg(dhData, "Duplicate — this file already exists in the system"), "warning");
        setUploadingDirect(false);
        return;
      }

      const ext = directFile.name.split(".").pop() ?? "pdf";
      const bucket = "master-docs";
      // Use the Attachment Type LOV id set by openPanel — no hardcoded string matching
      const docTypeLov = allLov.find(l => l.field_name === "Attachment Type" && l.lov_id === directDocTypeId);
      const docTypeId = directDocTypeId;
      const cleanTypeDirect = (docTypeLov?.value ?? "Other").replace(/\s+/g, '');
      const _dnow = new Date();
      const _dpad = (n: number) => String(n).padStart(2, '0');
      const _dts = `${_dnow.getFullYear()}${_dpad(_dnow.getMonth()+1)}${_dpad(_dnow.getDate())}_${_dpad(_dnow.getHours())}${_dpad(_dnow.getMinutes())}${_dpad(_dnow.getSeconds())}`;
      const filePath = `other_document_t/${selectedClient}/${cleanTypeDirect}_${_dts}.${ext}`;

      // 1. Upload file to MinIO
      const fd = new FormData();
      fd.append("file", directFile);
      fd.append("fileName", filePath);
      fd.append("bucket", bucket);
      const uploadRes = await fetch("/api/files/upload", { method: "POST", body: fd });
      const uploadJ = JSON.parse(await decrypt(await uploadRes.text()));
      if (!uploadRes.ok || !uploadJ.success) throw new Error(uploadJ.error || "File upload failed");

      // 2. Insert record into party_other_document_t
      const odRes = await gql(M_INSERT_OTHER_DOC, {
        object: {
          client_id: selectedClient,
          doc_type_id: directDocTypeId ?? docTypeId,
          doc_name: directDocName.trim() || null,
          created_by: session?.user?.userId ?? null,
        },
      });
      const odId = odRes.insert_party_other_document_t_one?.od_id ?? selectedClient;

      // 3. Insert attachment record linked to the other_document row
      await gql(M_INSERT_ATTACHMENT, {
        object: {
          attachment_type_id: docTypeId,
          attach_path: filePath,
          attach_url: uploadJ.url,
          ref_table: "other_document_t",
          ref_id: odId,
          attach_bkt: bucket,
          removed_flag: false,
          added_by: session?.user?.userId ?? null,
          ...(dhData.sha256_hash ? { doc_hash: dhData.sha256_hash } : {}),
        },
      });

      toast("Document uploaded successfully", "success");
      setDirectFile(null);
      setDirectFileCheck(null);
      setDirectFileKey(k => k + 1);
      setDirectDocName("");
      setDirectUploadModal(false);
      loadDirectDocs(directDocTypeId ?? 0);
    } catch (e: any) {
      toast(e.message || "Upload failed", "error");
    } finally {
      setUploadingDirect(false);
    }
  }

  async function loadDirectDocs(docTypeId: number) {
    if (!selectedClient) return;
    setLoadingDirectDocs(true);
    try {
      const docsRes = await gql(Q_DIRECT_DOCS_FULL, { client_id: selectedClient, doc_type_id: docTypeId });
      const docs: { od_id: number; doc_name: string | null }[] = docsRes.party_other_document_t ?? [];
      if (docs.length === 0) { setDirectDocs([]); return; }
      const odIds = docs.map(d => d.od_id);
      const attRes = await gql(Q_DIRECT_DOC_ATTACHMENTS, { ref_ids: odIds });
      const allAtts: AttachRow[] = attRes.common_attachment_t ?? [];
      setDirectDocs(docs.map(d => ({
        od_id: d.od_id,
        doc_name: d.doc_name,
        attachments: allAtts.filter(a => a.ref_id === d.od_id),
      })));
    } catch {
      /* non-blocking — list stays empty */
    } finally {
      setLoadingDirectDocs(false);
    }
  }

  // --- Refresh current panel ------------------------------------------------

  async function refreshCurrentPanel() {
    if (!selectedDocReq) return;
    const docLabel = docReqs.find(d => d.doc_id === selectedDocReq)?.lov_t.value ?? "";
    await loadPanel(docLabel);
    // Refresh tabs in case the first record was just added (new tab should appear)
    if (selectedBizIds.length && selectedClient) {
      const rows: DocReq[] = (await gql(Q_DOC_REQS, { b_lov_ids: selectedBizIds })).party_doc_business_t ?? [];
      const counts = await Promise.all(rows.map(r => getDocRecordCount(r.doc_id, r.lov_t.value)));
      // Always keep the currently active tab visible (prevents tab disappearing after saving first record)
      setDocReqs(rows.filter((r, i) => counts[i] > 0 || r.doc_id === selectedDocReq));
    }
  }

  // --- Missing doc check (on tab leave) ------------------------------------

  async function checkMissingDocs(): Promise<MissingDocItem[]> {
    if (!activePanel || !selectedClient) return [];

    let refTable = "";
    let records: { id: number; name: string; isVehicle?: boolean; ledgerMode?: string }[] = [];

    if (activePanel === "assets") {
      refTable = "client_asset_t";
      records = assets.map(a => ({
        id: a.asset_id,
        name: a.asset_name,
        isVehicle: a.lov_asset_type?.value?.toLowerCase().includes("vehicle"),
      }));
    } else if (activePanel === "investments") {
      refTable = "client_investment_t";
      records = investments.map(i => ({
        id: i.investment_id,
        name: i.invst_name ?? i.account_no ?? `Investment #${i.investment_id}`,
      }));
    } else if (activePanel === "ledger") {
      refTable = "client_party_ledger_t";
      records = ledger.map(l => ({
        id: l.balance_id,
        name: l.client_party_t?.name ?? `Entry #${l.balance_id}`,
        ledgerMode: panelMode,
      }));
    } else if (activePanel === "accounts" && panelMode === "All") {
      // Repayment Schedule mandatory for Loans/OD/CC accounts
      refTable = "account_t";
      records = accounts.map(a => ({
        id: a.account_id,
        name: `${a.fin_ins_t?.ins_name ?? "Account"} — ${a.account_number}`,
      }));
    } else if (activePanel === "direct-upload" && panelMode === "Part") {
      // Partnership Deed — only mandatory if the client is a Partnership firm
      const selectedClientRow = clients.find(c => c.client_id === selectedClient);
      const orgType = selectedClientRow?.lov_t?.value?.toLowerCase() ?? "";
      if (!orgType.includes("partner")) return []; // not a partnership firm — skip
      const partDeedLovId = allLov.find(l => l.field_name === "Attachment Type" && l.value === "Partnership Deed")?.lov_id ?? 0;
      const odRes = await gql(Q_OTHER_DOC_BY_CLIENT, { client_id: selectedClient, doc_type_id: partDeedLovId });
      const exists = (odRes.party_other_document_t ?? []).length > 0;
      return exists
        ? []
        : [{ ref_table: "other_document_t", ref_id: selectedClient, record_name: "Partnership Deed", missing_type: MANDATORY_ATTACH_TYPE.direct_part }];
    } else {
      return [];
    }

    if (!records.length) return [];

    const refIds = records.map(r => r.id);
    const attRes = await gql(Q_ATTACHMENTS_FOR_REFS, { ref_table: refTable, ref_ids: refIds });
    const attachedIds = new Set<number>((attRes.common_attachment_t ?? []).map((a: { ref_id: number }) => a.ref_id));

    const missing: MissingDocItem[] = [];
    for (const rec of records) {
      if (!attachedIds.has(rec.id)) {
        let missingType: string;
        if (activePanel === "assets") {
          missingType = rec.isVehicle ? MANDATORY_ATTACH_TYPE.assets_vehicle : MANDATORY_ATTACH_TYPE.assets_other;
        } else if (activePanel === "investments") {
          missingType = MANDATORY_ATTACH_TYPE.investments;
        } else if (activePanel === "accounts") {
          missingType = MANDATORY_ATTACH_TYPE.accounts_loan;
        } else {
          missingType = (rec.ledgerMode === "L&A") ? MANDATORY_ATTACH_TYPE.ledger_loan : MANDATORY_ATTACH_TYPE.ledger_cd;
        }
        missing.push({ ref_table: refTable, ref_id: rec.id, record_name: rec.name, missing_type: missingType });
      }
    }
    return missing;
  }

  async function handleTabClick(docId: number, docLabel: string) {
    if (docId === selectedDocReq) return;
    // Check for missing mandatory attachments before leaving relevant panels
    const needsMissingCheck =
      activePanel === "assets" ||
      activePanel === "investments" ||
      activePanel === "ledger" ||
      (activePanel === "accounts" && panelMode === "All") ||
      (activePanel === "direct-upload" && panelMode === "Part");
    if (needsMissingCheck) {
      try {
        setCheckingMissingDocs(true);
        const missing = await checkMissingDocs();
        if (missing.length > 0) {
          // Filter out records that already have an active unresolved missing-attach record
          const refTable = missing[0].ref_table;
          const refIds = missing.map(m => m.ref_id);
          let alreadyWarned = new Set<number>();
          try {
            const warnRes = await gql(Q_EXISTING_WARNINGS, { client_id: selectedClient, ref_table: refTable, ref_ids: refIds });
            alreadyWarned = new Set<number>((warnRes.common_missing_attachment_t ?? []).map((w: { ref_id: number }) => w.ref_id));
          } catch { /* ignore */ }
          const newMissing = missing.filter(m => !alreadyWarned.has(m.ref_id));
          if (newMissing.length > 0) {
            setCheckingMissingDocs(false);
            setMissingDocItems(newMissing);
            setMissingDocReasonId(null);
            setMissingDocPendingDocId(docId);
            setMissingDocPendingLabel(docLabel);
            setMissingDocModal(true);
            return; // hold tab switch until user responds
          }
        }
      } catch { /* ignore check errors — don't block navigation */ }
      finally { setCheckingMissingDocs(false); }
    }
    setSelectedDocReq(docId);
    loadPanel(docLabel);
  }

  function proceedTabSwitch() {
    const pendingId = missingDocPendingDocId;
    const pendingLabel = missingDocPendingLabel;
    setMissingDocModal(false);
    setMissingDocItems([]);
    setMissingDocReasonId(null);
    setMissingDocPendingDocId(null);
    setMissingDocPendingLabel("");
    setSavingMissingWarning(false);
    if (pendingId !== null) { setSelectedDocReq(pendingId); loadPanel(pendingLabel); }
  }

  async function saveMissingDocWarnings() {
    if (!missingDocReasonId) { toast("Please select a reason", "warning"); return; }
    setSavingMissingWarning(true);
    try {
      const userId = session?.user?.userId ?? -1;
      // Re-check which items already have an active record to avoid duplicates
      const refTable = missingDocItems[0]?.ref_table ?? "";
      const refIds = missingDocItems.map(m => m.ref_id);
      let alreadyWarned = new Set<number>();
      if (refTable && refIds.length) {
        try {
          const warnRes = await gql(Q_EXISTING_WARNINGS, { client_id: selectedClient, ref_table: refTable, ref_ids: refIds });
          alreadyWarned = new Set<number>((warnRes.common_missing_attachment_t ?? []).map((w: { ref_id: number }) => w.ref_id));
        } catch { /* ignore */ }
      }
      const objects = missingDocItems
        .filter(item => !alreadyWarned.has(item.ref_id))
        .map(item => ({
          client_id: selectedClient,
          ref_table: item.ref_table,
          ref_id: item.ref_id,
          doc_typ_id: allLov.find(l => l.field_name === "Attachment Type" && l.value === item.missing_type)?.lov_id ?? null,
          reason_id: missingDocReasonId,
          active_flag: true,
          created_by: userId,
        }));
      if (objects.length) {
        await gql(M_INSERT_MISSING_ATTACH, { objects });
        toast(`Logged ${objects.length} missing-document record${objects.length > 1 ? "s" : ""}`, "info");
      }
    } catch { /* non-blocking */ }
    proceedTabSwitch();
  }

  // --- PDF Viewer -----------------------------------------------------------

  function viewAttachment(att: AttachRow) {
    setPdfViewerKey(att.attach_path);
    setPdfViewerBucket(att.attach_bkt);
    setPdfViewerTitle(getLovLabel("Attachment Type", att.attachment_type_id));
    setPdfViewerModal(true);
  }

  // --- Bank Account helpers -------------------------------------------------

  function getBankAccTypeLabel(typeId: number | null) {
    if (!typeId) return "";
    return allLov.find(l => l.field_name === "Account Type" && l.lov_id === typeId)?.value ?? "";
  }

  async function loadBankAccBranches(insId: number) {
    try {
      const d = await gql(Q_BRANCHES, { ins_id: insId });
      setBankAccBranches(d.fins_fin_ins_branch_t ?? []);
    } catch { setBankAccBranches([]); }
  }

  function openAddBankAcc() {
    setBankAccEditId(null); setBankAccInsId(null); setBankAccBranchId(null);
    setBankAccNum(""); setBankAccEmail(""); setBankAccPwd("");
    setBankAccOdLimit(""); setBankAccStmtSub(""); setBankAccVehicleNo(""); setBankAccCvLoan(null);
    setBankAccBranches([]); setBankAccRepayFile(null); setBankAccExistingRepayFile(null); setBankAccRepayCheck(null);
    // Auto-select the single account type for Fastag / Fuel / Credit Card panels
    const addl1 = ACCOUNT_TYPE_ADDL1_MAP[panelMode];
    const typeLabels = panelMode === "CC" ? ACCOUNT_TYPE_LABELS["CC"] : null;
    const singleTypes = addl1
      ? allLov.filter(l => l.field_name === "Account Type" && l.addl_value1 === addl1)
      : typeLabels
        ? allLov.filter(l => l.field_name === "Account Type" && typeLabels.includes(l.value))
        : [];
    setBankAccTypeId(singleTypes.length === 1 ? singleTypes[0].lov_id : null);
    setBankAccModal(true);
  }

  function openEditBankAcc(row: AccountRow) {
    setBankAccEditId(row.account_id); setBankAccInsId(row.ins_id);
    setBankAccBranchId(row.ins_branch_id); setBankAccTypeId(row.account_type_id);
    setBankAccNum(row.account_number); setBankAccEmail(row.acct_email ?? "");
    setBankAccPwd(row.stmt_pwd ?? ""); setBankAccOdLimit(row.od_cc_limit ?? "");
    setBankAccStmtSub(row.stmt_mail_sub ?? ""); setBankAccVehicleNo(row.vehicle_id ?? "");
    setBankAccCvLoan(row.cv_loan_typ ?? null); setBankAccRepayFile(null); setBankAccExistingRepayFile(null); setBankAccRepayCheck(null);
    if (row.ins_id) loadBankAccBranches(row.ins_id);
    loadBankAccExistingRepay(row.account_id);
    setBankAccModal(true);
  }

  function closeBankAccModal() {
    setBankAccModal(false); setBankAccEditId(null); setBankAccInsId(null);
    setBankAccBranchId(null); setBankAccTypeId(null); setBankAccNum("");
    setBankAccEmail(""); setBankAccPwd(""); setBankAccOdLimit("");
    setBankAccStmtSub(""); setBankAccVehicleNo(""); setBankAccCvLoan(null);
    setBankAccBranches([]); setBankAccRepayFile(null); setBankAccExistingRepayFile(null); setBankAccRepayCheck(null);
  }

  async function saveBankAccount() {
    if (!selectedClient) return;
    if (!bankAccInsId || !bankAccNum.trim() || !bankAccTypeId) {
      toast("Institution, account number and account type are required", "warning"); return;
    }
    const normalizedAccNum = bankAccNum.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (!normalizedAccNum) { toast("Invalid account number", "warning"); return; }
    if (!bankAccBranchId) { toast("Branch is required for bank accounts", "warning"); return; }
    const typeLabel = getBankAccTypeLabel(bankAccTypeId);
    const showCvLoan = typeLabel === "CV Loan";
    const showOdCc = ["OD", "CC"].some(t => typeLabel.includes(t));
    if (showCvLoan && !bankAccCvLoan) { toast("CV Loan Type is required", "warning"); return; }
    if (showOdCc && !bankAccOdLimit) { toast("OD / CC Limit is required", "warning"); return; }
    if (bankAccEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bankAccEmail.trim())) {
      toast("Statement Email is not a valid email address", "warning"); return;
    }

    setSavingBankAcc(true);
    try {
      const dupRes = await gql(Q_DUP_ACCOUNT, {
        normalized: normalizedAccNum, account_id: bankAccEditId ?? 0,
      });
      if ((dupRes.fins_account_t ?? []).length > 0) {
        const dupAcc = dupRes.fins_account_t[0];
        await gql(M_WARNING_LOG, {
          objects: [{ client_id: selectedClient, message: `Duplicate account: ${bankAccNum} in ${dupAcc.fin_ins_t?.ins_name}`, created_by: session?.user?.userId ?? null, approve_flag: false }],
        }).catch(() => null);
        toast(`Warning: Account ${bankAccNum} already exists in ${dupAcc.fin_ins_t?.ins_name ?? "the system"}`, "warning");
        setSavingBankAcc(false);
        return;
      }
      const base = {
        ins_id: bankAccInsId, ins_branch_id: bankAccBranchId,
        account_type_id: bankAccTypeId,
        account_number: bankAccNum.trim(), normalized_account_number: normalizedAccNum,
        acct_email: bankAccEmail.trim() || null, stmt_pwd: bankAccPwd || null,
        od_cc_limit: bankAccOdLimit || null, stmt_mail_sub: bankAccStmtSub || null,
        vehicle_id: bankAccVehicleNo || null, cv_loan_typ: bankAccCvLoan,
        last_updated_by: session?.user?.userId ?? null, last_updated_date: nowTimestamp(),
      };
      let savedAccountId: number;
      if (bankAccEditId) {
        await gql(M_UPDATE_ACCOUNT, { account_id: bankAccEditId, _set: base });
        savedAccountId = bankAccEditId;
        toast("Account updated", "success");
      } else {
        const insRes = await gql(M_INSERT_ACCOUNT, {
          objects: [{ ...base, client_id: selectedClient, active_flag: true, start_date: todayStr(), created_by: session?.user?.userId ?? null, creation_date: nowTimestamp() }],
        });
        savedAccountId = insRes.insert_fins_account_t.returning[0].account_id;
        toast("Account saved", "success");
      }
      const isLoanAccType = allLov.find(l => l.lov_id === bankAccTypeId)?.addl_value1 === "Loan";
      if (bankAccRepayFile && isLoanAccType) {
        // Belt-and-suspenders: block if dup detected (button is already disabled, but guard the save too)
        if (bankAccRepayCheck !== null && bankAccRepayCheck !== 'checking' && !bankAccRepayCheck.ok) {
          toast("Resolve the duplicate file warning before saving", "warning");
          setSavingBankAcc(false);
          return;
        }
        try {
          const fd = new FormData();
          fd.append("file", bankAccRepayFile);
          fd.append("ref_id", String(savedAccountId));
          fd.append("ref_table", "account_t");
          fd.append("attachment_type", "Repayment Schedule");
          fd.append("bucket", "master-docs");
          if (typeof bankAccRepayCheck === 'object' && bankAccRepayCheck?.hash) fd.append("doc_hash", bankAccRepayCheck.hash);
          const upRes = await attachPost(fd);
          if (!upRes.ok) { toast(upRes.error || "Repayment schedule upload failed", "warning"); return; }
        } catch (e: any) { toast(e.message || "Repayment schedule upload failed", "warning"); return; }
      }
      closeBankAccModal();
      await refreshCurrentPanel();
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingBankAcc(false);
    }
  }

  // --- Branch add (IFSC lookup) ---------------------------------------------

  function closeBranchModal() {
    setShowBranchModal(false); setBranchIfsc(""); setBranchNameInput(""); setBranchAddrInput(""); setBranchIfscResult(null);
  }

  async function checkBranchIfsc() {
    const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
    if (!branchIfsc || !IFSC_RE.test(branchIfsc.trim().toUpperCase())) { toast("IFSC code must be 11 characters: 4 letters, 0, 6 alphanumeric (e.g. SBIN0001234)", "warning"); return; }
    try {
      const res = await fetch(`/api/ifsc/${branchIfsc.trim().toUpperCase()}`);
      const result = await res.json();
      if (result?.IFSC === branchIfsc.trim().toUpperCase()) {
        setBranchIfscResult(result); setBranchNameInput(result.BRANCH); setBranchAddrInput(result.ADDRESS);
      } else {
        toast("IFSC not found, please check", "warning");
        setBranchIfscResult(null); setBranchNameInput(""); setBranchAddrInput("");
      }
    } catch { toast("Error checking IFSC", "error"); setBranchIfscResult(null); }
  }

  async function addBankBranch() {
    if (!bankAccInsId || !branchIfsc || !branchNameInput) { toast("IFSC code and branch name are required", "warning"); return; }
    setAddingBranch(true);
    try {
      const data = await gql(
        `mutation AddBranch($objects: [fins_fin_ins_branch_t_insert_input!] = {}) {
          insert_fins_fin_ins_branch_t(objects: $objects, on_conflict: {
            constraint: ifsc_code_uq,
            update_columns: [branch_name, address, last_updated_by, last_updated_date]
          }) { returning { ins_branch_id branch_name } }
        }`,
        { objects: [{ ins_id: bankAccInsId, ifsc_code: branchIfsc.trim().toUpperCase(), branch_name: branchNameInput, address: branchAddrInput, created_by: session?.user?.userId ?? null, last_updated_by: session?.user?.userId ?? null }] },
      );
      if (data.insert_fins_fin_ins_branch_t?.returning?.[0]) {
        toast("Branch added", "success");
        const newBranchId = data.insert_fins_fin_ins_branch_t.returning[0].ins_branch_id;
        await loadBankAccBranches(bankAccInsId);
        setBankAccBranchId(newBranchId);
        closeBranchModal();
      }
    } catch (e: any) {
      toast(e.message || "Failed to add branch", "error");
    } finally { setAddingBranch(false); }
  }

  // --- Derived filtered attachment type options for modal -------------------

  function filteredAttachTypes() {
    const allowedLabels = ATTACH_TYPE_FILTER[attachModal.attachMode] ?? [];
    if (!allowedLabels.length) return attachTypeOptions;
    const filtered = attachTypeOptions.filter(o => allowedLabels.some(al => o.label.toLowerCase().includes(al.toLowerCase())));
    return filtered.length ? filtered : attachTypeOptions;
  }

  // -------------------------------------------------------------------------
  // RENDER
  // -------------------------------------------------------------------------

  const bizLovOptions = getLov("Business Type");

  if (status === "loading" || (!lovLoaded && !lovError)) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100 flex items-center justify-center">
        <div className="text-gray-500 text-sm animate-pulse">Loading...</div>
      </div>
    );
  }

  if (lovError) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100 flex items-center justify-center">
        <div className="text-center max-w-sm">
          <p className="text-red-600 font-semibold text-sm mb-2">Failed to load page data</p>
          <p className="text-gray-400 text-xs mb-1">Check your connection and try again.</p>
          <p className="text-red-400 text-[10px] font-mono bg-red-50 border border-red-100 rounded px-3 py-1.5 mb-4 break-all">{lovError}</p>
          <button
            onClick={() => setLovRetry(r => r + 1)}
            className="bg-indigo-600 text-white text-xs font-semibold px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
      {/* -- Sticky Header -- */}
      <div className="sticky top-0 z-20">
        <PageHeader category="Client" title="Document Requirements" sticky>
          {!filterEditMode && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                {groupOptions.find(g => Number(g.value) === selectedGroup)?.label}
              </span>
              <span className="text-slate-300">—</span>
              <span className="text-xs font-semibold text-slate-700">
                {clients.find(c => c.client_id === selectedClient)?.legal_name}
              </span>
              <button
                onClick={() => setFilterEditMode(true)}
                className="text-[10px] font-semibold text-slate-500 hover:text-indigo-600 border border-slate-200 hover:border-indigo-300 px-2 py-0.5 rounded-lg transition-colors"
              >
                Edit
              </button>
              {!bizEditMode && selectedBizIds.length > 0 && (
                <>
                  <span className="text-slate-200 font-light">|</span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Business:</span>
                  {bizLovOptions
                    .filter(o => selectedBizIds.includes(Number(o.value)))
                    .map(opt => (
                      <span key={opt.value} className="text-[10px] font-semibold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-200">
                        {opt.label}
                      </span>
                    ))}
                  <button
                    onClick={() => setBizEditMode(true)}
                    className="text-[10px] font-semibold text-slate-500 hover:text-indigo-600 border border-slate-200 hover:border-indigo-300 px-2 py-0.5 rounded-lg transition-colors"
                  >
                    Edit
                  </button>
                </>
              )}
            </div>
          )}
        </PageHeader>

        {/* Row 2: filter dropdowns (only while selecting) */}
        {filterEditMode && (
          <div className="border-b border-slate-100 px-6 py-3">
            <div className="w-full flex items-end gap-3">
              <div className="w-44">
                <FSelect label="Group" value={selectedGroup} options={groupOptions}
                  onChange={v => setSelectedGroup(v as number | null)}
                  placeholder="Select Group" />
              </div>
              <div className="w-64">
                <FSelect
                  label="Client" value={selectedClient}
                  options={clients.map(c => ({ label: c.legal_name, value: c.client_id }))}
                  onChange={v => { setSelectedClient(v as number | null); if (v) setFilterEditMode(false); }}
                  placeholder={loadingClients ? "Loading..." : "Select Client"}
                  disabled={!selectedGroup || loadingClients}
                />
              </div>
            </div>
          </div>
        )}

        {/* Row 3: document requirement tabs (after biz saved) */}
        {!filterEditMode && !bizEditMode && selectedBizIds.length > 0 && (
          <div className="border-b border-slate-100">
            <div className="w-full px-6 flex items-center justify-between">
              {docReqs.length === 0 ? (
                <p className="text-xs text-amber-600 py-2.5">No requirements yet — use &ldquo;+ Add&rdquo; to configure one.</p>
              ) : (
                <div className="flex items-end gap-0 overflow-x-auto flex-1">
                  {docReqs.map(d => {
                    const isActive = selectedDocReq === d.doc_id;
                    const label = d.lov_t.addl_value1 || d.lov_t.value;
                    return (
                      <div key={d.doc_id} className={`group relative shrink-0 flex items-center border-b-2 transition-colors
                        ${isActive ? "border-indigo-600 bg-indigo-50/60" : "border-transparent hover:border-indigo-300"}`}>
                        <button
                          onClick={() => handleTabClick(d.doc_id, d.lov_t.value)}
                          disabled={loadingPanel || checkingMissingDocs}
                          className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap
                            ${isActive ? "text-indigo-700" : "text-slate-500 hover:text-indigo-600"}`}
                        >
                          {checkingMissingDocs
                            ? <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-amber-400 border-t-transparent animate-spin inline-block" />{label}</span>
                            : isActive && loadingPanel
                            ? <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin inline-block" />{label}</span>
                            : label
                          }
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); removeDocReq(d.id, d.doc_id, d.lov_t.value); }}
                          className="hidden group-hover:flex items-center justify-center w-4 h-4 rounded-full bg-slate-200 hover:bg-red-100 text-slate-400 hover:text-red-500 mr-1.5 transition-colors text-[10px] leading-none"
                          title="Remove"
                        >&times;</button>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                onClick={() => {
                  setAddReqBizId(null);
                  setAddReqDocId(null);
                  setShowAddReqModal(true);
                }}
                className="shrink-0 text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 border border-indigo-200 hover:border-indigo-400 px-3 py-1 rounded-lg transition-colors ml-4 my-2"
              >
                + Add
              </button>
            </div>
          </div>
        )}

      </div>

      <div className="w-full px-6 py-6 space-y-6">

        {selectedClient && (
          <>
            {/* -- Business Types Card -- */}
            {bizEditMode && <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-semibold text-sm text-slate-800">Business Types</h2>
                  <p className="text-slate-400 text-xs mt-0.5">Select all applicable types then click Save</p>
                </div>
                <button
                  onClick={saveBizTypes}
                  disabled={savingBiz}
                  className="bg-indigo-600 text-white text-xs font-semibold px-4 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60"
                >
                  {savingBiz ? "Saving..." : "Save"}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {bizLovOptions.map(opt => {
                  const checked = selectedBizIds.includes(Number(opt.value));
                  return (
                    <label key={opt.value} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors border ${checked ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-400 hover:text-indigo-700"}`}>
                      <input
                        type="checkbox" checked={checked}
                        onChange={e => setSelectedBizIds(prev => e.target.checked ? [...prev, Number(opt.value)] : prev.filter(id => id !== Number(opt.value)))}
                        className="rounded"
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </div>}

            {/* -- Assets Panel -- */}
            {activePanel === "assets" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Assets</h2>
                  <button onClick={openAddAsset} className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors">
                    + Add Asset
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Asset Name", "Type", "Purchase Date", "Sold Date", "Status", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {assets.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400 text-sm">No assets found</td></tr>
                      ) : assets.map(row => (
                        <tr key={row.asset_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.asset_name}</td>
                          <td className="px-4 py-3 text-gray-600">{row.lov_asset_type?.value ?? getLovLabel("Asset Type", row.asset_type_id)}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.purchase_date)}</td>
                          <td className="px-4 py-3 text-gray-600">{row.sold_date ? fmtDate(row.sold_date) : <span className="text-gray-300">—</span>}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${row.active_flag ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                              {row.active_flag ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditAsset(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              <button onClick={() => openPayments(row.asset_id, row.asset_name)} className="text-xs text-emerald-600 hover:text-emerald-800 font-medium">Payments</button>
                              {row.sold_date && (
                                <button onClick={() => openSaleReceipts(row.asset_id, row.asset_name)} className="text-xs text-amber-600 hover:text-amber-800 font-medium">Sale Receipt</button>
                              )}
                              <button onClick={() => openAttachments("client_asset_t", row.asset_id, "A")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Accounts Panel -- */}
            {activePanel === "accounts" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Accounts</h2>
                  <button onClick={openAddBankAcc} className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors">
                    + Add {ACCOUNT_PANEL_NAMES[panelMode] ?? "Account"}
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Account Number", "Type", "Institution", "Branch", "Email", "Status", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {accounts.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No accounts found</td></tr>
                      ) : accounts.map(row => (
                        <tr key={row.account_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800 font-mono text-xs">{row.account_number}</td>
                          <td className="px-4 py-3 text-gray-600">{row.lov_t?.value ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.fin_ins_t?.ins_name ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.fin_ins_branch_t?.branch_name ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs">{row.acct_email ?? "—"}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${row.active_flag ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                              {row.active_flag ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditBankAcc(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              {panelMode === "All" && (
                                <button onClick={() => openAttachments("account_t", row.account_id, "RL", "Repayment Schedule")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Ledger Panel -- */}
            {activePanel === "ledger" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Party Ledger</h2>
                  <button
                    onClick={() => { closeLedgerModal(); setLedgerModal(true); }}
                    className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    + Add Entry
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Party Name", "PAN", "GST", "Type", "Balance Date", "Amount", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {ledger.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No ledger entries found</td></tr>
                      ) : ledger.map(row => (
                        <tr key={row.balance_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.client_party_t?.name ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs font-mono">{row.client_party_t?.pan_no ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs font-mono">{row.client_party_t?.gst_no ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.lov_t?.value ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.balance_date)}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtAmt(row.amount)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditLedger(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              <button onClick={() => openAttachments("client_party_ledger_t", row.balance_id, "L")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Investments Panel -- */}
            {activePanel === "investments" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Investments</h2>
                  <button
                    onClick={() => {
                      closeInvestModal();
                      // Auto-select first mode-relevant investment type
                      const modeLabels = INVEST_TYPE_LABELS[panelMode] ?? [];
                      const firstTypeId = modeLabels.length
                        ? allLov.find(l => l.field_name === "Investment Type" && modeLabels.some(tl => l.value === tl))?.lov_id ?? null
                        : null;
                      setInvestTypeId(firstTypeId);
                      setInvestModal(true);
                    }}
                    className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    + Add Investment
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Type", "Name / Account", "PAN", "Bank", "Amount", "Start Date", "End Date", "Status", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {investments.length === 0 ? (
                        <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">No investments found</td></tr>
                      ) : investments.map(row => (
                        <tr key={row.investment_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 text-gray-600">{row.lov_t?.value ?? "—"}</td>
                          <td className="px-4 py-3 font-medium text-gray-800">{row.invst_name || row.account_no || "—"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs font-mono">{row.invst_pan ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.fin_ins_t?.ins_name ?? "—"}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtAmt(row.amount)}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.start_date)}</td>
                          <td className="px-4 py-3 text-gray-600">{row.end_date ? fmtDate(row.end_date) : <span className="text-gray-300">—</span>}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${row.active_flag ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                              {row.active_flag ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditInvest(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              <button onClick={() => openAttachments("client_investment_t", row.investment_id, "I")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Stocks Panel -- */}
            {activePanel === "stocks" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Closing Stock</h2>
                  <button
                    onClick={() => { closeStockModal(); setStockModal(true); }}
                    className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    + Add Stock
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Stock Name", "Quantity", "Value (?)", "Stock Date", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {stocks.length === 0 ? (
                        <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">No stock entries found</td></tr>
                      ) : stocks.map(row => (
                        <tr key={row.stock_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.name}</td>
                          <td className="px-4 py-3 text-gray-600">{row.quantity}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtAmt(row.value)}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.stock_date)}</td>
                          <td className="px-4 py-3">
                            <button onClick={() => openEditStock(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Direct Upload Panel -- */}
            {activePanel === "direct-upload" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
                <h2 className="font-bold text-gray-800 text-sm">{directDocType} — Upload Document</h2>

                {/* Upload form */}
                <div className="flex items-end gap-4">
                  <div className="flex-1">
                    <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide block mb-1">File</label>
                    <input
                      key={directFileKey}
                      type="file" accept=".pdf"
                      onChange={e => { const f = e.target.files?.[0] ?? null; setDirectFile(f); if (!f) { setDirectFileCheck(null); return; } setDirectFileCheck('checking'); checkDupHashReq(f, true).then(r => setDirectFileCheck(r)); }}
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-full text-gray-700 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                    />
                    {typeof directFileCheck === 'object' && directFileCheck !== null && !directFileCheck.ok && (
                      <p className="text-xs text-red-600 mt-1">{directFileCheck.err}</p>
                    )}
                  </div>
                  <button
                    onClick={() => setDirectUploadModal(true)}
                    disabled={!directFile || directFileCheck === 'checking' || (typeof directFileCheck === 'object' && directFileCheck !== null && !directFileCheck.ok)}
                    className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                  >
                    {directFileCheck === 'checking' ? 'Checking…' : 'Upload'}
                  </button>
                </div>

                {/* Uploaded documents list */}
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Uploaded Documents</p>
                  {loadingDirectDocs ? (
                    <p className="text-sm text-gray-400 animate-pulse py-2">Loading...</p>
                  ) : directDocs.length === 0 ? (
                    <p className="text-sm text-gray-400 py-2">No documents uploaded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {directDocs.map(doc => {
                        const att = doc.attachments[0] ?? null;
                        const fileName = att?.attach_path?.split("/").pop() ?? "—";
                        return (
                          <div key={doc.od_id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
                            <div className="flex items-center gap-3">
                              <span className="text-xl">📄</span>
                              <div>
                                <p className="text-sm font-medium text-gray-700">{doc.doc_name || fileName}</p>
                                {doc.doc_name && <p className="text-xs text-gray-400 truncate max-w-xs">{fileName}</p>}
                              </div>
                            </div>
                            {att && (
                              <button
                                onClick={() => viewAttachment(att)}
                                className="text-xs text-indigo-600 hover:underline font-medium"
                              >
                                View
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ----------------------------------------------------------------------
          MODALS
      ---------------------------------------------------------------------- */}

      {/* -- Attachment Modal -- */}
      <Modal open={attachModal.open} onClose={() => { setAttachModal(p => ({ ...p, open: false })); setReplacingAttachId(null); setReplaceFile(null); setReplaceFileCheck(null); }} title="Attachments" size="lg">
        {loadingAttach ? (
          <div className="text-center py-8 text-gray-400 animate-pulse">Loading...</div>
        ) : (
          <div className="space-y-5">
            {/* Existing attachments */}
            {attachments.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Uploaded Files</p>
                {attachments.map(att => (
                  <div key={att.attachment_id} className="space-y-2">
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">📄</span>
                        <div>
                          <p className="text-sm font-medium text-gray-700">{getLovLabel("Attachment Type", att.attachment_type_id)}</p>
                          <p className="text-xs text-gray-400 truncate max-w-xs">{att.attach_path}</p>
                          {att.added_at && <p className="text-xs text-gray-400">Added: {fmtDate(att.added_at)}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => viewAttachment(att)} className="text-xs text-indigo-600 hover:underline">View</button>
                        <button
                          onClick={() => { setReplacingAttachId(att.attachment_id === replacingAttachId ? null : att.attachment_id); setReplaceFile(null); setReplaceFileCheck(null); }}
                          className="text-xs text-amber-600 hover:underline"
                        >
                          {replacingAttachId === att.attachment_id ? "Cancel" : "Replace"}
                        </button>
                      </div>
                    </div>
                    {replacingAttachId === att.attachment_id && (
                      <div className="pl-3 space-y-2 pb-2 border-l-2 border-amber-300">
                        <p className="text-xs text-amber-700 font-medium">Select replacement file — the old file will be marked removed.</p>
                        <input
                          key={`replace-${att.attachment_id}-${attachFileKey}`}
                          type="file"
                          accept=".pdf"
                          onChange={e => { const f = e.target.files?.[0] ?? null; setReplaceFile(f); if (!f) { setReplaceFileCheck(null); return; } setReplaceFileCheck('checking'); checkDupHashReq(f, false, attachModal.refTable).then(r => setReplaceFileCheck(r)); }}
                          className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-full text-gray-900"
                        />
                        {typeof replaceFileCheck === 'object' && replaceFileCheck !== null && !replaceFileCheck.ok && (
                          <p className="text-xs text-red-600">{replaceFileCheck.err}</p>
                        )}
                        <button
                          onClick={async () => {
                            if (!replaceFile) { toast("Select a file", "warning"); return; }
                            setUploadingAttach(true);
                            try {
                              // Hash-based duplicate check before replace
                              const hashFd = new FormData();
                              hashFd.append("file", replaceFile);
                              hashFd.append("ref_table", attachModal.refTable);
                              const hashRes = await fetch("/api/client/check-attachment-hash-with-ref", { method: "POST", body: hashFd });
                              const hashData = JSON.parse(await decrypt(await hashRes.text())) as HashCheckResult;
                              if (hashData.status === false) {
                                toast(buildDupMsg(hashData, "Duplicate file — already uploaded for this record"), "warning");
                                setUploadingAttach(false);
                                return;
                              }

                              const ext = replaceFile.name.split(".").pop() ?? "pdf";
                              const bucket = "master-docs";
                              const _dnow = new Date();
                              const _dpad = (n: number) => String(n).padStart(2, "0");
                              const _dts = `${_dnow.getFullYear()}${_dpad(_dnow.getMonth()+1)}${_dpad(_dnow.getDate())}_${_dpad(_dnow.getHours())}${_dpad(_dnow.getMinutes())}${_dpad(_dnow.getSeconds())}`;
                              const filePath = `${attachModal.refTable}/${attachModal.refId}/replaced_${_dts}.${ext}`;
                              const fd = new FormData();
                              fd.append("file", replaceFile);
                              fd.append("fileName", filePath);
                              fd.append("bucket", bucket);
                              const uploadRes = await fetch("/api/files/upload", { method: "POST", body: fd });
                              const uploadJ = JSON.parse(await decrypt(await uploadRes.text()));
                              if (!uploadRes.ok || !uploadJ.success) throw new Error(uploadJ.error || "Upload failed");
                              await gql(M_INSERT_ATTACHMENT, {
                                object: {
                                  attachment_type_id: att.attachment_type_id,
                                  attach_path: filePath,
                                  attach_url: uploadJ.url,
                                  ref_table: attachModal.refTable,
                                  ref_id: attachModal.refId,
                                  attach_bkt: bucket,
                                  removed_flag: false,
                                  added_by: session?.user?.userId ?? null,
                                  ...(hashData.sha256_hash ? { doc_hash: hashData.sha256_hash } : {}),
                                },
                              });
                              await gql(M_REMOVE_ATTACHMENT, { attachment_id: att.attachment_id });
                              const refreshed = await gql(Q_ATTACHMENTS, { ref_table: attachModal.refTable, ref_id: attachModal.refId });
                              setAttachments(refreshed.common_attachment_t ?? []);
                              setReplacingAttachId(null);
                              setAttachFile(null);
                              setAttachFileCheck(null);
                              setReplaceFile(null);
                              setReplaceFileCheck(null);
                              setAttachFileKey(k => k + 1);
                              toast("Attachment replaced", "success");
                            } catch (e) {
                              toast((e as any).message || "Replace failed", "error");
                            } finally {
                              setUploadingAttach(false);
                            }
                          }}
                          disabled={uploadingAttach || !replaceFile || replaceFileCheck === 'checking' || replaceFileCheck === null || (typeof replaceFileCheck === 'object' && !replaceFileCheck.ok)}
                          className="w-full py-1.5 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 disabled:opacity-50"
                        >
                          {uploadingAttach ? "Replacing..." : replaceFileCheck === 'checking' ? "Checking…" : "Confirm Replace"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 text-center py-4">No attachments uploaded yet</p>
            )}

            {/* Upload new */}
            <div className="border-t border-gray-100 pt-4 space-y-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Add New Attachment</p>
              <FSelect label="Attachment Type" value={attachTypeId}
                options={filteredAttachTypes()}
                onChange={v => setAttachTypeId(v as number | null)}
              />
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide block mb-1">File</label>
                <input key={attachFileKey} type="file" accept=".pdf" onChange={e => { const f = e.target.files?.[0] ?? null; setAttachFile(f); if (!f) { setAttachFileCheck(null); return; } setAttachFileCheck('checking'); checkDupHashReq(f, false, attachModal.refTable).then(r => setAttachFileCheck(r)); }} className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-full text-gray-900" />
                {typeof attachFileCheck === 'object' && attachFileCheck !== null && !attachFileCheck.ok && (
                  <p className="text-xs text-red-600">{attachFileCheck.err}</p>
                )}
              </div>
              <button
                onClick={uploadAttachment}
                disabled={uploadingAttach || !attachFile || !attachTypeId || attachFileCheck === 'checking' || (typeof attachFileCheck === 'object' && attachFileCheck !== null && !attachFileCheck.ok)}
                className="w-full py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
              >
                {uploadingAttach ? "Uploading..." : attachFileCheck === 'checking' ? "Checking…" : "Upload Attachment"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* -- Asset Modal -- */}
      <Modal open={assetModal} onClose={closeAssetModal} title={assetEditId ? "Edit Asset" : "Add Asset"} size="md">
        {(() => {
          const isCV = panelMode === "C";
          const isVehicle = isCV || getLovLabel("Asset Type", assetTypeId).toLowerCase().includes("vehicle");
          const assetNameLabel = isVehicle ? "Vehicle Reg No" : "Asset Name";
          const assetNamePlaceholder = isVehicle ? "e.g. MH12AB1234" : "Enter asset name";
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FInput label="Purchase Date" value={assetPurchaseDate} onChange={setAssetPurchaseDate} type="date" required />
                {isCV ? (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Asset Type</p>
                    <p className="text-sm font-medium text-gray-700 py-2 px-3 bg-gray-50 rounded-lg border border-gray-200">Commercial Vehicle</p>
                  </div>
                ) : (() => {
                  const modeLabels = ASSET_TYPE_LABELS[panelMode] ?? [];
                  const filteredOpts = panelMode === "OA"
                    ? assetTypeOptions.filter(o => !ASSET_TYPE_LABELS["C"].some(tl => o.label === tl))
                    : modeLabels.length
                      ? assetTypeOptions.filter(o => modeLabels.some(tl => o.label === tl))
                      : assetTypeOptions;
                  return (
                    <FSelect label="Asset Type" value={assetTypeId} options={filteredOpts.length ? filteredOpts : assetTypeOptions} onChange={v => setAssetTypeId(v as number | null)} required />
                  );
                })()}
              </div>
              <FInput label={assetNameLabel} value={assetName} onChange={setAssetName} placeholder={assetNamePlaceholder} required />
              <div className="grid grid-cols-2 gap-3">
                <FInput label="Purchase From Party" value={assetPurchaseFrom} onChange={setAssetPurchaseFrom} placeholder="Seller / dealer name" />
                <div>
                  <FInput label="Seller GSTN" value={assetGstn} onChange={v => setAssetGstn(v.toUpperCase())} placeholder="e.g. 27AAAAA0000A1Z5" />
                  {(() => { const v = assetGstn.trim(); const invalid = v !== "" && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 15-char GSTIN (e.g. 27AAAAA0000A1Z5)" : "✓ Valid GSTIN format"}</p>); })()}
                </div>
              </div>
              <FInput
                label="Sold Date (if sold)" value={assetSoldDate} onChange={setAssetSoldDate} type="date"
                onBlur={() => {
                  if (!assetSoldDate || !/^\d{4}-\d{2}-\d{2}$/.test(assetSoldDate)) return;
                  if (!assetEditId) return; // new asset — let user save manually
                  pendingReceiptsAsset.current = { id: assetEditId, name: assetName };
                  saveAsset();
                }}
              />
              <div className="flex gap-3 pt-2">
                <button onClick={closeAssetModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
                <button onClick={saveAsset} disabled={savingAsset} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
                  {savingAsset ? "Saving..." : assetEditId ? "Update" : "Save"}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* -- Investment Modal -- */}
      <Modal open={investModal} onClose={closeInvestModal} title={investEditId ? "Edit Investment" : "Add Investment"} size="lg">
        <div className="space-y-4">
          {(() => {
            const modeInvestLabels = INVEST_TYPE_LABELS[panelMode] ?? [];
            const filteredInvestOpts = modeInvestLabels.length
              ? investTypeOptions.filter(o => modeInvestLabels.some(tl => o.label === tl))
              : investTypeOptions;
            return (
              <FSelect label="Investment Type" value={investTypeId} options={filteredInvestOpts.length ? filteredInvestOpts : investTypeOptions} onChange={v => setInvestTypeId(v as number | null)} required />
            );
          })()}
          {investTypeId && (
            <>
              {(getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fd") || getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fixed")) ? (
                <>
                  <FSelect
                    label="Bank" value={investBankId}
                    options={finInsts.map(i => ({ label: i.ins_name, value: i.ins_id }))}
                    onChange={v => { setInvestBankId(v as number | null); if (v) loadInvestBranches(Number(v)); setInvestBranchId(null); }}
                    required
                  />
                  <FSelect label="Branch" value={investBranchId} options={investBranches.map(b => ({ label: b.branch_name, value: b.ins_branch_id }))} onChange={v => setInvestBranchId(v as number | null)} />
                  <FInput label="Account Number" value={investAccNo} onChange={setInvestAccNo} placeholder="FD Account Number" required />
                </>
              ) : (
                <>
                  <FInput label="Investment Name" value={investName} onChange={setInvestName} placeholder="Name of investment" required />
                  <div>
                    <FInput label="PAN / ID Proof" value={investPan} onChange={v => setInvestPan(v.toUpperCase())} placeholder="ABCDE1234F" required />
                    {(() => { const v = investPan.trim(); const invalid = v !== "" && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)" : "✓ Valid PAN format"}</p>); })()}
                  </div>
                </>
              )}
              <FInput label="Amount" value={investAmount} onChange={setInvestAmount} type="number" placeholder="0.00" required />
              <div className="grid grid-cols-2 gap-4">
                <FInput label="Start Date" value={investStartDate} onChange={setInvestStartDate} type="date" required />
                <FInput label="End Date" value={investEndDate} onChange={setInvestEndDate} type="date" />
              </div>
            </>
          )}
          <div className="flex gap-3 pt-2">
            <button onClick={closeInvestModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
            <button onClick={saveInvestment} disabled={savingInvest} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
              {savingInvest ? "Saving..." : investEditId ? "Update" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Stock Modal -- */}
      <Modal open={stockModal} onClose={closeStockModal} title={stockEditId ? "Edit Stock" : "Add Stock"} size="md">
        <div className="space-y-4">
          <FInput label="Stock Name" value={stockName} onChange={setStockName} placeholder="Stock name" required />
          <div className="grid grid-cols-2 gap-4">
            <FInput label="Quantity" value={stockQty} onChange={setStockQty} type="number" placeholder="0" required />
            <FInput label="Value (?)" value={stockValue} onChange={setStockValue} type="number" placeholder="0.00" required />
          </div>
          <FInput label="Stock Date" value={stockDate} onChange={setStockDate} type="date" required />
          <div className="flex gap-3 pt-2">
            <button onClick={closeStockModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
            <button onClick={saveStock} disabled={savingStock} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
              {savingStock ? "Saving..." : stockEditId ? "Update" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Ledger Modal -- */}
      <Modal open={ledgerModal} onClose={closeLedgerModal} title={ledgerEditId ? "Edit Ledger Entry" : "Add Ledger Entry"} size="lg">
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              {ledgerEditId ? "Party Details" : "Select or Add Party"}
            </p>
            {!ledgerEditId && (
              <FSelect
                label="Existing Party"
                value={ledgerPartyId}
                options={partyClients.map(p => ({ label: `${p.name}${p.pan_no ? ` (${p.pan_no})` : ""}`, value: p.party_id }))}
                onChange={v => setLedgerPartyId(v as number | null)}
                placeholder="Select existing party or fill below to create new..."
              />
            )}
            {ledgerEditId && ledgerPartyId && (
              <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 space-y-1">
                <p className="text-xs font-semibold text-slate-700">{ledgerPartyName}</p>
                {ledgerPartyPan && <p className="text-[11px] text-slate-500">PAN: <span className="font-mono">{ledgerPartyPan}</span></p>}
                {ledgerPartyGst && <p className="text-[11px] text-slate-500">GST: <span className="font-mono">{ledgerPartyGst}</span></p>}
              </div>
            )}
            {!ledgerPartyId && (
              <div className="space-y-3">
                <FInput label="Party Name" value={ledgerPartyName} onChange={setLedgerPartyName} placeholder="Full party name" required />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FInput label="PAN *" value={ledgerPartyPan}
                      onChange={v => setLedgerPartyPan(v.toUpperCase())}
                      onBlur={() => {
                        const q = ledgerPartyPan.trim();
                        if (!q) { setLedgerPartyMatches([]); return; }
                        if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(q)) return; // invalid — skip lookup
                        setLedgerPartyMatches(partyClients.filter(p => (p.pan_no ?? "").toUpperCase().includes(q) || (p.gst_no ?? "").toUpperCase().includes(q)));
                      }}
                      placeholder="ABCDE1234F" />
                    {(() => { const v = ledgerPartyPan.trim(); const invalid = v !== "" && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)" : "✓ Valid PAN format"}</p>); })()}
                  </div>
                  <div>
                    <FInput label="GST No. *" value={ledgerPartyGst}
                      onChange={v => setLedgerPartyGst(v.toUpperCase())}
                      onBlur={() => {
                        const q = ledgerPartyGst.trim();
                        if (!q) { setLedgerPartyMatches([]); return; }
                        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/.test(q)) return; // invalid — skip lookup
                        setLedgerPartyMatches(partyClients.filter(p => (p.pan_no ?? "").toUpperCase().includes(q) || (p.gst_no ?? "").toUpperCase().includes(q)));
                      }}
                      placeholder="33AAAAA0000A1Z5" />
                    {(() => { const v = ledgerPartyGst.trim(); const invalid = v !== "" && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 15-char GSTIN (e.g. 33AAAAA0000A1Z5)" : "✓ Valid GSTIN format"}</p>); })()}
                  </div>
                </div>
                <p className="text-[10px] text-slate-400">* At least one of PAN or GSTN is required</p>
                {ledgerPartyMatches.length > 0 && (
                  <div className="border border-amber-200 bg-amber-50 rounded-lg p-2 space-y-1">
                    <p className="text-[10px] font-semibold text-amber-700 uppercase tracking-wide">Existing parties matched — click to select</p>
                    {ledgerPartyMatches.map(p => (
                      <button
                        key={p.party_id}
                        type="button"
                        onClick={() => { setLedgerPartyId(p.party_id); setLedgerPartyMatches([]); }}
                        className="w-full text-left px-3 py-2 text-xs rounded-lg bg-white border border-amber-200 hover:bg-amber-100 transition-colors"
                      >
                        <span className="font-semibold text-slate-800">{p.name}</span>
                        {p.pan_no && <span className="ml-2 text-slate-500">PAN: {p.pan_no}</span>}
                        {p.gst_no && <span className="ml-2 text-slate-500">GST: {p.gst_no}</span>}
                      </button>
                    ))}
                  </div>
                )}
                <FSelect label="Party Type" value={ledgerPartyType} options={ledgerTypeOptions} onChange={v => setLedgerPartyType(v as number | null)} />
                <div className="grid grid-cols-2 gap-3">
                  <FInput label="Start Date" value={ledgerPartyStart} onChange={setLedgerPartyStart} type="date" />
                  <FInput label="End Date" value={ledgerPartyEnd} onChange={setLedgerPartyEnd} type="date" />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="ledger-party-active"
                    checked={ledgerPartyActiveFlag}
                    onChange={e => setLedgerPartyActiveFlag(e.target.checked)}
                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <label htmlFor="ledger-party-active" className="text-xs text-gray-600 select-none">Active</label>
                </div>
              </div>
            )}
          </div>
          <FSelect label="Ledger Type" value={ledgerDetailId} options={ledgerTypeOptions} onChange={v => setLedgerDetailId(v as number | null)} required />
          {ledgerTypeOptions.length === 0 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
              No types available. Please add <strong>{LEDGER_TYPE_LABELS[panelMode]?.join(" / ")}</strong> values to the <em>Client Party Type</em> LOV in Admin ? LOV Management.
            </p>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FInput label="Balance Date" value={ledgerDate} onChange={setLedgerDate} type="date" required />
            <FInput label="Amount (?)" value={ledgerAmount} onChange={setLedgerAmount} type="number" placeholder="0.00" required />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={closeLedgerModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
            <button onClick={saveLedger} disabled={savingLedger} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
              {savingLedger ? "Saving..." : ledgerEditId ? "Update" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Direct Upload Confirm Modal -- */}
      <Modal open={directUploadModal} onClose={() => setDirectUploadModal(false)} title={`Upload ${directDocType}`} size="sm">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Upload <strong>{directFile?.name}</strong> as <em>{directDocType}</em> for this client?
          </p>
          <FInput
            label="Document Name (optional)"
            value={directDocName}
            onChange={setDirectDocName}
            placeholder="e.g. Partnership Agreement 2024"
          />
          <div className="flex gap-3">
            <button onClick={() => setDirectUploadModal(false)} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Cancel</button>
            <button
              onClick={saveDirectUpload}
              disabled={uploadingDirect || directFileCheck === 'checking' || (typeof directFileCheck === 'object' && directFileCheck !== null && !directFileCheck.ok)}
              className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50"
            >
              {uploadingDirect ? "Uploading..." : directFileCheck === 'checking' ? "Checking…" : "Confirm Upload"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Payments Modal (per Asset) -- */}
      <Modal open={paymentsModal} onClose={() => { setPaymentsModal(false); resetPayForm(); }} title={`Payments — ${paymentAssetName}`} size="xl">
        <div className="space-y-5">
          {/* Payment history */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Payment History</p>
            {loadingPayments ? (
              <p className="text-sm text-gray-400 py-4 text-center animate-pulse">Loading...</p>
            ) : payments.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-4">No payments recorded yet</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50">
                    <tr>
                      {["Date", "Bank", "Branch", "Account No", "Mode", "Loan Type", "Ref No", "Amount"].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                      ))}
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {payments.map(p => (
                      <tr key={p.payment_id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-gray-700">{fmtDate(p.payment_date)}</td>
                        <td className="px-3 py-2 text-gray-600">{p.fin_ins_t?.ins_name ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">{p.fin_ins_branch_t?.branch_name ?? "--"}</td>
                        <td className="px-3 py-2 font-mono text-gray-700">{p.account_no ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">{p.lov_t?.value ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">
                          {p.fins_account_t?.account_type_id ? getLovLabel("Account Type", p.fins_account_t.account_type_id) : "--"}
                          {p.fins_account_t?.cv_loan_typ ? ` / ${getLovLabel("CV Loan", p.fins_account_t.cv_loan_typ)}` : ""}
                        </td>
                        <td className="px-3 py-2 text-gray-600">{p.ref_no ?? "--"}</td>
                        <td className="px-3 py-2 text-right font-semibold text-gray-800">{fmtAmt(p.amount)}</td>
                        <td className="px-3 py-2">
                          {(() => {
                            const ml = (p.lov_t?.value ?? "").toLowerCase();
                            const isLoanRow = ml.includes("loan") || ml.includes("emi") || ml.includes("mortgage");
                            return isLoanRow ? (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-400 italic">View only</span>
                                {p.fins_account_t?.account_id != null && (
                                  <button
                                    onClick={() => viewPayRowSchedule(p.payment_id, p.fins_account_t!.account_id!)}
                                    disabled={payRepayLoadingId === p.payment_id}
                                    className="text-xs text-indigo-500 hover:text-indigo-700 font-medium disabled:opacity-50"
                                  >
                                    {payRepayLoadingId === p.payment_id ? "Loading…" : "📄 Schedule"}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <button onClick={() => openEditPayment(p)} className="text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                            );
                          })()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add / Edit payment form */}
          <div className="border-t border-gray-100 pt-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{payEditId ? "Edit Payment" : "Add Payment"}</p>
            {(() => {
              const modeLabel = payModeId ? getLovLabel("Payment Type", payModeId).toLowerCase() : "";
              const isCash = modeLabel.includes("cash");
              const isLoan = modeLabel.includes("loan") || modeLabel.includes("emi") || modeLabel.includes("mortgage");
              const showBank = Boolean(payModeId) && !isCash;
              return (
                <div className="space-y-3">
                  {/* Row 1: Date | Mode | Amount | File — always 4 cols, no layout shift */}
                  <div className="grid grid-cols-4 gap-3 items-end">
                    <FInput label="Payment Date" value={payDate} onChange={setPayDate} type="date" required />
                    <FSelect label="Payment Mode" value={payModeId} options={getLov("Payment Type")} onChange={v => { setPayModeId(v as number | null); if (!v) { setPayBankId(null); setPayBranchId(null); } }} required />
                    <FInput label="Amount (Rs.)" value={payAmount} onChange={setPayAmount} type="number" placeholder="0.00" required />
                    <div>
                      <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">
                        {isLoan ? "Repayment Schedule" : "Payment Proof"}
                      </p>
                      <label className={`cursor-pointer inline-flex items-center gap-1 text-xs font-semibold px-3 py-2.5 rounded-xl transition-colors whitespace-nowrap w-full justify-center ${payModeId ? "bg-indigo-700 hover:bg-indigo-800 text-white" : "bg-gray-100 text-gray-300 cursor-not-allowed pointer-events-none"}`}>
                        {payFileCheck === 'checking' ? "Checking…" : payFile ? `📎 ${payFile.name.slice(0, 20)}…` : "Select File"}
                        <input type="file" className="hidden" accept=".pdf" disabled={!payModeId} onChange={e => handlePayFileSelect(e.target.files?.[0] ?? null)} />
                      </label>
                      {typeof payFileCheck === 'object' && payFileCheck !== null && !payFileCheck.ok && (
                        <p className="text-xs text-red-600 mt-1">{payFileCheck.err}</p>
                      )}
                      {isLoan && payExistingRepayFile && !payFile && (
                        <div className="mt-1 flex items-center gap-1 text-xs text-green-700">
                          <span>✓ Existing:</span>
                          <button
                            type="button"
                            onClick={() => { setPdfViewerKey(payExistingRepayFile.attach_path); setPdfViewerBucket(payExistingRepayFile.attach_bkt); setPdfViewerTitle("Repayment Schedule"); setPdfViewerModal(true); }}
                            className="underline font-medium truncate max-w-[120px]"
                            title={payExistingRepayFile.attach_path.split("/").pop()}
                          >
                            {payExistingRepayFile.attach_path.split("/").pop()}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bank fields — only for non-cash */}
                  {showBank && (
                    <>
                    <div className="grid grid-cols-4 gap-3">
                      <FSelect
                        label="Bank Name" value={payBankId}
                        options={finInsts.map(i => ({ label: i.ins_name, value: i.ins_id }))}
                        onChange={v => { setPayBankId(v as number | null); setPayBranchId(null); if (v) loadPayBranches(Number(v)); }}
                        required disabled={payAccAutoSelected}
                      />
                      <FSelect
                        label="Branch Name" value={payBranchId}
                        options={payBranches.map(b => ({ label: b.branch_name, value: b.ins_branch_id }))}
                        onChange={v => setPayBranchId(v as number | null)}
                        disabled={payAccAutoSelected}
                      />
                      <FInput label="Account No" value={payAccNo} onChange={v => { setPayAccNo(v); setPayAccAutoSelected(false); setPayExistingRepayFile(null); }} onBlur={checkPayAccNo} placeholder="Loan / Account No" />
                      <FInput label="Ref No" value={payRefNo} onChange={setPayRefNo} placeholder="Cheque / Ref No" />
                    </div>

                    {/* Cross-client account warning */}
                    {payAccCrossClientConfirm && (
                      <div className="mt-2 p-3 bg-amber-50 border border-amber-300 rounded-lg flex items-start gap-3">
                        <span className="text-amber-600 mt-0.5">⚠️</span>
                        <div className="flex-1 text-sm text-amber-800">{payAccCrossClientMsg}</div>
                        <div className="flex gap-2 shrink-0">
                          <button onClick={confirmPayAccCrossClient} className="px-3 py-1 bg-amber-500 text-white text-xs rounded hover:bg-amber-600">Confirm</button>
                          <button onClick={cancelPayAccCrossClient} className="px-3 py-1 border border-amber-400 text-amber-700 text-xs rounded hover:bg-amber-100">Cancel</button>
                        </div>
                      </div>
                    )}
                    </>
                  )}

                  {/* Loan-specific fields */}
                  {isLoan && (
                    <div className="grid grid-cols-2 gap-3">
                      <FSelect
                        label="Account Type" value={payAccTypeId} required
                        options={allLov.filter(l => l.field_name === "Account Type" && l.addl_value1 === "Loan").map(l => ({ label: l.value, value: l.lov_id }))}
                        onChange={v => { setPayAccTypeId(v as number | null); if (!v) setPayCvLoan(null); }}
                        placeholder="Select loan type..." disabled={payAccAutoSelected}
                      />
                      {allLov.find(l => l.lov_id === payAccTypeId)?.value === "CV Loan" && (
                        <FSelect label="CV Loan Type" value={payCvLoan} options={getLov("CV Loan")} onChange={v => setPayCvLoan(v as number | null)} required disabled={payAccAutoSelected} />
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="flex gap-3 pt-1">
            <button onClick={resetPayForm} className="py-2 px-4 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Clear</button>
            <button onClick={() => { setPaymentsModal(false); resetPayForm(); }} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Close</button>
            <button onClick={savePayment} disabled={savingPayment || payFileCheck === 'checking' || (typeof payFileCheck === 'object' && payFileCheck !== null && !payFileCheck.ok)} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {savingPayment ? "Saving..." : payFileCheck === 'checking' ? "Checking…" : payEditId ? "Update Payment" : "Save Payment"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Bank Account Modal -- */}
      <Modal open={bankAccModal} onClose={closeBankAccModal} title={bankAccEditId ? `Edit ${ACCOUNT_PANEL_NAMES[panelMode] ?? "Account"}` : `Add ${ACCOUNT_PANEL_NAMES[panelMode] ?? "Account"}`} size="lg">
        {(() => {
          const typeLabel = getBankAccTypeLabel(bankAccTypeId);
          const showCvLoan = typeLabel === "CV Loan";
          const showVehicleNo = ["CV Loan", "Fastag", "Fuel"].some(t => typeLabel.toLowerCase().includes(t.toLowerCase()));
          const showOdCc = ["OD", "CC"].some(t => typeLabel.includes(t));
          const showStmtSub = ["Savings", "Current", "CC", "OD"].some(t => typeLabel.includes(t));
          const showRepay = allLov.find(l => l.lov_id === bankAccTypeId)?.addl_value1 === "Loan";
          const bankInsOptions = (panelMode === "A" ? finInsts.filter(i => i.lov_t?.value === "Bank") : finInsts).map(i => ({ label: i.ins_name, value: i.ins_id }));
          const accAddl1Filter = ACCOUNT_TYPE_ADDL1_MAP[panelMode];
          const accTypeLabelFilter = panelMode === "CC" ? ACCOUNT_TYPE_LABELS["CC"] : null;
          const accTypeOptions = allLov.filter(l => l.field_name === "Account Type" && (accTypeLabelFilter ? accTypeLabelFilter.includes(l.value) : (accAddl1Filter ? l.addl_value1 === accAddl1Filter : true))).map(l => ({ label: l.value, value: l.lov_id }));
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FSelect
                  label="Financial Institution" value={bankAccInsId} options={bankInsOptions}
                  onChange={v => { setBankAccInsId(v as number | null); setBankAccBranchId(null); setBankAccBranches([]); if (v) loadBankAccBranches(Number(v)); }}
                  placeholder="Select Bank..." required
                />
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Branch <span className="text-red-500 ml-1">*</span>
                  </label>
                  <div className="flex gap-1.5">
                    <SearchSelect
                      value={String(bankAccBranchId ?? "")}
                      options={bankAccBranches.map(b => ({ label: b.branch_name, value: String(b.ins_branch_id) }))}
                      onChange={v => setBankAccBranchId(v ? Number(v) : null)}
                      disabled={!bankAccInsId}
                      placeholder="Select branch..."
                      className="flex-1"
                    />
                    <button
                      onClick={() => { if (!bankAccInsId) { toast("Select a bank first", "warning"); return; } closeBranchModal(); setShowBranchModal(true); }}
                      className="px-2.5 py-1.5 text-xs font-bold bg-indigo-700 text-white rounded-lg hover:bg-indigo-800"
                      title="Add Branch via IFSC"
                    >+</button>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {accTypeOptions.length > 1 ? (
                  <FSelect label="Account Type" value={bankAccTypeId} options={accTypeOptions} onChange={v => setBankAccTypeId(v as number | null)} required />
                ) : (
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Account Type</label>
                    <div className="px-2.5 py-1.5 text-xs text-slate-600 border border-slate-100 rounded-lg bg-slate-50">{accTypeOptions[0]?.label ?? "—"}</div>
                  </div>
                )}
                <FInput label="Account Number" value={bankAccNum} onChange={setBankAccNum} placeholder="e.g. 123456789012" required />
              </div>
              {showCvLoan && (
                <FSelect label="CV Loan Type" value={bankAccCvLoan} options={getLov("CV Loan")} onChange={v => setBankAccCvLoan(v as number | null)} required />
              )}
              {showVehicleNo && (
                <FInput label="Vehicle No" value={bankAccVehicleNo} onChange={setBankAccVehicleNo} placeholder="e.g. MH12AB1234" />
              )}
              {showOdCc && (
                <FInput label="OD / CC Limit" value={bankAccOdLimit} onChange={setBankAccOdLimit} type="number" placeholder="0.00" required />
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <FInput label="Statement Email" value={bankAccEmail} onChange={setBankAccEmail} type="email" placeholder="email@example.com" />
                  {(() => { const v = bankAccEmail.trim(); const invalid = v !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ Invalid email format (e.g. name@bank.com)" : "✓ Valid email"}</p>); })()}
                </div>
                <FInput label="Statement Password" value={bankAccPwd} onChange={setBankAccPwd} type="password" placeholder="————————" />
              </div>
              {showStmtSub && (
                <FInput label="Statement Email Subject" value={bankAccStmtSub} onChange={setBankAccStmtSub} placeholder="Email subject for bank statements" />
              )}
              {showRepay && (
              <div>
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">Repayment Schedule</p>
                  <label className="cursor-pointer inline-flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white transition-colors">
                    {bankAccRepayFile ? `📎 ${bankAccRepayFile.name.slice(0, 25)}…` : "Select File (PDF / Image)"}
                    <input type="file" className="hidden" accept=".pdf" onChange={e => { const f = e.target.files?.[0] ?? null; setBankAccRepayFile(f); if (!f) { setBankAccRepayCheck(null); return; } setBankAccRepayCheck('checking'); checkDupHashReq(f, true).then(r => setBankAccRepayCheck(r)); }} />
                  </label>
                  {bankAccRepayFile && (
                    <button type="button" onClick={() => { setBankAccRepayFile(null); setBankAccRepayCheck(null); }} className="ml-2 text-xs text-red-500 hover:underline">Remove</button>
                  )}
                  {typeof bankAccRepayCheck === 'object' && bankAccRepayCheck !== null && !bankAccRepayCheck.ok && (
                    <p className="text-xs text-red-600 mt-1">{bankAccRepayCheck.err}</p>
                  )}
                  {bankAccExistingRepayFile && !bankAccRepayFile && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-green-700">
                      <span>✓ Existing:</span>
                      <button
                        type="button"
                        onClick={() => { setPdfViewerKey(bankAccExistingRepayFile.attach_path); setPdfViewerBucket(bankAccExistingRepayFile.attach_bkt); setPdfViewerTitle("Repayment Schedule"); setPdfViewerModal(true); }}
                        className="underline font-medium truncate max-w-[140px]"
                        title={bankAccExistingRepayFile.attach_path.split("/").pop()}
                      >
                        {bankAccExistingRepayFile.attach_path.split("/").pop()}
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button onClick={closeBankAccModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
                <button onClick={saveBankAccount} disabled={savingBankAcc || bankAccRepayCheck === 'checking' || (typeof bankAccRepayCheck === 'object' && bankAccRepayCheck !== null && !bankAccRepayCheck.ok)} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
                  {savingBankAcc ? "Saving..." : bankAccRepayCheck === 'checking' ? "Checking…" : bankAccEditId ? "Update Account" : "Save Account"}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* -- Branch Add Modal (IFSC lookup) -- */}
      <Modal open={showBranchModal} onClose={closeBranchModal} title="Add Branch" size="sm">
        <div className="space-y-4">
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <FInput label="IFSC Code" value={branchIfsc} onChange={v => setBranchIfsc(v.toUpperCase())} placeholder="e.g. SBIN0001234" />
              {(() => { const v = branchIfsc.trim(); const invalid = v !== "" && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 4 letters + 0 + 6 alphanumeric (e.g. SBIN0001234)" : "✓ Valid IFSC"}</p>); })()}
            </div>
            <button onClick={checkBranchIfsc} className="px-4 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 self-end">
              Look Up
            </button>
          </div>
          {branchIfscResult && (
            <>
              <FInput label="Branch Name" value={branchNameInput} onChange={setBranchNameInput} required />
              <FInput label="Address" value={branchAddrInput} onChange={setBranchAddrInput} placeholder="Branch address" />
            </>
          )}
          <div className="flex gap-3 pt-1">
            <button onClick={closeBranchModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Cancel</button>
            {!branchIfscResult ? (
              <button onClick={checkBranchIfsc} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700">Check IFSC</button>
            ) : (
              <button onClick={addBankBranch} disabled={addingBranch} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
                {addingBranch ? "Adding..." : "Add Branch"}
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* -- Add Requirement Modal -- */}
      <Modal open={showAddReqModal} onClose={() => setShowAddReqModal(false)} title="Add Document Requirement" size="md">
        <div className="space-y-4">
          <FSelect
            label="Business Type"
            value={addReqBizId}
            options={bizTypes.filter(b => b.active_flag).map(b => ({ label: b.lov_t.value, value: b.busisness_id }))}
            onChange={v => setAddReqBizId(v as number | null)}
            placeholder="Select a business type..."
          />
          <FSelect
            label="Document Type"
            value={addReqDocId}
            options={addReqFilteredDocTypes.filter(d => !addReqExistingDocNames.includes(d.lov_t.value)).map(d => ({ label: d.lov_t.value, value: d.doc_id }))}
            onChange={v => setAddReqDocId(v as number | null)}
            placeholder={!addReqBizId ? "Select a business type first..." : addReqLoadingDocs ? "Loading..." : addReqFilteredDocTypes.filter(d => !addReqExistingDocNames.includes(d.lov_t.value)).length === 0 ? "No more types available" : "Select a document type..."}
            disabled={!addReqBizId || addReqLoadingDocs}
          />
          <div className="flex gap-3 pt-1">
            <button onClick={() => setShowAddReqModal(false)} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Cancel</button>
            <button onClick={addDocReq} disabled={addReqSaving || !addReqBizId || !addReqDocId} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {addReqSaving ? "Saving..." : "Add Requirement"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Sale Receipt Modal (for sold assets) -- */}
      <Modal open={saleReceiptModal} onClose={() => { setSaleReceiptModal(false); resetRcpForm(); }} title={`Sale Receipts — ${saleReceiptAssetName}`} size="xl">
        <div className="space-y-5">
          {/* Receipt history */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Receipt History</p>
            {loadingReceipts ? (
              <p className="text-sm text-gray-400 py-4 text-center animate-pulse">Loading...</p>
            ) : receipts.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-4">No receipts recorded yet</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50">
                    <tr>
                      {["Date", "Mode", "Amount", "Bank", "Branch", "Account / Ref", ""].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {receipts.map(r => (
                      <tr key={r.receipt_id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-gray-700">{fmtDate(r.receipt_date)}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${r.receipt_mode === "CASH" ? "bg-emerald-100 text-emerald-700" : "bg-blue-100 text-blue-700"}`}>
                            {r.receipt_mode}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-gray-800">{fmtAmt(r.amount)}</td>
                        <td className="px-3 py-2 text-gray-600">{r.fin_ins_t?.ins_name ?? "—"}</td>
                        <td className="px-3 py-2 text-gray-600">{r.fin_ins_branch_t?.branch_name ?? "—"}</td>
                        <td className="px-3 py-2 font-mono text-gray-700">
                          {r.account_t
                            ? <span>{r.account_t.lov_t?.value ? `${r.account_t.lov_t.value} — ` : ""}{r.account_t.account_number}</span>
                            : r.other_account_no
                              ? <span>{r.other_account_no}{r.other_person_name && <span className="text-gray-400 ml-1">({r.other_person_name})</span>}</span>
                              : "—"}
                          {r.ref_no && <span className="text-gray-400 ml-1">/ {r.ref_no}</span>}
                        </td>
                        <td className="px-3 py-2">
                          <button onClick={() => openEditReceipt(r)} className="text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add / Edit receipt form */}
          <div className="border-t border-gray-100 pt-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{rcpEditId ? "Edit Receipt" : "Add Receipt"}</p>
            <div className="space-y-3">
              {/* Mode selector */}
              <div className="flex items-center gap-4">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Receipt Mode *</p>
                {(["CASH", "EFT"] as const).map(m => (
                  <label key={m} className={`flex items-center gap-1.5 cursor-pointer px-4 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    rcpMode === m ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-600 border-gray-200 hover:border-indigo-300"
                  }`}>
                    <input type="radio" className="sr-only" checked={rcpMode === m} onChange={() => {
                      setRcpMode(m);
                      if (m === "CASH") { setRcpBankId(null); setRcpBranchId(null); setRcpBranches([]); setRcpAccId(null); setRcpIsOther(false); setRcpOtherAccNo(""); setRcpOtherIfsc(""); setRcpOtherPersonName(""); setRcpOtherPersonMobile(""); }
                    }} />
                    {m}
                  </label>
                ))}
              </div>

              {/* Date + Amount */}
              <div className="grid grid-cols-2 gap-3">
                <FInput label="Receipt Date" value={rcpDate} onChange={setRcpDate} type="date" required />
                <FInput label="Amount (Rs.)" value={rcpAmount} onChange={setRcpAmount} type="number" placeholder="0.00" required />
              </div>

              {/* EFT fields */}
              {rcpMode === "EFT" && (
                <>
                  {/* Own account vs other person toggle */}
                  <div className="flex items-center gap-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Received In</p>
                    {([{ label: "Own Account", val: false }, { label: "Other Person's Account", val: true }] as const).map(opt => (
                      <label key={String(opt.val)} className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        rcpIsOther === opt.val ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-600 border-gray-200 hover:border-indigo-300"
                      }`}>
                        <input type="radio" className="sr-only" checked={rcpIsOther === opt.val} onChange={() => {
                          setRcpIsOther(opt.val);
                          setRcpAccId(null); setRcpBankId(null); setRcpBranchId(null); setRcpBranches([]);
                          setRcpOtherAccNo(""); setRcpOtherIfsc(""); setRcpOtherPersonName(""); setRcpOtherPersonMobile("");
                        }} />
                        {opt.label}
                      </label>
                    ))}
                  </div>

                  {!rcpIsOther ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <FSelect
                          label="Bank Name" value={rcpBankId}
                          options={finInsts.map(i => ({ label: i.ins_name, value: i.ins_id }))}
                          onChange={v => { setRcpBankId(v as number | null); setRcpBranchId(null); setRcpAccId(null); if (v) loadRcpBranches(Number(v)); }}
                          required
                        />
                        <FSelect
                          label="Branch" value={rcpBranchId}
                          options={rcpBranches.map(b => ({ label: b.branch_name, value: b.ins_branch_id }))}
                          onChange={v => { setRcpBranchId(v as number | null); setRcpAccId(null); }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <FSelect
                          label="Account No (Received In)"
                          value={rcpAccId}
                          options={clientLoanAccounts
                            .filter(a =>
                              (!rcpBankId || a.ins_id === rcpBankId) &&
                              (!rcpBranchId || a.ins_branch_id === rcpBranchId)
                            )
                            .map(a => ({
                              label: `${a.lov_t?.value ?? ""} — ${a.account_number}`,
                              value: a.account_id,
                            }))}
                          onChange={v => setRcpAccId(v as number | null)}
                          placeholder={!rcpBankId ? "Select a bank first..." : "Select account..."}
                          disabled={!rcpBankId}
                        />
                        <FInput label="Ref / UTR No" value={rcpRefNo} onChange={setRcpRefNo} placeholder="Transaction reference" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <FInput label="Account No" value={rcpOtherAccNo} onChange={setRcpOtherAccNo} placeholder="Other person's account number" required />
                        <div>
                          <FInput label="IFSC Code" value={rcpOtherIfsc} onChange={v => setRcpOtherIfsc(v.toUpperCase())} placeholder="e.g. SBIN0001234" />
                          {(() => { const v = rcpOtherIfsc.trim(); const invalid = v !== "" && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 4 letters + 0 + 6 alphanumeric (e.g. SBIN0001234)" : "✓ Valid IFSC"}</p>); })()}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <FInput label="Person Name" value={rcpOtherPersonName} onChange={setRcpOtherPersonName} placeholder="Account holder name" />
                        <div>
                          <FInput label="Mobile No" value={rcpOtherPersonMobile} onChange={v => setRcpOtherPersonMobile(v.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile" />
                          {(() => { const v = rcpOtherPersonMobile.trim(); const invalid = v !== "" && !/^[6-9]\d{9}$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 10 digits starting with 6–9" : "✓ Valid mobile"}</p>); })()}
                        </div>
                      </div>
                      <FInput label="Ref / UTR No" value={rcpRefNo} onChange={setRcpRefNo} placeholder="Transaction reference" />
                    </>
                  )}

                </>
              )}
            </div>
          </div>

          <div className="flex gap-3 pt-1">
            {rcpEditId && <button onClick={resetRcpForm} className="py-2 px-4 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Clear</button>}
            <button onClick={() => { setSaleReceiptModal(false); resetRcpForm(); }} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Close</button>
            <button onClick={saveSaleReceipt} disabled={savingReceipt} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {savingReceipt ? "Saving..." : rcpEditId ? "Update Receipt" : "Save Receipt"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- PDF Viewer Modal -- */}
      <Modal open={pdfViewerModal} onClose={() => setPdfViewerModal(false)} title={pdfViewerTitle || "Document Viewer"} size="xl">
        <div style={{ height: "70vh" }}>
          <iframe
            src={`/api/files/download?key=${encodeURIComponent(pdfViewerKey)}&bucket=${encodeURIComponent(pdfViewerBucket)}&view=1`}
            className="w-full h-full border-0 rounded-lg"
            title={pdfViewerTitle}
          />
        </div>
      </Modal>

      {/* -- Missing Document Warning Modal -- */}
      <Modal open={missingDocModal} onClose={() => {}} hideClose title="Missing Documents" size="md">
        <div className="space-y-4">
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
            The following records have no attachment uploaded. You must provide a reason and log a warning before switching tabs.
          </p>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {missingDocItems.map((item, i) => (
              <div key={i} className="flex items-start gap-2 p-2.5 bg-amber-50 rounded-lg border border-amber-100">
                <span className="text-amber-500 text-base mt-0.5">&#9888;</span>
                <div>
                  <p className="text-xs font-semibold text-gray-700">{item.record_name}</p>
                  <p className="text-xs text-amber-600">Missing: {item.missing_type}</p>
                </div>
              </div>
            ))}
          </div>
          <FSelect
            label="Reason for missing document(s)"
            value={missingDocReasonId}
            onChange={v => setMissingDocReasonId(v as number | null)}
            options={getLov("Reasons")}
            placeholder="Select a reason"
            required
          />
          <div className="flex gap-3 pt-2">
            <button
              onClick={saveMissingDocWarnings}
              disabled={savingMissingWarning || !missingDocReasonId}
              className="w-full py-2 bg-amber-600 text-white text-sm font-semibold rounded-lg hover:bg-amber-700 transition-colors disabled:opacity-50"
            >
              {savingMissingWarning ? "Logging..." : "Log Warning & Continue"}
            </button>
          </div>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} />
    </div>
  );
}

