const fs = require('fs');
let c = fs.readFileSync('app/client/client-management/page.tsx', 'utf8');

// ── KP Address tab – add "Address as per Aadhaar" toggle before Pincode row ──
// en-dash stored as â€" (U+00E2 U+20AC U+0093)
const dash = '\u00e2\u20ac\u201d';  // en-dash mojibake: U+00E2 U+20AC U+201D
const oldAddrStart = `{kpDialogTab === "address" && (\r\n                  <div className="space-y-4">\r\n                    {/* Pincode ${dash} top */}`;
const newAddrStart = `{kpDialogTab === "address" && (\r\n                  <div className="space-y-4">\r\n                    {/* Address as per Aadhaar toggle */}\r\n                    <div className="flex items-center gap-2">\r\n                      <input\r\n                        id="kpSameAdrs"\r\n                        type="checkbox"\r\n                        checked={kpSameAdrs}\r\n                        onChange={e => setKpSameAdrs(e.target.checked)}\r\n                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"\r\n                      />\r\n                      <label htmlFor="kpSameAdrs" className="text-xs font-medium text-slate-700 cursor-pointer select-none">\r\n                        Address as per Aadhaar\r\n                      </label>\r\n                    </div>\r\n                    {/* Pincode ${dash} top */}`;

console.log('Old found:', c.includes(oldAddrStart));
if (c.includes(oldAddrStart)) {
  c = c.replace(oldAddrStart, newAddrStart);
  console.log('KP address toggle added');
}

fs.writeFileSync('app/client/client-management/page.tsx', c, 'utf8');
console.log('Done.');
