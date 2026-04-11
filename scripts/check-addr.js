const c = require('fs').readFileSync('app/client/client-management/page.tsx', 'utf8');
const i = c.indexOf('kpDialogTab === "address"');
console.log('Found at:', i);
if (i >= 0) {
  const snippet = c.substring(i - 5, i + 300);
  console.log(JSON.stringify(snippet));
}
