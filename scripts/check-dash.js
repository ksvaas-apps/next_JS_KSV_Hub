const fs = require('fs');
const c = fs.readFileSync('app/client/client-management/page.tsx', 'utf8');
const i = c.indexOf('Pincode ');
const snippet = c.substring(i, i + 20);
console.log('Snippet:', JSON.stringify(snippet));
const codes = [...snippet].map(x => x.codePointAt(0).toString(16).padStart(4,'0'));
console.log('Codepoints:', codes.join(' '));
