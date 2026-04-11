const fs = require('fs');
let c = fs.readFileSync('app/client/client-management/page.tsx', 'utf8');

// Use {kpDialog && as the anchor
const anchor = '\r\n      {kpDialog && (() => {';
const i = c.indexOf(anchor);
console.log('kpDialog anchor at:', i);

if (i >= 0) {
  const modal = `\r\n\r\n      {/* Notice Attachment Viewer */}\r\n` +
    `      {noticeAttViewer && (\r\n` +
    `        <Dialog onClose={() => setNoticeAttViewer(null)}>\r\n` +
    `          <DialogHeader title="Notice Attachments" onClose={() => setNoticeAttViewer(null)} />\r\n` +
    `          <div className="p-4 space-y-2">\r\n` +
    `            {noticeAttViewer.atts.length === 0 ? (\r\n` +
    `              <p className="text-xs text-slate-500">No attachments found.</p>\r\n` +
    `            ) : (\r\n` +
    `              noticeAttViewer.atts.map(att => (\r\n` +
    `                <a\r\n` +
    `                  key={att.attachment_id}\r\n` +
    `                  href={\`/api/files/download?key=\${encodeURIComponent(att.attach_path)}&bucket=\${encodeURIComponent(att.attach_bkt)}\`}\r\n` +
    `                  target="_blank" rel="noopener noreferrer"\r\n` +
    `                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100 transition">\r\n` +
    `                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">\r\n` +
    `                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828L18 9.828M7 17H5a2 2 0 01-2-2V5a2 2 0 012-2h10a2 2 0 012 2v2" />\r\n` +
    `                  </svg>\r\n` +
    `                  {att.attach_path.split("/").pop() || "Document"}\r\n` +
    `                </a>\r\n` +
    `              ))\r\n` +
    `            )}\r\n` +
    `          </div>\r\n` +
    `          <div className="px-4 pb-4 flex justify-end">\r\n` +
    `            <button\r\n` +
    `              type="button"\r\n` +
    `              onClick={() => setNoticeAttViewer(null)}\r\n` +
    `              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">\r\n` +
    `              Close\r\n` +
    `            </button>\r\n` +
    `          </div>\r\n` +
    `        </Dialog>\r\n` +
    `      )}`;
  
  c = c.substring(0, i) + modal + c.substring(i);
  console.log('Modal inserted at', i);
} else {
  console.log('ERROR: anchor not found');
}

fs.writeFileSync('app/client/client-management/page.tsx', c, 'utf8');
console.log('Done.');
