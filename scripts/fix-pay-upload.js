const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '../app/client/requirements/page.tsx');
let content = fs.readFileSync(file, 'utf8');
const nl = '\r\n'; // file uses CRLF

// Fix 1: savePayment loan upload - remove pre-check, call attachPost directly
// Use regex to match the block regardless of exact emoji encoding
const fix1Regex = /([ \t]*\/\/ Upload repayment schedule linked to fins_account_t\r?\n[ \t]*if \(payFile && loanAccountId\) \{\r?\n[ \t]*try \{)[\s\S]*?(\} catch \{ toast\("Repayment schedule upload failed", "warning"\); \}\r?\n[ \t]*\})/;
const fix1Match = content.match(fix1Regex);
if (fix1Match) {
  const indent8 = '        ';
  const indent10 = '          ';
  const indent12 = '            ';
  const replacement = 
    indent8 + '// Upload repayment schedule linked to fins_account_t\r\n' +
    indent8 + 'if (payFile && loanAccountId) {\r\n' +
    indent10 + 'try {\r\n' +
    indent12 + 'const fd = new FormData();\r\n' +
    indent12 + 'fd.append("file", payFile);\r\n' +
    indent12 + 'fd.append("ref_table", "account_t");\r\n' +
    indent12 + 'fd.append("ref_id", String(loanAccountId));\r\n' +
    indent12 + 'fd.append("attachment_type", "Repayment Schedule");\r\n' +
    indent12 + 'const r = await attachPost(fd);\r\n' +
    indent12 + 'if (!r.ok) toast(r.error || "Repayment schedule upload failed", "warning");\r\n' +
    indent10 + '} catch { toast("Repayment schedule upload failed", "warning"); }\r\n' +
    indent8 + '}';
  content = content.replace(fix1Regex, replacement);
  console.log('Fix 1 applied (savePayment loan upload)');
} else {
  console.log('Fix 1 regex NOT matched');
}

// Fix 2: saveBankAcc upload - remove pre-check, call attachPost directly
const fix2Regex = /([ \t]*if \(panelMode === "All" && bankAccRepayFile\) \{\r?\n[ \t]*try \{)[\s\S]*?(\} catch \{ toast\("Repayment schedule upload failed", "warning"\); \}\r?\n[ \t]*\})/;
const fix2Match = content.match(fix2Regex);
if (fix2Match) {
  const indent6 = '      ';
  const indent8 = '        ';
  const indent10 = '          ';
  const replacement =
    indent6 + 'if (panelMode === "All" && bankAccRepayFile) {\r\n' +
    indent8 + 'try {\r\n' +
    indent10 + 'const fd = new FormData();\r\n' +
    indent10 + 'fd.append("file", bankAccRepayFile);\r\n' +
    indent10 + 'fd.append("ref_id", String(savedAccountId));\r\n' +
    indent10 + 'fd.append("ref_table", "account_t");\r\n' +
    indent10 + 'fd.append("attachment_type", "Repayment Schedule");\r\n' +
    indent10 + 'fd.append("bucket", "master-docs");\r\n' +
    indent10 + 'const upRes = await attachPost(fd);\r\n' +
    indent10 + 'if (!upRes.ok) toast(upRes.error || "Repayment schedule upload failed", "warning");\r\n' +
    indent8 + '} catch { toast("Repayment schedule upload failed", "warning"); }\r\n' +
    indent6 + '}';
  content = content.replace(fix2Regex, replacement);
  console.log('Fix 2 applied (saveBankAcc upload)');
} else {
  console.log('Fix 2 regex NOT matched');
}

// Fix 3: Remove payFileChecking from label text
content = content.replace(
  /\{payFileChecking \? "[^"]*" : payFile \? `[^`]+` : "Select File"\}/,
  '{payFile ? `\uD83D\uDCCE ${payFile.name.slice(0, 20)}\u2026` : "Select File"}'
);
console.log('Fix 3 applied (label text)');

// Fix 4: Remove payFileAccDetails UI panel (comment + conditional block)
const panelRegex = /\r?\n[ \t]*\{\/\* Duplicate file[^*]*\*\/\}\r?\n[ \t]*\{payFileAccDetails && \([\s\S]*?\)\}\r?\n/;
if (panelRegex.test(content)) {
  content = content.replace(panelRegex, '\r\n');
  console.log('Fix 4 applied (removed payFileAccDetails panel)');
} else {
  console.log('Fix 4 regex NOT matched');
}

// Fix 5: Remove payFileChecking and payFileAccDetails state declarations
content = content.replace(
  /\r?\n  const \[payFileAccDetails, setPayFileAccDetails\] = useState<PayFileAccDetails \| null>\(null\);\r?\n  const \[payFileChecking, setPayFileChecking\] = useState\(false\);/,
  ''
);
console.log('Fix 5 applied (remove states)');

fs.writeFileSync(file, content, 'utf8');
console.log('Done.');
