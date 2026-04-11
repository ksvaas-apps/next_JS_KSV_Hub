const fs = require('fs');
let t = fs.readFileSync('d:/OneDrive - KSVCA/IT Development/Next Js/ksv-app/app/client/client-management/page.tsx', 'utf8');

// ── 1. ADD FileCheckState type near top of component state ──────────────────
// Insert after the regProofFile state line
const REG_PROOF_STATE = "  const [regProofFile, setRegProofFile]         = useState<File | null>(null);";
const REG_PROOF_REPLACEMENT = `  const [regProofFile, setRegProofFile]         = useState<File | null>(null);

  // Per-file hash check state: null = no file, 'checking' = in progress, result object = done
  type FileCheckState = { ok: boolean; hash: string | null; err?: string } | 'checking' | null;
  const [regFileCheck,     setRegFileCheck]     = useState<FileCheckState>(null);
  const [noticeFileCheck,  setNoticeFileCheck]  = useState<FileCheckState>(null);
  const [kpPhotoCheck,     setKpPhotoCheck]     = useState<FileCheckState>(null);
  const [kpPanCheck,       setKpPanCheck]       = useState<FileCheckState>(null);
  const [kpAadhaarCheck,   setKpAadhaarCheck]   = useState<FileCheckState>(null);
  const [kpAddrCheck,      setKpAddrCheck]      = useState<FileCheckState>(null);`;

if (!t.includes(REG_PROOF_STATE)) { console.error('REG_PROOF_STATE marker not found'); process.exit(1); }
t = t.replace(REG_PROOF_STATE, REG_PROOF_REPLACEMENT);
console.log('Step 1 done');

// ── 2. RESET check states when dialogs open ──────────────────────────────────
// (a) KP new: includes setKpExistingAttachments([])
const KP_NEW_RESET = `    setKpUploadMsg(""); setKpExistingAttachments([]); resetKpOtpState();`;
const KP_NEW_RESET_REPLACEMENT = `    setKpPhotoCheck(null); setKpPanCheck(null); setKpAadhaarCheck(null); setKpAddrCheck(null);
    setKpUploadMsg(""); setKpExistingAttachments([]); resetKpOtpState();`;
if (!t.includes(KP_NEW_RESET)) { console.error('KP_NEW_RESET marker not found'); process.exit(1); }
t = t.replace(KP_NEW_RESET, KP_NEW_RESET_REPLACEMENT);

// (b) KP edit: does NOT include setKpExistingAttachments
const KP_EDIT_RESET = `    setKpUploadMsg(""); resetKpOtpState();`;
const KP_EDIT_RESET_REPLACEMENT = `    setKpPhotoCheck(null); setKpPanCheck(null); setKpAadhaarCheck(null); setKpAddrCheck(null);
    setKpUploadMsg(""); resetKpOtpState();`;
if (!t.includes(KP_EDIT_RESET)) { console.error('KP_EDIT_RESET marker not found'); process.exit(1); }
t = t.replace(KP_EDIT_RESET, KP_EDIT_RESET_REPLACEMENT);

// (c) Notice new/edit: setNoticeFile(null)
const NOTICE_RESET = `    setNoticeFile(null); setNoticeSaveErr(null); setNoticeDialog(true);`;
// This appears twice (new and edit), replace both
t = t.replaceAll(NOTICE_RESET, `    setNoticeFile(null); setNoticeFileCheck(null); setNoticeSaveErr(null); setNoticeDialog(true);`);

// (d) Reg new/edit: setRegProofFile(null)
const REG_RESET = `    setRegProofFile(null); setRegSaveErr(null); setRegDialog(true);`;
// Appears twice, replace both
t = t.replaceAll(REG_RESET, `    setRegProofFile(null); setRegFileCheck(null); setRegSaveErr(null); setRegDialog(true);`);

console.log('Step 2 done');

// ── 3. ADD async check helper right before the component uses it ─────────────
// Insert a runFileCheck helper just before handleNoticeSave
const NOTICE_SAVE_MARKER = `  const handleNoticeSave = async () => {`;
const RUN_FILE_CHECK_FN = `  // Trigger hash+dup check immediately on file selection
  const runFileCheck = async (
    file: File | null,
    refTable: string,
    setter: (s: FileCheckState) => void,
  ) => {
    if (!file) { setter(null); return; }
    setter('checking');
    const result = await checkDuplicateFileHash(file, refTable);
    setter(result);
  };

  const handleNoticeSave = async () => {`;
if (!t.includes(NOTICE_SAVE_MARKER)) { console.error('NOTICE_SAVE_MARKER not found'); process.exit(1); }
t = t.replace(NOTICE_SAVE_MARKER, RUN_FILE_CHECK_FN);
console.log('Step 3 done');

// ── 4. REPLACE notice hash check with pre-computed hash ──────────────────────
const OLD_NOTICE_HASH = '// Hash all notice file uploads; only block duplicates on new notices';
if (!t.includes(OLD_NOTICE_HASH)) { console.error('OLD_NOTICE_HASH marker not found'); process.exit(1); }
// Find the whole block and replace up to setNoticeSaving
const noticeHashStart = t.indexOf('    // Hash all notice file uploads');
const noticeHashEnd = t.indexOf('    setNoticeSaving(true)', noticeHashStart);
if (noticeHashStart === -1 || noticeHashEnd === -1) { console.error('Notice hash block bounds not found'); process.exit(1); }
t = t.slice(0, noticeHashStart) +
  '    // Use pre-computed hash from file-select check\n' +
  '    const _noticeCheck = noticeFileCheck;\n' +
  '    const noticeFileHash: string | null = (typeof _noticeCheck === \'object\' && _noticeCheck !== null) ? _noticeCheck.hash : null;\n' +
  '    ' +
  t.slice(noticeHashEnd);
