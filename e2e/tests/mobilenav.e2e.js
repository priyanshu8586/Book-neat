// Phone navigation: logged-in visitors have no 3-line button; the site links live in the account menu instead.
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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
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
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)

;(async () => {
  const server = await serve(5196)
  const browser = await chromium.launch()
  const B = 'http://localhost:5196'

  // Logged in, phone width
  {
    const ctx = await newContext(browser, { passwordUpdates: 0 })
    await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)) } catch {} }, SESSION)
    const page = await ctx.newPage()
    await page.goto(B + '/')
    const avatar = page.getByRole('button', { name: 'Account menu' })
    await avatar.waitFor()
    check('logged in (phone): the 3-line button is gone', (await page.getByRole('button', { name: /Open menu|Close menu/ }).count()) === 0)
    await avatar.click()
    const menu = page.getByRole('menu')
    await menu.waitFor()
    const names = ['Home', 'Explore', 'Categories', 'Free', 'Premium', 'Authors', 'About', 'Contact', 'Dashboard', 'Notifications', 'Account', 'Subscription', 'Log out']
    const missing = []
    for (const n of names) if ((await menu.getByRole('menuitem', { name: n, exact: true }).count()) !== 1) missing.push(n)
    check('logged in (phone): avatar menu holds all site pages and account links', missing.length === 0, missing.join())
    check('logged in (phone): no sideways scrolling with the menu open', !(await overflow(page)))
    await page.waitForTimeout(700) // let the fade-in finish
    await page.screenshot({ path: path.join(DIR, 'mobile-menu-loggedin.png') })
    await menu.getByRole('menuitem', { name: 'Explore', exact: true }).click()
    await page.waitForURL('**/explore')
    check('choosing a page in the menu opens it', page.url().endsWith('/explore'))
    check('the menu closes after choosing', (await page.getByRole('menu').count()) === 0)
    await ctx.close()
  }

  // Desktop width, logged in: top links stay, menu has no duplicate "Browse" block visible
  {
    const ctx = await newContext(browser, { passwordUpdates: 0 })
    await ctx.addInitScript((s) => { try { localStorage.setItem('sb-supabase-auth-token', JSON.stringify(s)) } catch {} }, SESSION)
    const page = await ctx.newPage()
    await page.setViewportSize({ width: 1200, height: 800 })
    await page.goto(B + '/')
    await page.getByRole('button', { name: 'Account menu' }).click()
    check('desktop: the "Browse" block is hidden (top bar already has the links)', !(await page.getByText('Browse', { exact: true }).isVisible()))
    await ctx.close()
  }

  // Logged out, phone width: the 3-line button stays and works
  {
    const ctx = await newContext(browser, { passwordUpdates: 0 })
    const page = await ctx.newPage()
    await page.goto(B + '/')
    const burger = page.getByRole('button', { name: 'Open menu' })
    await burger.waitFor()
    check('logged out (phone): the 3-line button is shown, no avatar', (await page.getByRole('button', { name: 'Account menu' }).count()) === 0)
    await burger.click()
    const nav = page.locator('#mobile-menu')
    await nav.waitFor()
    check('logged out (phone): menu has the site pages plus Log in and Sign up', (await nav.getByRole('link', { name: 'Explore' }).count()) === 1 && (await nav.getByRole('link', { name: 'Log in' }).count()) === 1 && (await nav.getByRole('link', { name: 'Sign up' }).count()) === 1)
    await page.waitForTimeout(700)
    await page.screenshot({ path: path.join(DIR, 'mobile-menu-loggedout.png') })
    await ctx.close()
  }

  await browser.close()
  server.close()
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
