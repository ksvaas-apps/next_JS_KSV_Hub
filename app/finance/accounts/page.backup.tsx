"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useLOV } from "@/app/hooks/useLOV";

// ─── GraphQL Helper ───────────────────────────────────────────────────────────
async function gql(query: string, variables?: Record<string, unknown>) {
  const res = await fetch("/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0]?.message || "GraphQL error");
  return json.data;
}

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

  // ===== UI State =====
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  // ===== Fetch Logos on Mount =====
  useEffect(() => {
    fetchLogos();
  }, []);

  const fetchLogos = async () => {
    try {
      const res = await fetch(`/api/files/list?bucket=common`);
      const data = await res.json();
      if (data.success) {
        const ksv = data.files.find((f: any) =>
          f.fileName.toLowerCase().includes("ksv")
        );
        const ca = data.files.find((f: any) =>
          f.fileName.toLowerCase().includes("ca")
        );
        if (ksv) setKsvLogo(ksv.url);
        if (ca) setCaLogo(ca.url);
      }
    } catch (err) {
      console.error("Logo fetch failed", err);
    }
  };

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
      setFinBr("");
    } catch (err) {
      console.error("Error fetching branches:", err);
      setFinBrData([]);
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
        { NormAcctNo: cleanAcctNo, FinAccId: finAccId > 0 ? finAccId : null }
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

      handleReset();
    } catch (err: any) {
      setError(err.message || "Error processing account");
      setLoading(false);
    }
  };

  const handleCreateAccount = async () => {
    const cleanAcctNo = normalizeAccount(accNum);
    const userId = 1; // TODO: get from session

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
      creation_date: new Date().toISOString(),
      last_updated_by: userId,
      last_updated_date: new Date().toISOString(),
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
        { objects: insertObj }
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
        setLoading(false);
        return;
      }

      updates.last_updated_by = 1;
      updates.last_updated_date = new Date().toISOString();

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
    setError(null);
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
        created_by: 1,
        last_updated_by: 1,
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
    if (finAccId > 0) {
      await handleUpdateAccount();
    } else {
      await handleCreateAccount();
    }
    handleReset();
  };

  return (
    <div className="min-h-screen bg-emerald-100">
      {/* Header */}
      <div className="bg-emerald-100 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200">
        <div>
          {ksvLogo && (
            <img src={ksvLogo} alt="KSV" className="h-10" />
          )}
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm text-indigo-900">
            Logged in as: <span className="font-semibold">{session?.user?.name || "User"}</span>
          </p>
          {caLogo && (
            <img src={caLogo} alt="CA" className="h-10" />
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto p-8 max-w-7xl">
        {/* Title */}
        <h2 className="text-3xl font-bold text-indigo-900 mb-8">
          Fin Account Management
        </h2>

        {/* Form Card */}
        <div className="bg-emerald-50 rounded-3xl shadow-md p-10 border-2 border-gray-200 mb-8">
          {/* Error Display */}
          {error && (
            <div className="mb-6 p-4 bg-red-100 border-2 border-red-500 rounded-lg">
              <p className="text-red-700 font-semibold">{error}</p>
            </div>
          )}

          {/* Form Grid */}
          <div className="grid grid-cols-2 gap-6 mb-8">
            {/* Group */}
            <FloatingSelect
              label="Group"
              value={group}
              options={(lovData["Group"] || []).map((g: any) => ({
                label: g.label,
                value: String(g.value),
              }))}
              onChange={setGroup}
            />

            {/* Client */}
            <FloatingSelect
              label="Client *"
              value={client}
              options={clients.map((c: any) => ({
                label: c.legal_name,
                value: String(c.client_id),
              }))}
              onChange={setClient}
              disabled={!group}
            />

            {/* Financial Institution */}
            <FloatingSelect
              label="Financial Institution *"
              value={finIns}
              options={finInsData.map((f: any) => ({
                label: f.ins_name,
                value: String(f.ins_id),
              }))}
              onChange={setFinIns}
            />

            {/* Branch (visible if Bank) */}
            {showBranchSelect && (
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <FloatingSelect
                    label="Branch"
                    value={finBr}
                    options={finBrData.map((b: any) => ({
                      label: b.branch_name,
                      value: String(b.ins_branch_id),
                    }))}
                    onChange={setFinBr}
                  />
                </div>
                <button
                  onClick={handleOpenBrModal}
                  className="px-4 py-3 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 text-sm font-medium"
                  title="Add Branch"
                >
                  +
                </button>
              </div>
            )}

            {/* Account Type */}
            <FloatingSelect
              label="Account Type *"
              value={accType}
              options={(lovData["Account Type"] || []).map((a: any) => ({
                label: a.label,
                value: String(a.value),
              }))}
              onChange={setAccType}
            />

            {/* CV Loan Type (conditional) */}
            {showCvLoanType && (
              <FloatingSelect
                label="CV Loan Type *"
                value={cvLoanType}
                options={(lovData["CV Loan"] || []).map((c: any) => ({
                  label: c.label,
                  value: String(c.value),
                }))}
                onChange={setCvLoanType}
              />
            )}

            {/* Account Number */}
            <FloatingInput
              label="Account Number *"
              value={accNum}
              onChange={setAccNum}
            />

            {/* Vehicle No (conditional) */}
            {showVehicleNo && (
              <FloatingInput
                label="Vehicle No"
                value={vehicleNo}
                onChange={setVehicleNo}
              />
            )}

            {/* OD/CC Limit (conditional) */}
            {showOdCcLimit && (
              <FloatingInput
                label="OD/CC Limit"
                value={odCcLimit}
                onChange={setOdCcLimit}
              />
            )}

            {/* Statement Email (visible if Bank) */}
            {showStmtEmail && (
              <FloatingInput
                label="Statement eMail"
                value={acctEmail}
                onChange={setAcctEmail}
                type="email"
              />
            )}

            {/* Statement Password (visible if Bank) */}
            {showStmtEmail && (
              <FloatingInput
                label="Statement Password"
                value={stmtPwd}
                onChange={setStmtPwd}
                type="password"
              />
            )}

            {/* Statement Email Subject (conditional) */}
            {showStmtEmailSub && (
              <FloatingInput
                label="Stmt eMail Sub"
                value={stmtEmailSub}
                onChange={setStmtEmailSub}
              />
            )}
          </div>

          {/* Buttons */}
          <div className="flex gap-4 justify-end">
            <button
              onClick={handleFetchAccount}
              disabled={loading}
              className="px-8 py-3 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 font-semibold"
            >
              {loading ? "Loading..." : "Search"}
            </button>
            <button
              onClick={handleGetInClick}
              disabled={loading}
              className="px-8 py-3 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 font-semibold"
            >
              {loading ? "Processing..." : "Get In"}
            </button>
            <button
              onClick={handleReset}
              className="px-8 py-3 rounded-lg bg-emerald-200 text-indigo-900 hover:bg-emerald-300 font-semibold"
            >
              Reset
            </button>
          </div>

          {/* Hidden Fields */}
          <input type="hidden" value={finAccId} />
          <input type="hidden" value={mode} />
          <input type="hidden" value={confirmId} />
          <input type="hidden" value={confirmText2} />
        </div>

        {/* Search Results Table */}
        {searchResults.length > 0 && (
          <div className="bg-emerald-50 rounded-3xl shadow-md p-10 border-2 border-gray-200 mb-8 overflow-x-auto">
            <h3 className="text-xl font-bold text-indigo-900 mb-6">
              Search Results ({searchResults.length})
            </h3>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-indigo-900 text-white">
                  <th className="px-4 py-3 text-left font-semibold border">Client</th>
                  <th className="px-4 py-3 text-left font-semibold border">Institution</th>
                  <th className="px-4 py-3 text-left font-semibold border">Branch</th>
                  <th className="px-4 py-3 text-left font-semibold border">Account Number</th>
                  <th className="px-4 py-3 text-left font-semibold border">Type</th>
                  <th className="px-4 py-3 text-left font-semibold border">Email</th>
                  <th className="px-4 py-3 text-center font-semibold border">Action</th>
                </tr>
              </thead>
              <tbody>
                {searchResults.map((result, idx) => (
                  <tr key={idx} className={idx % 2 === 0 ? "bg-white" : "bg-gray-50"}>
                    <td className="px-4 py-3 border text-indigo-900">
                      {result.client_t?.legal_name || "—"}
                    </td>
                    <td className="px-4 py-3 border text-indigo-900">
                      {result.fin_ins_t?.ins_name || "—"}
                    </td>
                    <td className="px-4 py-3 border text-indigo-900">
                      {result.fin_ins_branch_t?.branch_name || "—"}
                    </td>
                    <td className="px-4 py-3 border text-indigo-900">
                      {result.account_number}
                    </td>
                    <td className="px-4 py-3 border text-indigo-900">
                      {result.lov_t?.value || "—"}
                    </td>
                    <td className="px-4 py-3 border text-indigo-900 text-xs">
                      {result.acct_email || "—"}
                    </td>
                    <td className="px-4 py-3 border text-center">
                      <button
                        onClick={() => {
                          // Load into edit form
                          setGroup(String(result.client_t?.group_id || ""));
                          setClient(String(result.client_id));
                          setFinIns(String(result.ins_id));
                          setFinBr(String(result.ins_branch_id || ""));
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
                        className="px-4 py-1 rounded bg-indigo-900 text-white text-xs hover:bg-indigo-800"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Branch Modal */}
      {showBrModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-emerald-50 rounded-3xl shadow-2xl max-w-md w-full border-2 border-gray-200">
            <div className="bg-emerald-50 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200">
              <h2 className="text-xl font-bold text-indigo-900">Branch Details</h2>
              <button
                onClick={() => {
                  setShowBrModal(false);
                  handleResetBrModal();
                }}
                className="text-indigo-900 hover:bg-gray-300 p-1 rounded"
              >
                ✕
              </button>
            </div>

            <div className="p-8 space-y-6">
              <FloatingInput
                label="IFSC Code"
                value={ifscCode}
                onChange={setIfscCode}
              />

              {ifscResult && (
                <>
                  <FloatingInput
                    label="Branch Name"
                    value={branchName}
                    onChange={setBranchName}
                  />
                  <FloatingInput
                    label="Address"
                    value={branchAddr}
                    onChange={setBranchAddr}
                  />
                </>
              )}

              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => {
                    setShowBrModal(false);
                    handleResetBrModal();
                  }}
                  className="px-6 py-2 rounded-lg bg-gray-300 text-indigo-900 hover:bg-gray-400 font-semibold"
                >
                  Cancel
                </button>
                {!ifscResult ? (
                  <button
                    onClick={handleCheckIfsc}
                    className="px-6 py-2 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 font-semibold"
                  >
                    Check IFSC
                  </button>
                ) : (
                  <button
                    onClick={handleAddBranch}
                    className="px-6 py-2 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 font-semibold"
                  >
                    Add Branch
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Box 2 (Warning) */}
      {showConfirmBox2 && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-emerald-50 rounded-3xl shadow-2xl max-w-md w-full border-2 border-gray-200">
            <div className="bg-emerald-50 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200">
              <h2 className="text-xl font-bold text-indigo-900">Warning</h2>
              <button
                onClick={() => setShowConfirmBox2(false)}
                className="text-indigo-900 hover:bg-gray-300 p-1 rounded"
              >
                ✕
              </button>
            </div>

            <div className="p-8 space-y-6">
              <p className="text-indigo-900 text-sm">{confirmText2}</p>
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => setShowConfirmBox2(false)}
                  className="px-6 py-2 rounded-lg bg-gray-300 text-indigo-900 hover:bg-gray-400 font-semibold"
                >
                  No
                </button>
                <button
                  onClick={handleConfirmContinue}
                  className="px-6 py-2 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 font-semibold"
                >
                  Yes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-emerald-100 text-center py-4 text-sm mt-12">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>
    </div>
  );
}

// ─── FloatingInput ────────────────────────────────────────────────────────────
function FloatingInput({
  label,
  value,
  onChange,
  type = "text",
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  disabled?: boolean;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();

  return (
    <div className="relative">
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder=" "
        disabled={disabled}
        className={`peer w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition
          ${disabled ? "bg-gray-50 cursor-not-allowed opacity-70" : ""}
          border-gray-300 focus:ring-indigo-400`}
      />
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm transition-all
        peer-placeholder-shown:top-4 peer-placeholder-shown:text-base peer-focus:top-2 peer-focus:text-sm">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
    </div>
  );
}

// ─── FloatingSelect ───────────────────────────────────────────────────────────
function FloatingSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: Array<{ label: string; value: string }>;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();

  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition appearance-none
          ${disabled ? "bg-gray-50 cursor-not-allowed opacity-70" : ""}
          border-gray-300 focus:ring-indigo-400`}
      >
        <option value="" />
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm pointer-events-none">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
    </div>
  );
}
