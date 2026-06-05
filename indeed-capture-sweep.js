/**
 * indeed-capture-sweep.js
 *
 * Standalone automated sweep of se.indeed.com — runs a visible browser
 * window you can watch, sweeps all security/beredskap queries for
 * Stockholm + Uppsala, and saves results to a JSON snapshot file.
 *
 * Usage:
 *   node indeed-capture-sweep.js
 *   node indeed-capture-sweep.js --out indeed-browser-jobs-vscode-total.json
 *   node indeed-capture-sweep.js --pages 2 --out my-capture.json
 *
 * The browser window will open automatically. Do NOT close it until
 * the script prints "✅ Done". If a CAPTCHA appears, solve it in the
 * browser and the script will continue automatically.
 */

'use strict';

const fs   = require('fs');
const path = require('path');

// ─── CONFIG ───────────────────────────────────────────────────────────────────

const OUTPUT_FILE   = getArg('--out', 'indeed-browser-jobs-vscode-total.json');
const PAGES_PER_Q   = Math.min(Math.max(1, Number(getArg('--pages', '1'))), 5);
const HUMAN_MIN_MS  = 1800;   // min delay between navigations
const HUMAN_MAX_MS  = 4200;   // max delay between navigations
const SCROLL_MS     = 800;    // wait after human-scroll
const NAV_TIMEOUT   = 45_000;

// ─── QUERIES ──────────────────────────────────────────────────────────────────
// Mirrors ALL_QUERY_TERMS from job-search.js (CORE + ANALYSIS + OPERATIONAL)

const QUERIES = [
  // Core role titles
  'säkerhetsskyddsspecialist',
  'säkerhetsskyddshandläggare',
  'säkerhetssamordnare',
  'säkerhetsanalytiker',
  'säkerhetsspecialist',
  'beredskapssamordnare',
  'säkerhetsskyddskoordinator',
  'säkerhetsskyddsrådgivare',

  // Legislation & frameworks
  'säkerhetsskyddslagen (2018:585)',
  'säkerhetsskyddsanalys',
  'säkerhetsskyddsplan',
  'säkerhetsprövning',
  'säkerhetsbedömning',
  'riskanalys',
  'riskbedömning',
  'skyddsvärdeanalys',
  'hotbildsanalys',
  'sårbarhetsbedömning',
  'säkerhetsskyddsåtgärder',
  'kontinuitetshantering',
  'verksamhetsskydd',
  'systematiskt säkerhetsarbete',
  'förbättringsarbete',
  'processutveckling',
  'styrdokument',
  'policyutveckling',
  'projektledning',
  'implementering av säkerhetssystem',
  'nationell utrullning',

  // Operational keywords
  'fysisk säkerhet',
  'tillträdesskydd',
  'behörighetskontroll',
  'passersystem',
  'cctv',
  'övervakningssystem',
  'inpasseringskontroll',
  'krishantering',
  'incidenthantering',
  'larmchef',
  'operativ koordinering',
  'civil beredskap',
  'totalförsvar',
  'civilt försvar',
  'beredskapssamordnare',
  'personsäkerhet',
  'personalsäkerhet',
  'informationssäkerhet',
  'signalskydd',
  'sua',
  'registerkontroll',
];

// Deduplicate while preserving order
const UNIQUE_QUERIES = [...new Set(QUERIES.map(q => q.toLowerCase().trim()).filter(Boolean))];

const LOCATIONS = ['Stockholm', 'Uppsala'];

// ─── STEALTH ARGS ─────────────────────────────────────────────────────────────

const STEALTH_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

const STEALTH_ARGS = [
  '--disable-dev-shm-usage',
  '--disable-infobars',
  '--disable-features=IsolateOrigins,site-per-process',
  '--lang=sv-SE',
  '--no-first-run',
  '--no-default-browser-check',
];

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function getArg(flag, defaultVal = '') {
  const argv = process.argv.slice(2);
  const inlineIdx = argv.findIndex(a => a.startsWith(flag + '='));
  if (inlineIdx !== -1) return argv[inlineIdx].slice(flag.length + 1);
  const idx = argv.indexOf(flag);
  if (idx !== -1 && argv[idx + 1]) return argv[idx + 1];
  return defaultVal;
}

