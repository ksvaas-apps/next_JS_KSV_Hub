
"use client";


import { useState, useEffect, useRef, useMemo } from "react";
import { useSecureSession as useSession, refreshSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";
import SmallSpinner from "@/app/components/SmallSpinner";
import SearchSelect from "@/app/components/SearchSelect";
import { nowTimestamp } from "@/app/lib/utils";

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FinAccountsPage() {
  // ===== NextAuth Session =====
  const { data: session } = useSession();

  // ===== LOV Data =====
  const { data: lovData, loading: lovLoading } = useLOV([
    "Group",
    "Account Type",
    "CV Loan",
  ]);

  // ===== Form State =====
  const [group, setGroup] = useState("");
  const [client, setClient] = useState("");
  const [finIns, setFinIns] = useState("");
  const [finBr, setFinBr] = useState("");
  const [accType, setAccType] = useState("");
  const [accNum, setAccNum] = useState("");
  const [acctEmail, setAcctEmail] = useState("");
  const [stmtPwd, setStmtPwd] = useState("");
  const [cvLoanType, setCvLoanType] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [odCcLimit, setOdCcLimit] = useState("");
  const [stmtEmailSub, setStmtEmailSub] = useState("");
  
  // Hidden fields
  const [finAccId, setFinAccId] = useState(0);
  const [mode, setMode] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const [confirmText2, setConfirmText2] = useState("");

  // ===== Data Loading State =====
  const [clients, setClients] = useState<any[]>([]);
  const [finInsData, setFinInsData] = useState<any[]>([]);
  const [finBrData, setFinBrData] = useState<any[]>([]);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [clientAccounts, setClientAccounts] = useState<any[]>([]);
  const [clientAccountsLoading, setClientAccountsLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // ===== Modal State =====
  const [showBrModal, setShowBrModal] = useState(false);
  const [showConfirmBox1, setShowConfirmBox1] = useState(false);
  const [showConfirmBox2, setShowConfirmBox2] = useState(false);
  const [ifscCode, setIfscCode] = useState("");
  const [branchName, setBranchName] = useState("");
  const [branchAddr, setBranchAddr] = useState("");
  const [ifscResult, setIfscResult] = useState<any>(null);

  // ===== Refs for event debouncing =====
  const accNumRef = useRef<NodeJS.Timeout | null>(null);
  const acctEmailRef = useRef<NodeJS.Timeout | null>(null);
  const pendingFinBrRef = useRef<string>("");

  // ===== Fetch Clients for Group =====
  useEffect(() => {
    if (group) {
      fetchClients();
    } else {
      setClients([]);
      setClient("");
      setFinBrData([]);
      setFinBr("");
    }
  }, [group]);

  const fetchClients = async () => {
    try {
      const data = await gql(
        `query Client($group: Int) {
          party_client_t(where: {group_id: {_eq: $group}, active_flag: {_eq: true}, is_register: {_eq: true}}) {
            client_id
            legal_name
          }
        }`,
        { group: parseInt(group) }
      );
      setClients(data.party_client_t || []);
      setClient("");
    } catch (err) {
      console.error("Error fetching clients:", err);
      setClients([]);
    }
  };

  // ===== Fetch Financial Institutions =====
  useEffect(() => {
    fetchFinIns();
  }, []);

  const fetchFinIns = async () => {
    try {
      const data = await gql(`
        query {
          fins_fin_ins_t(where: {active_flag: {_eq: true}}) {
            ins_id
            ins_name
            lov_t {
              value
            }
          }
        }
      `);
      setFinInsData(data.fins_fin_ins_t || []);
    } catch (err) {
      console.error("Error fetching financial institutions:", err);
    }
  };

  // ===== Fetch Branches when FinIns changes =====
  useEffect(() => {
    if (finIns) {
      fetchBranches();
    } else {
      setFinBrData([]);
      setFinBr("");
    }
  }, [finIns]);

  const fetchBranches = async () => {
    try {
      const data = await gql(
        `query GetBranches($insId: Int!) {
          fins_fin_ins_branch_t(where: {ins_id: {_eq: $insId}, active_flag: {_eq: true}}) {
            ins_branch_id
            branch_name
          }
        }`,
        { insId: parseInt(finIns) }
      );
      setFinBrData(data?.fins_fin_ins_branch_t || []);
      const brToSet = pendingFinBrRef.current;
      pendingFinBrRef.current = "";
      setFinBr(brToSet);
    } catch (err) {
      console.error("Error fetching branches:", err);
      setFinBrData([]);
    }
  };

  // ===== Auto-fetch accounts when client is selected =====
  useEffect(() => {
    if (client) {
      fetchClientAccounts();
    } else {
      setClientAccounts([]);
    }
  }, [client]);

  const fetchClientAccounts = async () => {
    if (!client) return;
    setClientAccountsLoading(true);
    try {
      const data = await gql(
        `query ClientAccounts($clientId: Int!) {
          fins_account_t(where: {client_id: {_eq: $clientId}, active_flag: {_eq: true}}, order_by: {account_id: asc}) {
            account_id
            client_id
            ins_id
            ins_branch_id
            account_type_id
            account_number
            cv_loan_typ
            vehicle_id
            acct_email
            stmt_pwd
            od_cc_limit
            stmt_mail_sub
            lov_t { value }
            fin_ins_t { ins_name }
            fin_ins_branch_t { branch_name }
            client_t { legal_name group_id }
          }
        }`,
        { clientId: parseInt(client) }
      );
      setClientAccounts(data?.fins_account_t || []);
    } catch (err) {
      console.error("Error fetching client accounts:", err);
      setClientAccounts([]);
    } finally {
      setClientAccountsLoading(false);
    }
  };

  // ===== Helper Functions =====
  const normalizeAccount = (val: string): string => {
    return val
      ? val.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
      : "";
  };

  const isBank = (): boolean => {
    const inst = finInsData.find((i) => i.ins_id === parseInt(finIns));
    return inst?.lov_t?.value === "Bank";
  };

  const getAccTypeLabel = (): string => {
    const accTypes = lovData["Account Type"] || [];
    const selected = accTypes.find((t) => t.value?.toString() === accType);
    return selected?.label || "";
  };

  // ===== Visibility Conditions =====
  const showCvLoanType = getAccTypeLabel() === "CV Loan";
  const showVehicleNo = [
    "CV Loan",
    "Fastag",
    "Fuel",
  ].includes(getAccTypeLabel());
  const showOdCcLimit = ["OD", "CC"].includes(getAccTypeLabel());
  const showStmtEmailSub = [
    "Savings",
    "Current",
    "CC",
    "OD",
  ].includes(getAccTypeLabel());
  const showBranchSelect = isBank();
  const showStmtEmail = isBank();

  // ===== Validation =====
  const validateMandatoryFields = (): string[] => {
    const missing = [];
    if (!client) missing.push("Client");
    if (!finIns) missing.push("Financial Institution Name");
    if (!accNum) missing.push("Account Number");
    if (!accType) missing.push("Account Type");
    if (isBank() && !finBr) missing.push("Branch Name");
    if (showCvLoanType && !cvLoanType) missing.push("CV Loan Type");
    if (showOdCcLimit && !odCcLimit) missing.push("OD or CC Limit");
    return missing;
  };

  // ===== Account Actions =====
  const handleFetchAccount = async () => {
    const cleanAcctNo = normalizeAccount(accNum);
    if (!cleanAcctNo) {
      setError("Invalid Account Number");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await gql(
        `query FetchAccounts($ClientId: Int, $AccNum: String) {
          fins_account_t(where: {_and: [{account_number: {_eq: $AccNum}}, {client_id: {_eq: $ClientId}}]}) {
            account_id
            client_id
            ins_id
            ins_branch_id
            account_type_id
            account_number
            cv_loan_typ
            vehicle_id
            acct_email
            stmt_pwd
            od_cc_limit
            stmt_mail_sub
            lov_t {
              value
            }
            fin_ins_t {
              ins_name
            }
            fin_ins_branch_t {
              branch_name
            }
            client_t {
              legal_name
              group_id
            }
          }
        }`,
        { ClientId: client ? parseInt(client) : null, AccNum: accNum }
      );

      const accounts = data?.fins_account_t || [];
      setSearchResults(accounts);
      if (accounts.length === 0) {
        setError("No accounts found matching the criteria");
      }
    } catch (err: any) {
      setError(err.message || "Error fetching accounts");
    } finally {
      setLoading(false);
    }
  };

  const handleGetInClick = async () => {
    if (!session?.user) { setError("Session not available. Please log in."); return; }
    setConfirmText2("");
    setMode("");
    setConfirmId("");

    const missing = validateMandatoryFields();
    if (missing.length) {
      setError(`Please fill: ${missing.join(", ")}`);
      return;
    }

    const cleanAcctNo = normalizeAccount(accNum);
    if (!cleanAcctNo) {
      setError("Invalid Account Number");
      return;
    }

    if (acctEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(acctEmail.trim())) {
      setError("Statement Email is not a valid email address");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // Check for duplicates (warning)
      const data = await gql(
        `query CheckDuplicate($NormAcctNo: String!, $FinAccId: Int) {
          fins_account_t(where: {_and: [{normalized_account_number: {_eq: $NormAcctNo}}, {active_flag: {_eq: true}}, {account_id: {_neq: $FinAccId}}]}) {
            account_id
            client_t {
              legal_name
            }
            fin_ins_t {
              ins_name
            }
          }
        }`,
        { NormAcctNo: cleanAcctNo, FinAccId: finAccId > 0 ? finAccId : -1 }
      );
      if (data?.fins_account_t?.length > 0) {
        // Show warning modal
        const acct = data.fins_account_t[0];
        setConfirmText2(
          `Entered Account ${accNum} already exists in ${acct.fin_ins_t?.ins_name || "System"} (Account ID ${acct.account_id}, Client ${acct.client_t?.legal_name || "Unknown"}).`
        );
        setConfirmId(String(acct.account_id));
        setMode("Warning");
        setShowConfirmBox2(true);
        setLoading(false);
        return;
      }

      // Proceed with insert or update
      if (finAccId > 0) {
        await handleUpdateAccount();
      } else {
        await handleCreateAccount();
      }

      await resetFormOnly();
    } catch (err: any) {
      setError(err.message || "Error processing account");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccount = async () => {
    const cleanAcctNo = normalizeAccount(accNum);
    const userId = (session?.user as any)?.userId ?? -1;

    const insertObj = {
      client_id: parseInt(client),
      ins_id: parseInt(finIns),
      ins_branch_id: finBr ? parseInt(finBr) : null,
      account_type_id: parseInt(accType),
      account_number: accNum.trim(),
      normalized_account_number: cleanAcctNo,
      vehicle_id: vehicleNo || null,
      cv_loan_typ: cvLoanType ? parseInt(cvLoanType) : null,
      od_cc_limit: odCcLimit || null,
      stmt_mail_sub: stmtEmailSub || null,
      start_date: new Date().toISOString().split("T")[0],
      end_date: null,
      active_flag: true,
      acct_email: acctEmail?.trim() || null,
      stmt_pwd: stmtPwd || null,
      created_by: userId,
      creation_date: nowTimestamp(),
      last_updated_by: userId,
      last_updated_date: nowTimestamp(),
    };

    try {
      const data = await gql(
        `mutation MyMutation($objects: [fins_account_t_insert_input!] = {}) {
          insert_fins_account_t(objects: $objects) {
            returning {
              account_id
            }
          }
        }`,
        { objects: [insertObj] }
      );

      if (data.insert_fins_account_t?.returning?.[0]) {
        alert("Account Added Successfully");
      } else {
        throw new Error("Insertion failed");
      }
    } catch (err: any) {
      throw new Error(`Account Insertion failed: ${err.message}`);
    }
  };

  const handleUpdateAccount = async () => {
    try {
      const data = await gql(
        `query GetAccountForUpdate($AccountId: Int!) {
          fins_account_t(where: {account_id: {_eq: $AccountId}}) {
            account_id
            client_id
            ins_id
            ins_branch_id
            account_type_id
            account_number
            cv_loan_typ
            vehicle_id
            acct_email
            stmt_pwd
            od_cc_limit
            stmt_mail_sub
            lov_t {
              value
            }
            fin_ins_t {
              ins_name
            }
            fin_ins_branch_t {
              branch_name
            }
            client_t {
              legal_name
              group_id
            }
          }
        }`,
        { AccountId: finAccId }
      );

      const original = data?.fins_account_t?.[0];
      if (!original) {
        throw new Error("No matching record found");
      }

      const updates: Record<string, any> = {};
      const cleanAcctNo = normalizeAccount(accNum);

      if (parseInt(finIns) !== original.ins_id) {
        updates.ins_id = parseInt(finIns);
      }
      if (parseInt(client) !== original.client_id) {
        updates.client_id = parseInt(client);
      }
      if (parseInt(finBr) !== original.ins_branch_id) {
        updates.ins_branch_id = finBr ? parseInt(finBr) : null;
      }
      if (parseInt(accType) !== original.account_type_id) {
        updates.account_type_id = parseInt(accType);
      }
      if (
        cleanAcctNo &&
        cleanAcctNo !== original.normalized_account_number
      ) {
        updates.account_number = accNum.trim();
        updates.normalized_account_number = cleanAcctNo;
      }
      if (acctEmail !== original.acct_email) {
        updates.acct_email = acctEmail?.trim() || null;
      }
      if (stmtPwd !== original.stmt_pwd) {
        updates.stmt_pwd = stmtPwd || null;
      }
      if (vehicleNo !== original.vehicle_id) {
        updates.vehicle_id = vehicleNo || null;
      }
      if (parseInt(cvLoanType) !== original.cv_loan_typ) {
        updates.cv_loan_typ = cvLoanType ? parseInt(cvLoanType) : null;
      }
      if (odCcLimit !== original.od_cc_limit) {
        updates.od_cc_limit = odCcLimit || null;
      }
      if (stmtEmailSub !== original.stmt_mail_sub) {
        updates.stmt_mail_sub = stmtEmailSub || null;
      }

      if (Object.keys(updates).length === 0) {
        alert("No Changes to Update");
        return;
      }

      updates.last_updated_by = (session?.user as any)?.userId ?? -1;
      updates.last_updated_date = nowTimestamp();

      const updateData = await gql(
        `mutation UpdateAccount($AccountId: Int!, $set: fins_account_t_set_input) {
          update_fins_account_t(where: {account_id: {_eq: $AccountId}}, _set: $set) {
            returning {
              account_id
            }
          }
        }`,
        { AccountId: finAccId, set: updates }
      );

      if (updateData?.update_fins_account_t?.returning?.[0]) {
        alert("Account Updated Successfully");
      } else {
        throw new Error("Update failed");
      }
    } catch (err: any) {
      throw new Error(`Account Update failed: ${err.message}`);
    }
  };

  // Clears only form fields; keeps group/client so the account list stays visible and refreshes
  const resetFormOnly = async () => {
    setFinAccId(0);
    setFinIns("");
    setFinBr("");
    setAccType("");
    setAccNum("");
    setAcctEmail("");
    setStmtPwd("");
    setCvLoanType("");
    setVehicleNo("");
    setOdCcLimit("");
    setStmtEmailSub("");
    setSearchResults([]);
    setError(null);
    setEmailError(null);
    if (client) await fetchClientAccounts();
  };

  const handleReset = () => {
    setGroup("");
    setFinAccId(0);
    setClient("");
    setFinIns("");
    setFinBr("");
    setAccType("");
    setAccNum("");
    setAcctEmail("");
    setStmtPwd("");
    setCvLoanType("");
    setVehicleNo("");
    setOdCcLimit("");
    setStmtEmailSub("");
    setSearchResults([]);
    setClientAccounts([]);
    setError(null);
    setEmailError(null);
    alert("All fields have been cleared.");
  };

  // ===== Modal Functions =====
  const handleOpenBrModal = () => {
    if (!finIns) {
      setError("Please Select the Financial Institution First");
      return;
    }
    setShowBrModal(true);
  };

  const handleResetBrModal = () => {
    setIfscCode("");
    setBranchName("");
    setBranchAddr("");
    setIfscResult(null);
  };

  const handleCheckIfsc = async () => {
    if (!ifscCode || ifscCode.trim().length !== 11) {
      setError("IFSC Code must be 11 characters");
      return;
    }

    try {
      const res = await fetch(
        `/api/ifsc/${ifscCode.trim().toUpperCase()}`
      );
      const result = await res.json();
      if (result && result.IFSC === ifscCode.toUpperCase()) {
        setIfscResult(result);
        setBranchName(result.BRANCH);
        setBranchAddr(result.ADDRESS);
      } else {
        setError("IFSC Invalid, Please Check");
        setIfscResult(null);
        setBranchName("");
        setBranchAddr("");
      }
    } catch (err) {
      setError("Error checking IFSC");
      setIfscResult(null);
    }
  };

  const handleAddBranch = async () => {
    const userId = (session?.user as any)?.userId;
    if (!userId) { refreshSession(); setError("Session expired. Please try again."); return; }
    if (!ifscCode || !branchName) {
      setError("IFSC Code and Branch Name are required");
      return;
    }

    try {
      const obj = {
        ins_id: parseInt(finIns),
        ifsc_code: ifscCode.trim().toUpperCase(),
        branch_name: branchName,
        address: branchAddr,
        created_by: userId,
        last_updated_by: userId,
      };

      const data = await gql(
        `mutation MyMutation($objects: [fins_fin_ins_branch_t_insert_input!] = {}) {
          insert_fins_fin_ins_branch_t(
            objects: $objects,
            on_conflict: {
              constraint: ifsc_code_uq,
              update_columns: [branch_name, address, last_updated_by, last_updated_date]
            }
          ) {
            returning {
              ifsc_code
              branch_name
            }
          }
        }`,
        { objects: obj }
      );

      if (data.insert_fins_fin_ins_branch_t?.returning?.[0]) {
        alert(
          `Branch Details updated for ${data.insert_fins_fin_ins_branch_t.returning[0].ifsc_code}`
        );
        await fetchBranches();
        setShowBrModal(false);
        handleResetBrModal();
      } else {
        throw new Error("Branch insertion failed");
      }
    } catch (err: any) {
      setError(`Branch insertion failed: ${err.message}`);
    }
  };

  const handleConfirmContinue = async () => {
    setShowConfirmBox2(false);
    if (!session?.user) return;
    const userId = (session?.user as any)?.userId ?? -1;
    const warnObj = {
      ref_table:    "fins_account_t",
      collide_id:   confirmId,
      description:  confirmText2,
      collide_with: confirmId,
      approve_flag: false,
      created_by:   userId,
    };
    try {
      await gql(
        `mutation LogWarning($objects: [sysadmin_warninglog_insert_input!]!) {
          insert_sysadmin_warninglog(objects: $objects) { affected_rows }
        }`,

        {
          objects: [warnObj],
        }
      );
    } catch (err: any) {
      console.error("Warning log failed:", err.message);
    }
    if (finAccId > 0) {
      await handleUpdateAccount();
    } else {
      await handleCreateAccount();
    }
    await resetFormOnly();
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <PageHeader category="Finance" title="Financial Accounts" />

      {/* Content */}
      <div className="flex-1 p-5 space-y-4">

        {/* Account Form Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {/* Card Header */}
          <div className={`px-5 py-3 border-b flex items-center gap-2 ${finAccId > 0 ? "bg-amber-50 border-amber-100" : "bg-indigo-50 border-indigo-100"}`}>
            <span className={`w-2 h-2 rounded-full ${finAccId > 0 ? "bg-amber-400" : "bg-indigo-500"}`} />
            <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
              {finAccId > 0 ? `Editing Account: ${accNum}` : "Add / Find Account"}
            </h2>
          </div>

          {/* Error */}
          {error && (
            <div className="mx-5 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-600 text-xs font-semibold">{error}</p>
            </div>
          )}

          {/* Form */}
          <div className="p-5">
            <div className="grid grid-cols-3 gap-3">
              {/* Group */}
              <IField label="Group">
                <ISelect value={group} onChange={setGroup}
                  options={(lovData["Group"] || []).map((g: any) => ({ label: g.label, value: String(g.value) }))}
                />
              </IField>

              {/* Client */}
              <IField label="Client" required>
                <ISelect value={client} onChange={setClient} disabled={!group}
                  options={clients.map((c: any) => ({ label: c.legal_name, value: String(c.client_id) }))}
                />
              </IField>

              {/* Financial Institution */}
              <IField label="Financial Institution" required>
                <ISelect value={finIns} onChange={setFinIns}
                  options={finInsData.map((f: any) => ({ label: f.ins_name, value: String(f.ins_id) }))}
                />
              </IField>

              {/* Branch (if Bank) */}
              {showBranchSelect && (
                <IField label="Branch" required>
                  <div className="flex gap-1.5">
                    <div className="flex-1">
                      <ISelect value={finBr} onChange={setFinBr}
                        options={finBrData.map((b: any) => ({ label: b.branch_name, value: String(b.ins_branch_id) }))}
                      />
                    </div>
                    <button onClick={handleOpenBrModal}
                      className="px-2.5 py-1.5 text-xs font-bold bg-indigo-700 text-white rounded-lg hover:bg-indigo-800"
                      title="Add Branch"
                    >+</button>
                  </div>
                </IField>
              )}

              {/* Account Type */}
              <IField label="Account Type" required>
                <ISelect value={accType} onChange={setAccType}
                  options={(lovData["Account Type"] || []).map((a: any) => ({ label: a.label, value: String(a.value) }))}
                />
              </IField>

              {/* CV Loan Type (conditional) */}
              {showCvLoanType && (
                <IField label="CV Loan Type" required>
                  <ISelect value={cvLoanType} onChange={setCvLoanType}
                    options={(lovData["CV Loan"] || []).map((c: any) => ({ label: c.label, value: String(c.value) }))}
                  />
                </IField>
              )}

              {/* Account Number */}
              <IField label="Account Number" required>
                <IInput value={accNum} onChange={setAccNum} />
              </IField>

              {/* Vehicle No (conditional) */}
              {showVehicleNo && (
                <IField label="Vehicle No">
                  <IInput value={vehicleNo} onChange={setVehicleNo} />
                </IField>
              )}

              {/* OD/CC Limit (conditional) */}
              {showOdCcLimit && (
                <IField label="OD / CC Limit" required>
                  <IInput value={odCcLimit} onChange={setOdCcLimit} />
                </IField>
              )}

              {/* Statement Email (if Bank) */}
              {showStmtEmail && (
                <IField label="Statement Email" error={emailError ?? undefined}>
                  <IInput value={acctEmail} onChange={v => { setAcctEmail(v); if (emailError) setEmailError(null); }} type="email"
                    hasError={!!emailError}
                    onBlur={() => {
                      if (acctEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(acctEmail.trim())) {
                        setEmailError("Invalid email address");
                      } else {
                        setEmailError(null);
                      }
                    }}
                  />
                </IField>
              )}

              {/* Statement Password (if Bank) */}
              {showStmtEmail && (
                <IField label="Statement Password">
                  <IInput value={stmtPwd} onChange={setStmtPwd} type="password" />
                </IField>
              )}

              {/* Statement Email Subject (conditional) */}
              {showStmtEmailSub && (
                <IField label="Stmt Email Subject">
                  <IInput value={stmtEmailSub} onChange={setStmtEmailSub} />
                </IField>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2 mt-4 justify-end border-t border-slate-100 pt-4">
              <button onClick={handleReset}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Reset</button>
              <button onClick={handleFetchAccount} disabled={loading}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-50 disabled:opacity-50 min-w-[90px] flex items-center justify-center gap-1"
              >
                {loading ? <><SmallSpinner color="indigo" /><span>Search</span></> : <span>Search</span>}
              </button>
              <button onClick={handleGetInClick} disabled={loading}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50"
              >{loading ? "Saving..." : "Save Account"}</button>
            </div>
          </div>
        </div>

        {/* Client Accounts — auto-loaded when client is selected */}
        {client && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-indigo-100 bg-indigo-50 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Accounts&nbsp;—&nbsp;
                <span className="text-indigo-700">
                  {clients.find(c => String(c.client_id) === client)?.legal_name || "Client"}
                </span>
              </h2>
              {!clientAccountsLoading && (
                <span className="ml-1 px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded-full text-xs">
                  {clientAccounts.length}
                </span>
              )}
              <button onClick={fetchClientAccounts} title="Refresh"
                className="ml-auto text-slate-400 hover:text-indigo-600 text-xs"
              >↻ Refresh</button>
            </div>

            {clientAccountsLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
                  <p className="text-slate-500 text-xs">Loading accounts...</p>
                </div>
              </div>
            ) : clientAccounts.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-400 text-center">No accounts found for this client. Use the form above to add one.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-indigo-700 text-white">
                      <th className="px-4 py-2 text-left font-semibold">Account Number</th>
                      <th className="px-4 py-2 text-left font-semibold">Type</th>
                      <th className="px-4 py-2 text-left font-semibold">Institution</th>
                      <th className="px-4 py-2 text-left font-semibold">Branch</th>
                      <th className="px-4 py-2 text-left font-semibold">Statement Email</th>
                      <th className="px-4 py-2 text-left font-semibold">OD/CC Limit</th>
                      <th className="px-4 py-2 text-left font-semibold">Vehicle No</th>
                      <th className="px-4 py-2 text-center font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {clientAccounts.map((acc) => (
                      <tr key={acc.account_id}
                        className={`hover:bg-indigo-50 transition-colors ${finAccId === acc.account_id ? "bg-amber-50" : ""}`}
                      >
                        <td className="px-4 py-2 font-mono text-indigo-700 font-semibold">{acc.account_number}</td>
                        <td className="px-4 py-2 text-slate-700">{acc.lov_t?.value || "—"}</td>
                        <td className="px-4 py-2 text-slate-700">{acc.fin_ins_t?.ins_name || "—"}</td>
                        <td className="px-4 py-2 text-slate-500">{acc.fin_ins_branch_t?.branch_name || "—"}</td>
                        <td className="px-4 py-2 text-slate-500">{acc.acct_email || "—"}</td>
                        <td className="px-4 py-2 text-slate-500">{acc.od_cc_limit || "—"}</td>
                        <td className="px-4 py-2 text-slate-500">{acc.vehicle_id || "—"}</td>
                        <td className="px-4 py-2 text-center">
                          <button
                            onClick={() => {
                              setGroup(String(acc.client_t?.group_id || ""));
                              setClient(String(acc.client_id));
                              pendingFinBrRef.current = String(acc.ins_branch_id || "");
                              setFinIns(String(acc.ins_id));
                              setAccType(String(acc.account_type_id));
                              setAccNum(acc.account_number);
                              setAcctEmail(acc.acct_email || "");
                              setStmtPwd(acc.stmt_pwd || "");
                              setCvLoanType(String(acc.cv_loan_typ || ""));
                              setVehicleNo(acc.vehicle_id || "");
                              setOdCcLimit(acc.od_cc_limit || "");
                              setStmtEmailSub(acc.stmt_mail_sub || "");
                              setFinAccId(acc.account_id);
                              window.scrollTo(0, 0);
                            }}
                            className="px-3 py-1 rounded-lg bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800"
                          >Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Search Results (manual account number search) */}
        {searchResults.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-indigo-100 bg-indigo-50 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Search Results
                <span className="ml-2 px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded-full text-xs">{searchResults.length}</span>
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-indigo-700 text-white">
                    <th className="px-4 py-2 text-left font-semibold">Client</th>
                    <th className="px-4 py-2 text-left font-semibold">Institution</th>
                    <th className="px-4 py-2 text-left font-semibold">Branch</th>
                    <th className="px-4 py-2 text-left font-semibold">Account Number</th>
                    <th className="px-4 py-2 text-left font-semibold">Type</th>
                    <th className="px-4 py-2 text-left font-semibold">Email</th>
                    <th className="px-4 py-2 text-center font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {searchResults.map((result, idx) => (
                    <tr key={idx} className="hover:bg-indigo-50 transition-colors">
                      <td className="px-4 py-2 text-slate-700">{result.client_t?.legal_name || "—"}</td>
                      <td className="px-4 py-2 text-slate-700">{result.fin_ins_t?.ins_name || "—"}</td>
                      <td className="px-4 py-2 text-slate-700">{result.fin_ins_branch_t?.branch_name || "—"}</td>
                      <td className="px-4 py-2 font-mono text-indigo-700">{result.account_number}</td>
                      <td className="px-4 py-2 text-slate-700">{result.lov_t?.value || "—"}</td>
                      <td className="px-4 py-2 text-slate-500">{result.acct_email || "—"}</td>
                      <td className="px-4 py-2 text-center">
                        <button
                          onClick={() => {
                            setGroup(String(result.client_t?.group_id || ""));
                            setClient(String(result.client_id));
                            pendingFinBrRef.current = String(result.ins_branch_id || "");
                            setFinIns(String(result.ins_id));
                            setAccType(String(result.account_type_id));
                            setAccNum(result.account_number);
                            setAcctEmail(result.acct_email || "");
                            setStmtPwd(result.stmt_pwd || "");
                            setCvLoanType(String(result.cv_loan_typ || ""));
                            setVehicleNo(result.vehicle_id || "");
                            setOdCcLimit(result.od_cc_limit || "");
                            setStmtEmailSub(result.stmt_mail_sub || "");
                            setFinAccId(result.account_id);
                            window.scrollTo(0, 0);
                          }}
                          className="px-3 py-1 rounded-lg bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800"
                        >Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 text-xs text-slate-400 text-center py-2">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>

      {/* Branch Modal */}
      {showBrModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Add Branch</h3>
              <button onClick={() => { setShowBrModal(false); handleResetBrModal(); }}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold">✕</button>
            </div>
            <div className="p-5 space-y-3">
              <IField label="IFSC Code">
                <IInput value={ifscCode} onChange={setIfscCode}
                  onKeyDown={e => e.key === "Enter" && handleCheckIfsc()}
                />
              </IField>
              {ifscResult && (
                <>
                  <IField label="Branch Name">
                    <IInput value={branchName} onChange={setBranchName} />
                  </IField>
                  <IField label="Address">
                    <IInput value={branchAddr} onChange={setBranchAddr} />
                  </IField>
                </>
              )}
            </div>
            <div className="flex gap-2 px-5 pb-5 justify-end">
              <button onClick={() => { setShowBrModal(false); handleResetBrModal(); }}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Cancel</button>
              {!ifscResult ? (
                <button onClick={handleCheckIfsc}
                  className="px-5 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800"
                >Check IFSC</button>
              ) : (
                <button onClick={handleAddBranch}
                  className="px-5 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800"
                >Add Branch</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Warning Modal */}
      {showConfirmBox2 && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 bg-amber-50 border-b border-amber-100 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Duplicate Account Warning</h3>
              <button onClick={() => setShowConfirmBox2(false)}
                className="ml-auto text-slate-400 hover:text-slate-600 text-sm font-bold">✕</button>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-600 leading-relaxed">{confirmText2}</p>
              <p className="text-xs text-slate-500 mt-2">Do you still want to proceed?</p>
            </div>
            <div className="flex gap-2 px-5 pb-5 justify-end">
              <button onClick={() => setShowConfirmBox2(false)}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >No</button>
              <button onClick={handleConfirmContinue}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-white hover:bg-amber-600"
              >Yes, Proceed</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── IField ───────────────────────────────────────────────────────────────────
function IField({ label, required, error, children }: {
  label: string; required?: boolean; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className="text-red-500 text-xs">{error}</p>}
    </div>
  );
}

// ─── IInput ───────────────────────────────────────────────────────────────────
function IInput({ value, onChange, hasError, type = "text", disabled, placeholder, onKeyDown, onBlur }: {
  value: string; onChange: (v: string) => void; hasError?: boolean;
  type?: string; disabled?: boolean; placeholder?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      disabled={disabled}
      placeholder={placeholder}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className={`text-xs border rounded-lg px-2.5 py-1.5 w-full focus:outline-none focus:ring-2 focus:ring-indigo-400 transition
        ${disabled ? "bg-slate-50 text-slate-400 cursor-not-allowed" : "bg-white text-slate-800"}
        ${hasError ? "border-red-400" : "border-slate-200"}`}
    />
  );
}

// ─── ISelect ──────────────────────────────────────────────────────────────────
function ISelect({ value, onChange, options, hasError, disabled }: {
  value: string; onChange: (v: string) => void;
  options: Array<{ label: string; value: string }>;
  hasError?: boolean; disabled?: boolean;
}) {
  return (
    <SearchSelect value={value} options={options} onChange={onChange} hasError={hasError} disabled={disabled} />
  );
}
