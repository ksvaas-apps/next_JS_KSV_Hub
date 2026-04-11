const fs = require('fs');
let c = fs.readFileSync('app/client/client-management/page.tsx', 'utf8');

// ── 1. KP file upload hash checks ──────────────────────────────────────────
// The file has mojibake ellipsis: â€¦ = U+00E2 U+20AC U+00A6
const ell = '\u00e2\u20ac\u00a6';
const oldUpload = [
  `      if (kpPhotoFile)     { setKpUploadMsg("Uploading photo${ell}");           await uploadKpFile(kpPhotoFile,     "Photo");       }`,
  `      if (kpPanDocFile)    { setKpUploadMsg("Uploading PAN document${ell}");    await uploadKpFile(kpPanDocFile,    "PAN");          }`,
  `      if (kpAadhaarDocFile){ setKpUploadMsg("Uploading Aadhaar document${ell}"); await uploadKpFile(kpAadhaarDocFile,"Aadhar");       }`,
  `      if (kpAddrProofFile) { setKpUploadMsg("Uploading address proof${ell}");   await uploadKpFile(kpAddrProofFile, "AddressProof"); }`,
].join('\r\n');

const newUpload = [
  `      if (kpPhotoFile) {`,
  `        const hr = await checkDuplicateFileHash(kpPhotoFile);`,
  `        if (!hr.ok) throw new Error(\`Photo has \${hr.str}\`);`,
  `        setKpUploadMsg("Uploading photo\u2026"); await uploadKpFile(kpPhotoFile, "Photo");`,
  `      }`,
  `      if (kpPanDocFile) {`,
  `        const hr = await checkDuplicateFileHash(kpPanDocFile);`,
  `        if (!hr.ok) throw new Error(\`PAN Card has \${hr.str}\`);`,
  `        setKpUploadMsg("Uploading PAN document\u2026"); await uploadKpFile(kpPanDocFile, "PAN");`,
  `      }`,
  `      if (kpAadhaarDocFile) {`,
  `        const hr = await checkDuplicateFileHash(kpAadhaarDocFile);`,
  `        if (!hr.ok) throw new Error(\`Aadhaar has \${hr.str}\`);`,
  `        setKpUploadMsg("Uploading Aadhaar document\u2026"); await uploadKpFile(kpAadhaarDocFile, "Aadhar");`,
  `      }`,
  `      if (kpAddrProofFile) {`,
  `        const hr = await checkDuplicateFileHash(kpAddrProofFile);`,
  `        if (!hr.ok) throw new Error(\`Address Proof has \${hr.str}\`);`,
  `        setKpUploadMsg("Uploading address proof\u2026"); await uploadKpFile(kpAddrProofFile, "AddressProof");`,
  `      }`,
].join('\r\n');

console.log('Upload old found:', c.includes(oldUpload));
if (c.includes(oldUpload)) {
  c = c.replace(oldUpload, newUpload);
  console.log('Upload replaced OK');
}

// ── 2. Registration cross-client dup check ─────────────────────────────────
// en dash is stored as â€" = U+00E2 U+20AC U+0093? Let's find actual chars
const idx = c.indexOf('same reg_no with active_flag');
const enDash = idx >= 0 ? c[idx - 3] + c[idx - 2] + c[idx - 1] : null;
console.log('En-dash chars:', enDash ? [...enDash].map(x => x.codePointAt(0).toString(16)).join(' ') : 'not found');

// find the whole old dup check block
const dupStart = c.indexOf('      // Duplicate check');
const dupEnd = c.indexOf('if (dups.length > 0) throw new Error("An active registration with this number already exists");');
console.log('Dup block start:', dupStart, 'end:', dupEnd);
if (dupStart >= 0 && dupEnd >= 0) {
  const endOfLine = c.indexOf('\n', dupEnd) + 1;
  const oldDup = c.substring(dupStart, endOfLine);
  console.log('Old dup block:', JSON.stringify(oldDup.substring(0, 120)));

  const newDup = `      // Cross-client duplicate check \u2013 same reg_no with active_flag = true\r\n` +
    `      const dupData = await gql(\`\r\n` +
    `        query($rno: String!) {\r\n` +
    `          party_reg_typ_t(where: { reg_no: { _eq: $rno }, active_flag: { _eq: true } }) {\r\n` +
    `            reg_typ_id\r\n` +
    `            client_t { legal_name lov_t { value } }\r\n` +
    `          }\r\n` +
    `        }\r\n` +
    `      \`, { rno: regForm.reg_no.trim().toUpperCase() });\r\n` +
    `      const dups = (dupData.party_reg_typ_t ?? []).filter((d: any) => d.reg_typ_id !== editingRegId);\r\n` +
    `      if (dups.length > 0) {\r\n` +
    `        const d = dups[0];\r\n` +
    `        const regTypeLabel = label(lovRegType, regForm.reg_type_lov_id);\r\n` +
    `        const regNo = regForm.reg_no.trim().toUpperCase();\r\n` +
    `        const cName = d.client_t?.legal_name ?? "another client";\r\n` +
    `        const grp = d.client_t?.lov_t?.value;\r\n` +
    `        throw new Error(\`\${regTypeLabel} \${regNo} is already registered for \${cName}\${grp ? \` of \${grp} group\` : ""}.\`);\r\n` +
    `      }\r\n`;

  c = c.substring(0, dupStart) + newDup + c.substring(endOfLine);
  console.log('Dup check replaced OK');
}

fs.writeFileSync('app/client/client-management/page.tsx', c, 'utf8');
console.log('File written.');