function humanDelay() {
  const ms = HUMAN_MIN_MS + Math.floor(Math.random() * (HUMAN_MAX_MS - HUMAN_MIN_MS));
  return new Promise(r => setTimeout(r, ms));
}

function extractJk(url) {
  const m = String(url || '').match(/[?&]jk=([a-f0-9]+)/i);
  return m ? m[1] : null;
}

function normalizeIndeedUrl(raw) {
  try {
    if (!raw) return '';
    const href = String(raw).trim();
    if (href.startsWith('http')) return href.split('?')[0] + '?' + new URL(href).searchParams.get('jk')
      ? `https://se.indeed.com/viewjob?jk=${new URL(href).searchParams.get('jk')}`
      : href;
    if (href.startsWith('/')) return `https://se.indeed.com${href}`;
    return href;
  } catch {
    return String(raw || '').trim();
  }
}

function readSnapshot(filePath) {
  try {
    const resolved = path.resolve(process.cwd(), filePath);
    if (!fs.existsSync(resolved)) return [];
    return JSON.parse(fs.readFileSync(resolved, 'utf8')) || [];
  } catch {
    return [];
  }
}

function writeSnapshot(filePath, rows) {
  const resolved = path.resolve(process.cwd(), filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(rows, null, 2) + '\n', 'utf8');
}

function mergeRows(existing, incoming) {
  const seen = new Set();
  const out = [];

  for (const row of [...existing, ...incoming]) {
    const jk = extractJk(row?.url || '');
    const key = jk || String(row?.url || '').replace(/[^a-z0-9]/gi, '').slice(-30);
    if (!key || seen.has(key)) continue;
    if (!row?.title || !row?.url) continue;
    seen.add(key);
    out.push(row);
  }

  return out;
}

// ─── DOM EXTRACTOR (runs inside browser page) ─────────────────────────────────
// Extracts job cards from the current Indeed SERP page.

