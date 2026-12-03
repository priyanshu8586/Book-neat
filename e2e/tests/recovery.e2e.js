// Password-reset link safety: opening the emailed link must NOT count as a normal login until a new password is set.
const { chromium } = require('playwright')
const fs = require('fs'), path = require('path'), http = require('http')
const DIR = process.env.E2E_DIR || __dirname
const ME = '11111111-1111-4111-8111-111111111111'
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const USER = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'reader@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, aud: 'authenticated', exp: 4102444800 })}.sig`
const SESSION = { access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, user: USER }
const LINK = `#access_token=${TOKEN}&refresh_token=r&expires_in=3600&token_type=bearer&type=recovery`

function serve(port) {
  const root = path.join(DIR, 'dist')
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html')
      res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' })
      fs.createReadStream(f).pipe(res)
    })
    s.listen(port, () => resolve(s))
  })
}

async function newContext(browser, state) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } })
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
  await ctx.route('http://supabase.test/**', async (route) => {
    const req = route.request(), url = new URL(req.url())
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const j = (s, b) => route.fulfill({ status: s, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(b) })
    if (url.pathname === '/auth/v1/user') {
      if (req.method() === 'PUT') { state.passwordUpdates++; return j(200, USER) }
      return j(200, USER)
    }
    if (url.pathname === '/auth/v1/token') return j(200, SESSION)
    if (url.pathname.endsWith('/profiles')) return j(200, { id: ME, full_name: 'Reader One', avatar_url: null, role: 'reader', status: 'active' })
    return j(200, [])
  })
  await ctx.route('http://api.test/**', (r) => r.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: '{}' }))
  return ctx
}

let pass = 0, fail = 0
const check = (n, c, x = '') => { c ? (pass++, console.log('ok  ', n)) : (fail++, console.log('FAIL', n, x)) }
const accountMenu = (p) => p.getByRole('button', { name: 'Account menu' })

;(async () => {
  const server = await serve(5197)
  const browser = await chromium.launch()
  const B = 'http://localhost:5197'

  // A. Opening the link
  {
    const state = { passwordUpdates: 0 }
    const ctx = await newContext(browser, state)
    const page = await ctx.newPage()
    await page.goto(B + '/reset-password' + LINK)
    await page.getByRole('heading', { name: 'Choose a new password' }).waitFor()
    check('reset link: the "Choose a new password" form opens', true)
    check('reset link: the site does NOT show the account menu (not treated as logged in)', (await accountMenu(page).count()) === 0)
    check('reset link: "Log in" is shown in the navbar', (await page.getByRole('link', { name: 'Log in' }).count()) >= 1)

    // B. Trying to skip the form, in the same tab and in another tab
    await page.goto(B + '/dashboard')
    await page.waitForURL('**/login')
    check('skipping the form: /dashboard sends them to the login page', page.url().endsWith('/login'))
    const tab2 = await ctx.newPage()
    await tab2.goto(B + '/account')
    await tab2.waitForURL('**/login')
    check('another tab: /account also sends them to login', tab2.url().endsWith('/login'))
    check('another tab: no account menu', (await accountMenu(tab2).count()) === 0)
    await tab2.close()

    // C. Coming back to the form later still works, and a short password is rejected
    await page.goto(B + '/reset-password')
    await page.getByRole('heading', { name: 'Choose a new password' }).waitFor()
    check('coming back to /reset-password still shows the form (link not lost)', true)
    await page.getByLabel('New password', { exact: true }).fill('abc')
    await page.getByLabel('Confirm new password').fill('abc')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.getByText(/At least 8 characters|at least 8/i).first().waitFor()
    check('short password is rejected and nothing is sent', state.passwordUpdates === 0)

    // D. Setting the new password ends recovery and signs them in
    await page.getByLabel('New password', { exact: true }).fill('newpass123')
    await page.getByLabel('Confirm new password').fill('newpass123')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.waitForURL('**/account')
    await accountMenu(page).waitFor()
    check('new password saved once, then they land on /account signed in', state.passwordUpdates === 1)
    await page.goto(B + '/dashboard')
    await accountMenu(page).waitFor()
    check('after setting the password, /dashboard works normally', page.url().endsWith('/dashboard'))
    await ctx.close()
  }

  // E. Link never opened: /reset-password says the link is invalid
  {
    const ctx = await newContext(browser, { passwordUpdates: 0 })
    const page = await ctx.newPage()
    await page.goto(B + '/reset-password')
    await page.getByText(/invalid or has expired/).waitFor()
    check('no reset link: "Link expired" message', true)
    await ctx.close()
  }

  // F. Half-used link, then a normal password login ends the recovery state
  {
    const state = { passwordUpdates: 0 }
    const ctx = await newContext(browser, state)
    await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)); localStorage.setItem('booknest.recovery', '1') } catch {} }, SESSION)
    const page = await ctx.newPage()
    await page.goto(B + '/login')
    await page.getByLabel('Email').fill('reader@example.com')
    await page.getByLabel('Password', { exact: true }).fill('realpass123')
    await page.getByRole('button', { name: /Log in/ }).last().click()
    await page.waitForURL('**/dashboard')
    await accountMenu(page).waitFor()
    check('normal password login ends a half-used reset link', true)
    const flag = await page.evaluate(() => localStorage.getItem('booknest.recovery'))
    check('the recovery flag is cleared after login', flag === null)
    await ctx.close()
  }

  await browser.close()
  server.close()
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