console.log('Step 4 done');

// ── 5. REPLACE reg hash check with pre-computed hash ─────────────────────────
const regHashMarker = '      // Hash check (Python API validates duplicates across all reg_typ_t records)';
const regHashStart = t.indexOf(regHashMarker);
if (regHashStart === -1) { console.error('reg hash marker not found'); process.exit(1); }
const regHashEnd = t.indexOf('\n      const obj = {', regHashStart);
if (regHashEnd === -1) { console.error('reg hash end not found'); process.exit(1); }
t = t.slice(0, regHashStart) +
  '      // Use pre-computed hash from file-select check\n' +
  "      const _regCheck = regFileCheck;\n" +
  "      const regProofHash: string | null = (typeof _regCheck === 'object' && _regCheck !== null) ? _regCheck.hash : null;" +
  t.slice(regHashEnd);
console.log('Step 5 done');

// ── 6. REPLACE KP hash checks with pre-computed hashes ───────────────────────
const kpHashStart = t.indexOf('if (kpPhotoFile) {\r\n        const hr = await checkDuplicate');
if (kpHashStart === -1) { console.error('KP hash start not found'); process.exit(1); }
// Find end: after the last kpAddrProofFile block, look for the next `\n\n` or contact section
const kpHashEndMarker = '      if (kpAddAsContact) {';
const kpHashEnd = t.indexOf(kpHashEndMarker, kpHashStart);
if (kpHashEnd === -1) { console.error('KP hash end not found'); process.exit(1); }
const newKpUploads =
  "      // Use pre-computed hashes from file-select checks\n" +
  "      const _getHash = (s: FileCheckState) => (typeof s === 'object' && s !== null) ? s.hash : null;\n" +
  '      if (kpPhotoFile) {\n' +
  '        setKpUploadMsg("Uploading photo\u2026"); await uploadKpFile(kpPhotoFile, "Photo", _getHash(kpPhotoCheck));\n' +
  '      }\n' +
  '      if (kpPanDocFile) {\n' +
  '        setKpUploadMsg("Uploading PAN document\u2026"); await uploadKpFile(kpPanDocFile, "PAN", _getHash(kpPanCheck));\n' +
  '      }\n' +
  '      if (kpAadhaarDocFile) {\n' +
  '        setKpUploadMsg("Uploading Aadhaar document\u2026"); await uploadKpFile(kpAadhaarDocFile, "Aadhar", _getHash(kpAadhaarCheck));\n' +
  '      }\n' +
  '      if (kpAddrProofFile) {\n' +
  '        setKpUploadMsg("Uploading address proof\u2026"); await uploadKpFile(kpAddrProofFile, "AddressProof", _getHash(kpAddrCheck));\n' +
  '      }\n\n' +
  '      ';
t = t.slice(0, kpHashStart) + newKpUploads + t.slice(kpHashEnd);
console.log('Step 6 done');

// KpFileInput is the last function in the file
const kpFiStart = t.indexOf('function KpFileInput({');
if (kpFiStart === -1) { console.error('KpFileInput not found'); process.exit(1); }
// It ends at end of file — replace from kpFiStart to EOF
const newKpFileInput = `type FileCheckState = { ok: boolean; hash: string | null; err?: string } | 'checking' | null;
function KpFileInput({
  label, hint, file, checkState, onChange,
}: { label: string; hint: string; file: File | null; checkState?: FileCheckState; onChange: (f: File | null) => void }) {
  const isChecking = checkState === 'checking';
  const isDup = typeof checkState === 'object' && checkState !== null && !checkState.ok;
  return (
    <div>
      <p className="text-xs font-bold text-slate-600 uppercase tracking-wide mb-1.5">{label}</p>
      <div className={\`flex items-center gap-3 rounded-xl border px-4 py-3 transition
        \${isDup ? "border-red-300 bg-red-50" : file ? "border-indigo-200 bg-indigo-50" : "border-slate-200 bg-slate-50"}\`}>
        <div className={\`w-8 h-8 rounded-lg flex items-center justify-center shrink-0
          \${isDup ? "bg-red-100" : file ? "bg-indigo-100" : "bg-slate-200"}\`}>
          {isChecking ? (
            <span className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin block" />
          ) : (
            <svg className={\`w-4 h-4 \${isDup ? "text-red-500" : file ? "text-indigo-600" : "text-slate-400"}\`} fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
            </svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          {file ? (
            <p className={\`text-xs font-semibold truncate \${isDup ? "text-red-600" : "text-indigo-700"}\`}>{file.name}</p>
          ) : (
            <p className="text-xs text-slate-400">{hint}</p>
          )}
          {isChecking && <p className="text-[10px] text-indigo-500 mt-0.5">Checking for duplicates\u2026</p>}
          {isDup && <p className="text-[10px] text-red-500 mt-0.5">\u26a0 {(checkState as any).err ?? "Duplicate file detected"}</p>}
          {!isChecking && !isDup && <p className="text-[10px] text-slate-400 mt-0.5">PDF, JPG, PNG \u2013 max 10 MB</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="cursor-pointer text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition">
            {file ? "Change" : "Upload"}
            <input type="file" accept=".pdf,image/*" className="hidden"
              onChange={e => onChange(e.target.files?.[0] ?? null)} />
          </label>
          {file && (
            <button onClick={() => onChange(null)} className="text-xs text-red-400 hover:text-red-600 transition">
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
`;
t = t.slice(0, kpFiStart) + newKpFileInput;
console.log('Step 7 done');

fs.writeFileSync('d:/OneDrive - KSVCA/IT Development/Next Js/ksv-app/app/client/client-management/page.tsx', t, 'utf8');
console.log('All steps complete');