function extractJobCardsFromDOM() {
  const results = [];

  // Strategy 1: data-jk anchors (most reliable selector across Indeed markup versions)
  const anchors = Array.from(document.querySelectorAll('a[data-jk]'));
  for (const a of anchors) {
    const jk = a.getAttribute('data-jk');
    if (!jk) continue;

    // Walk up to find the card container
    let card = a.closest('[class*="job_seen_beacon"], [class*="resultContent"], [class*="tapItem"], [class*="slider_container"]');
    if (!card) card = a.parentElement;

    const title =
      (card.querySelector('[aria-label]') || {}).getAttribute?.('aria-label')
      || (card.querySelector('h2 a span[title], h2 span[title]') || {}).textContent
      || (card.querySelector('h2') || {}).textContent
      || a.textContent
      || '';

    const companyEl = card.querySelector('[data-testid="company-name"], .companyName, [class*="companyName"]');
    const company = (companyEl && companyEl.textContent.trim()) || 'Okänt';

    const locationEl = card.querySelector('[data-testid="text-location"], .companyLocation, [class*="companyLocation"]');
    const location = (locationEl && locationEl.textContent.trim()) || '';

    const dateEl = card.querySelector('[data-testid="myJobsStateDate"], .date, [class*="date"]');
    const dateLabel = (dateEl && dateEl.textContent.trim()) || '';

    const descEl = card.querySelector('.job-snippet, [class*="job-snippet"]');
    const description = (descEl && descEl.textContent.trim()) || '';

    const url = `https://se.indeed.com/viewjob?jk=${jk}`;

    results.push({ title: title.trim(), company, location, dateLabel, url, description });
  }

  // Strategy 2 fallback — if no data-jk anchors found, find viewjob links
  if (results.length === 0) {
    const links = Array.from(document.querySelectorAll('a[href*="viewjob"], a[href*="/rc/clk?jk="]'));
    for (const a of links) {
      const href = a.getAttribute('href') || '';
      const jkMatch = href.match(/jk=([a-f0-9]+)/i);
      if (!jkMatch) continue;
      const jk = jkMatch[1];

      let card = a.closest('div[class], article[class], li[class]') || a.parentElement;
      const title = a.getAttribute('aria-label') || a.textContent.trim() || '';
      if (!title) continue;

      const url = `https://se.indeed.com/viewjob?jk=${jk}`;
      results.push({ title, company: 'Okänt', location: '', dateLabel: '', url, description: '' });
    }
  }

  return results;
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function main() {
  let playwright;
  try {
    playwright = require('playwright');
  } catch {
    console.error('❌ Playwright is not installed. Run: npm install playwright');
    process.exit(1);
  }

  const profileDir = path.resolve(process.cwd(), '.playwright-indeed-profile');
  if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });

  console.log('\n🔍 Indeed Capture Sweep — se.indeed.com');
  console.log(`   Queries : ${UNIQUE_QUERIES.length}`);
  console.log(`   Locations: ${LOCATIONS.join(', ')}`);
  console.log(`   Pages/query: ${PAGES_PER_Q}`);
  console.log(`   Output: ${OUTPUT_FILE}`);
  console.log(`   Profile: ${profileDir}`);
  console.log('');
  console.log('   ⚠ Keep the browser window open until "✅ Done" appears below.\n');

  let context;

  // Try Edge first, fall back to bundled Chromium
  const launchAttempts = [
    { label: 'Edge (msedge)', channel: 'msedge' },
    { label: 'Chrome', channel: 'chrome' },
    { label: 'bundled Chromium', channel: undefined },
  ];

  for (const attempt of launchAttempts) {
    try {
      context = await playwright.chromium.launchPersistentContext(profileDir, {
        headless: false,
        channel: attempt.channel,
        locale: 'sv-SE',
        timezoneId: 'Europe/Stockholm',
        viewport: { width: 1440, height: 960 },
        args: STEALTH_ARGS,
        userAgent: STEALTH_UA,
        extraHTTPHeaders: { 'Accept-Language': 'sv-SE,sv;q=0.9,en-US;q=0.8,en;q=0.7' },
      });
      console.log(`  • Browser: ${attempt.label}`);
      break;
    } catch (err) {
      console.warn(`  ⚠ ${attempt.label} failed: ${err.message}`);
    }
  }

  if (!context) {
    console.error('❌ Could not launch any browser. Run: npx playwright install chromium');
    process.exit(1);
  }

  // Anti-detection init script
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['sv-SE', 'sv', 'en-US', 'en'] });
    if (!window.chrome) Object.defineProperty(window, 'chrome', { value: { runtime: {} }, writable: true });
  });

  const pages = typeof context.pages === 'function' ? context.pages() : [];
  const page = pages.length ? pages[0] : await context.newPage();

  const isClosed = (err) => /target page.*closed|page closed|context closed|browser.*closed/i.test(String(err?.message || err || ''));
  const isChallenge = (html) => /security check|verify you are a human|just a moment|captcha|cf-chl|ray id/i.test(String(html || ''));
  const isLoginGate = (url, html) =>
    /secure\.indeed\.com\/auth/.test(String(url || ''))
    || /visa fler .* sida|skapa ett konto eller logga in/i.test(String(html || ''));

  const capturedRows = [];
  const seen = new Set();
  let sessionClosedEarly = false;
  let totalQueries = UNIQUE_QUERIES.length * LOCATIONS.length;
  let done = 0;

  // ── Warm-up ────────────────────────────────────────────────────────────────
  console.log('  • Warm-up: navigating to se.indeed.com...');
  await humanDelay();
  try {
    await page.goto('https://se.indeed.com/?r=us', { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    const warmHtml = await page.content().catch(() => '');
    if (isChallenge(warmHtml)) {
      console.log('  ⚠ CAPTCHA detected on homepage. Solve it in the browser window, then press Enter here...');
      await waitForEnter();
    }
  } catch (err) {
    if (isClosed(err)) {
      console.error('❌ Browser was closed during warm-up. Please keep the window open.');
      await cleanup(context);
      process.exit(1);
    }
    console.warn(`  ⚠ Warm-up navigate failed: ${err.message} — continuing anyway`);
  }

  // ── Query sweep ───────────────────────────────────────────────────────────
  outer:
  for (const query of UNIQUE_QUERIES) {
    for (const location of LOCATIONS) {
      if (sessionClosedEarly) break outer;

      done++;
      const params = new URLSearchParams({ q: query, l: location, sort: 'date', start: '0' });

      for (let pg = 0; pg < PAGES_PER_Q; pg++) {
        if (sessionClosedEarly) break;
        params.set('start', String(pg * 10));
        const url = `https://se.indeed.com/jobs?${params.toString()}`;

        console.log(`  [${done}/${totalQueries}] "${query}" | ${location} | p${pg + 1}`);
        await humanDelay();

        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
        } catch (err) {
          if (isClosed(err)) { sessionClosedEarly = true; console.warn('  ⚠ Browser closed.'); break; }
          console.warn(`  ⚠ Navigate failed: ${err.message}`);
          continue;
        }

        // Human scroll to trigger lazy loading
        try {
          await page.evaluate(() => window.scrollBy(0, 400 + Math.floor(Math.random() * 300)));
          await new Promise(r => setTimeout(r, SCROLL_MS));
        } catch { /* ignore */ }

        let html = '';
        try { html = await page.content(); } catch (err) {
          if (isClosed(err)) { sessionClosedEarly = true; break; }
          continue;
        }

        const currentUrl = typeof page.url === 'function' ? page.url() : url;

        if (isLoginGate(currentUrl, html)) {
          console.log('  ⚠ Login gate — log in to Indeed in the browser window, then press Enter here...');
          await waitForEnter();
          try {
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
            html = await page.content();
          } catch (err) {
            if (isClosed(err)) { sessionClosedEarly = true; break; }
            continue;
          }
        }

        if (isChallenge(html)) {
          console.log('  ⚠ CAPTCHA detected — solve it in the browser window, then press Enter here...');
          await waitForEnter();
          try {
            await page.reload({ waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
            html = await page.content();
            if (isChallenge(html)) { console.warn('  ⚠ CAPTCHA still active, skipping page.'); continue; }
          } catch (err) {
            if (isClosed(err)) { sessionClosedEarly = true; break; }
            continue;
          }
        }

        // Extract job cards via DOM
        let cards = [];
        try {
          cards = await page.evaluate(extractJobCardsFromDOM);
        } catch (err) {
          if (isClosed(err)) { sessionClosedEarly = true; break; }
          console.warn(`  ⚠ DOM extract error: ${err.message}`);
          continue;
        }

        let added = 0;
        for (const card of cards) {
          const jk = extractJk(card?.url || '');
          const key = jk || String(card?.url || '').replace(/[^a-z0-9]/gi, '').slice(-30);
          if (!key || seen.has(key)) continue;
          if (!card.title || !card.url) continue;
          seen.add(key);
          capturedRows.push({ ...card, title: card.title.trim() });
          added++;
        }

        console.log(`    ↳ ${added} new (page total: ${cards.length})`);
      }
    }
  }

  // ── Merge & save ──────────────────────────────────────────────────────────
  const existing = readSnapshot(OUTPUT_FILE);
  const merged = mergeRows(existing, capturedRows);
  writeSnapshot(OUTPUT_FILE, merged);

  await cleanup(context);

  console.log(`\n✅ Done — captured ${capturedRows.length} new rows, ${merged.length} total in ${OUTPUT_FILE}`);
  if (sessionClosedEarly) {
    console.warn('  ⚠ Run ended early (browser closed). Re-run to continue capturing.');
  }
}

async function cleanup(context) {
  try { await context.close(); } catch { /* already closed */ }
}

function waitForEnter() {
  const readline = require('readline');
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('  → Press Enter to continue...\n', () => { rl.close(); resolve(); });
  });
}

main().catch(err => {
  console.error('❌ Unhandled error:', err.message || err);
  process.exit(1);
});
