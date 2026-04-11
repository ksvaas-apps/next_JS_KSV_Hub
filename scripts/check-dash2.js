const fs = require('fs');
const c = fs.readFileSync('app/client/client-management/page.tsx', 'utf8');
const i = c.indexOf('Pincode \u00e2');  // â€" starts with â (U+00E2)
const snippet = c.substring(i, i + 30);
console.log('Snippet:', JSON.stringify(snippet));
const codes = [...snippet].map(x => x.codePointAt(0).toString(16).padStart(4,'0'));
console.log('Codepoints:', codes.join(' '));

// double check the full block string
const j = c.indexOf('kpDialogTab === "address"');
console.log('Block:', JSON.stringify(c.substring(j, j + 200)));
