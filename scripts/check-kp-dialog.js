const fs = require('fs');
let c = fs.readFileSync('app/client/client-management/page.tsx', 'utf8');

// Find the "Key Person Dialog" comment line to use as anchor
const i = c.indexOf('Key Person Dialog');
console.log('Comment at:', i);
const snippet = c.substring(i - 30, i + 50);
console.log('Snippet:', JSON.stringify(snippet));
