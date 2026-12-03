// Builds the client against fake backend URLs, generates test files, then runs every browser test.
// Backend responses (Supabase REST, the Express API, Stripe pages) are mocked inside each test, so no network
// or credentials are needed. Needs: Node 20+, Python 3 (builds the sample EPUB) and a Chromium that Playwright can launch.
const { execFileSync, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const here = __dirname
const work = path.join(here, '.work')
fs.rmSync(work, { recursive: true, force: true })
fs.mkdirSync(work, { recursive: true })

console.log('> building the client with test URLs')
execFileSync('npx', ['vite', 'build', '--outDir', path.join(work, 'dist'), '--emptyOutDir'], {
  cwd: path.join(here, '..', 'client'),
  stdio: 'inherit',
  env: { ...process.env, VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_ANON_KEY: 'anon-test', VITE_API_URL: 'http://api.test' },
})

console.log('> generating sample files')
execFileSync('python3', [path.join(here, 'fixtures', 'mkepub.py')], { cwd: work, stdio: 'inherit' })
;(async () => {
  const { chromium } = require('playwright')
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const pages = Array.from({ length: 6 }, (_, i) => `<div style="page-break-after:always;font:28px Georgia"><h1>PDF TEST PAGE ${i + 1}</h1><p>Body text for page ${i + 1}. ${'Reading is fun. '.repeat(30)}</p></div>`).join('')
  await page.setContent(`<html><body>${pages}</body></html>`)
  await page.pdf({ path: path.join(work, 'book.pdf'), format: 'A5' })
  await browser.close()
  // 51 MB file (valid PDF header, then padding) to test the 50 MB upload limit.
  fs.writeFileSync(path.join(work, 'big.pdf'), Buffer.concat([fs.readFileSync(path.join(work, 'book.pdf')), Buffer.alloc(51 * 1024 * 1024)]))

  let failed = 0
  for (const t of ['reader', 'author', 'admin', 'billing', 'recovery', 'mobilenav']) {
    console.log(`\n> ${t}.e2e.js`)
    const r = spawnSync('node', [path.join(here, 'tests', `${t}.e2e.js`)], { stdio: 'inherit', env: { ...process.env, E2E_DIR: work } })
    if (r.status !== 0) failed++
  }
  console.log(failed ? `\n${failed} browser test file(s) FAILED` : '\nAll browser tests passed')
  process.exit(failed ? 1 : 0)
})()
