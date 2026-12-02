// Serves the test build with the SAME security headers as production (client/vercel.json), so a Content-Security-Policy
// that blocks the PDF worker, the EPUB iframe, fonts, images or API calls shows up as a failing browser test.
// Only the fake test hosts are added to connect-src / img-src.
const fs = require('node:fs')
const path = require('node:path')
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'client', 'vercel.json'), 'utf8'))
const all = cfg.headers.find((h) => h.source === '/(.*)').headers
const out = {}
for (const { key, value } of all) {
  out[key.toLowerCase()] =
    key === 'Content-Security-Policy'
      ? value
          .replace('connect-src', 'connect-src http://supabase.test http://api.test http://files.test')
          .replace('img-src', 'img-src http://supabase.test')
      : value
}
module.exports = out
