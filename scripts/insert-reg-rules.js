const fs = require('fs');
let t = fs.readFileSync('d:/OneDrive - KSVCA/IT Development/Next Js/ksv-app/app/client/client-management/page.tsx', 'utf8');

const inserted = [
  '',
  '// --- Registration number format rules ---',
  "const REG_NO_RULES: { keywords: string[]; hint: string; pattern: RegExp }[] = [",
  "  { keywords: ['pan'],                  hint: '5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)',  pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/ },",
  "  { keywords: ['tan'],                  hint: '4 letters + 5 digits + 1 letter (e.g. ABCD12345E)',  pattern: /^[A-Z]{4}[0-9]{5}[A-Z]$/ },",
  "  { keywords: ['gst', 'gstin'],         hint: '15 chars - e.g. 22AAAAA0000A1Z5',                    pattern: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/ },",
  "  { keywords: ['cin'],                  hint: '21 chars - e.g. U12345AB2000PLC123456',              pattern: /^[UL][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/ },",
  "  { keywords: ['llpin'],                hint: 'e.g. AAA-0000',                                      pattern: /^[A-Z]{2,3}-[0-9]{4,6}$/ },",
  "  { keywords: ['aadhaar', 'aadhar'],    hint: '12 digits',                                          pattern: /^[0-9]{12}$/ },",
  "  { keywords: ['udyam'],                hint: 'e.g. UDYAM-XX-00-0000000',                           pattern: /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/ },",
  "  { keywords: ['import export', 'iec'], hint: '10 digits',                                          pattern: /^[0-9]{10}$/ },",
  "];",
  "function getRegNoRule(typeLabel: string): { hint: string; pattern: RegExp } | null {",
  "  const l = typeLabel.toLowerCase();",
  "  for (const rule of REG_NO_RULES) {",
  "    if (rule.keywords.some(k => l.includes(k))) return { hint: rule.hint, pattern: rule.pattern };",
  "  }",
  "  return null;",
  "}",
  '',
].join('\n');

const marker = 'async function checkDuplicateFileHash(';
const idx = t.indexOf(marker);
if (idx === -1) { console.error('marker not found'); process.exit(1); }
t = t.slice(0, idx) + inserted + t.slice(idx);
fs.writeFileSync('d:/OneDrive - KSVCA/IT Development/Next Js/ksv-app/app/client/client-management/page.tsx', t, 'utf8');
console.log('Inserted at index', idx, '- done');
