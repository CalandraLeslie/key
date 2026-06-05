// ─── LINKEDIN PUBLIC JOB SEARCH ─────────────────────────────────────────────
// Fetches publicly visible LinkedIn job ads — the same results you get when
// you search on LinkedIn without being logged in (or via Google).
// Uses the public /jobs/search endpoint which returns full HTML without auth.

async function fetchLinkedInPublicJobs({ queryDefs }) {
  const jobs = [];
  const limited = (queryDefs || []).slice(0, 15);
  const locations = ['Stockholms län', 'Uppsala län'];

  const tasks = [];
  for (const q of limited) {
    for (const loc of locations) {
      tasks.push(async () => {
        try {
          const term = encodeURIComponent((q.query || q.title || '').trim());
          const locEnc = encodeURIComponent(loc);
          // Public LinkedIn job search — no login required, same as Google-indexed pages
          const url = `https://www.linkedin.com/jobs/search?keywords=${term}&location=${locEnc}&f_TPR=r2592000&position=1&pageNum=0`;
          const html = await fetchTextUrl(url);
          if (!html || /authwall|sign.in|log.in|captcha/i.test(html.slice(0, 3000))) return [];

          const found = [];

          // Parse job cards from the public search results page
          // LinkedIn's public HTML uses <li class="result-card job-result-card ...">
          const cardRe = /<(?:li|div)[^>]*class="[^"]*(?:result-card|job-search-card)[^"]*"[\s\S]*?<\/(?:li|div)>/gi;
          let cardMatch;
          while ((cardMatch = cardRe.exec(html)) !== null) {
            const card = cardMatch[0];

            const hrefM = card.match(/href="(https:\/\/(?:www|[a-z]{2})\.linkedin\.com\/jobs\/view\/[^"?#]+[^"]*)"/i);
            if (!hrefM) continue;
            const jobUrl = hrefM[1].split('?')[0]; // strip tracking params

            const titleM = card.match(/<h3[^>]*class="[^"]*base-search-card__title[^"]*"[^>]*>\s*([\s\S]*?)\s*<\/h3>/i)
              || card.match(/<span[^>]*class="[^"]*screen-reader-text[^"]*"[^>]*>\s*([\s\S]*?)\s*<\/span>/i);
            const title = titleM ? titleM[1].replace(/<[^>]+>/g, '').trim() : '';
            if (!title) continue;

            const companyM = card.match(/<h4[^>]*class="[^"]*base-search-card__subtitle[^"]*"[\s\S]*?<a[^>]*>([^<]+)<\/a>/i)
              || card.match(/<a[^>]*class="[^"]*hidden-nested-link[^"]*"[^>]*>([^<]+)<\/a>/i);
            const company = companyM ? companyM[1].trim() : 'Okänt';

            const locM = card.match(/<span[^>]*class="[^"]*job-search-card__location[^"]*"[^>]*>([^<]+)<\/span>/i);
            const location = locM ? locM[1].trim() : loc;

            const dateM = card.match(/<time[^>]*datetime="([^"]+)"/i);
            const posted = dateM ? new Date(dateM[1]) : null;

            const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-24);
            const textForMatching = `${title} ${company} ${location}`;
            const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);

            found.push({
              id: `linkedin:${idSlug}`,
              title,
              company,
              location,
              posted: posted && !isNaN(posted.getTime()) ? posted : null,
              url: jobUrl,
              description: '',
              matchedQueries,
              source: 'LinkedIn',
            });
          }
          return found;
        } catch {
          return [];
        }
      });
    }
  }

  const results = await pLimit(2, tasks);
  const allJobs = results.filter(Array.isArray).flat();

  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── LEDIGAJOBB.SE ─────────────────────────────────────────────────────────────

async function fetchLedigaJobbJobs({ queryDefs }) {
  // Basic HTML scraping for ledigajobb.se
  const jobs = [];
  const limited = (queryDefs || []).slice(0, 10); // Limit for safety
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://ledigajobb.se/jobb-sok?what=${term}&where=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      // Parse job cards (simplified, may need tuning)
      const cardPattern = /<div[^>]*class="job-card"[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?<div[^>]*class="company"[^>]*>([^<]*)<\/div>[\s\S]*?<div[^>]*class="location"[^>]*>([^<]*)<\/div>/gi;
      let m;
      while ((m = cardPattern.exec(html)) !== null) {
        const jobUrl = m[1].startsWith('http') ? m[1] : `https://ledigajobb.se${m[1]}`;
        const title = m[2].trim();
        const company = (m[3] || 'Okänt').trim();
        const location = (m[4] || 'Sverige').trim();
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        const textForMatching = `${title} ${company} ${location}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
        jobs.push({
          id: `ledigajobb:${idSlug}`,
          title,
          company,
          location,
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries,
          source: 'LedigaJobb',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });
  const results = await pLimit(2, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}
// ─── JOOBLE.ORG ─────────────────────────────────────────────────────────────

async function fetchJoobleJobs({ queryDefs }) {
  // Basic HTML scraping for jooble.org
  const jobs = [];
  const limited = (queryDefs || []).slice(0, 10); // Limit for safety
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://se.jooble.org/SearchResult?ukw=${term}&rgns=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      // Parse job cards (simplified, may need tuning)
      const cardPattern = /<article[^>]*class="[^"]*vacancy-item[^"]*"[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?<span[^>]*class="[^"]*vacancy-item-company[^"]*"[^>]*>([^<]*)<\/span>[\s\S]*?<span[^>]*class="[^"]*vacancy-item-location[^"]*"[^>]*>([^<]*)<\/span>/gi;
      let m;
      while ((m = cardPattern.exec(html)) !== null) {
        const jobUrl = m[1].startsWith('http') ? m[1] : `https://se.jooble.org${m[1]}`;
        const title = m[2].trim();
        const company = (m[3] || 'Okänt').trim();
        const location = (m[4] || 'Sverige').trim();
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        const textForMatching = `${title} ${company} ${location}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
        jobs.push({
          id: `jooble:${idSlug}`,
          title,
          company,
          location,
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries,
          source: 'Jooble',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });
  const results = await pLimit(2, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}
// ─── VAKANSER.SE ─────────────────────────────────────────────────────────────

async function fetchVakanserJobs({ queryDefs }) {
  // Basic HTML scraping for vakanser.se
  const jobs = [];
  const limited = (queryDefs || []).slice(0, 10); // Limit for safety
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://vakanser.se/jobbsok/?q=${term}&l=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      // Parse job cards (simplified, may need tuning)
      const cardPattern = /<div[^>]*class="job-list-item"[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?<div[^>]*class="company"[^>]*>([^<]*)<\/div>[\s\S]*?<div[^>]*class="location"[^>]*>([^<]*)<\/div>/gi;
      let m;
      while ((m = cardPattern.exec(html)) !== null) {
        const jobUrl = m[1].startsWith('http') ? m[1] : `https://vakanser.se${m[1]}`;
        const title = m[2].trim();
        const company = (m[3] || 'Okänt').trim();
        const location = (m[4] || 'Sverige').trim();
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        const textForMatching = `${title} ${company} ${location}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
        jobs.push({
          id: `vakanser:${idSlug}`,
          title,
          company,
          location,
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries,
          source: 'Vakanser',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });
  const results = await pLimit(2, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}
// ─── TEAMTAILOR.COM (Centio) ─────────────────────────────────────────────

async function fetchTeamtailorJobs({ queryDefs }) {
  // Basic HTML scraping for centio.teamtailor.com/jobs
  const jobs = [];
  const url = 'https://centio.teamtailor.com/jobs';
  try {
    const html = await fetchTextUrl(url);
    if (!html || /captcha|access denied/i.test(html)) return [];

    // Parse job cards (simplified, may need tuning)
    const cardPattern = /<a[^>]*href="(\/jobs\/[^"]+)"[^>]*class="[^"]*job-list-item-link[^"]*"[^>]*>[\s\S]*?<h3[^>]*>([^<]+)<\/h3>[\s\S]*?<div[^>]*class="[^"]*job-list-item__company[^"]*"[^>]*>([^<]*)<\/div>[\s\S]*?<div[^>]*class="[^"]*job-list-item__location[^"]*"[^>]*>([^<]*)<\/div>/gi;
    let m;
    while ((m = cardPattern.exec(html)) !== null) {
      const jobUrl = `https://centio.teamtailor.com${m[1]}`;
      const title = m[2].trim();
      const company = (m[3] || 'Centio').trim();
      const location = (m[4] || 'Sverige').trim();
      const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
      const textForMatching = `${title} ${company} ${location}`;
      const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
      jobs.push({
        id: `teamtailor:${idSlug}`,
        title,
        company,
        location,
        posted: null,
        url: jobUrl,
        description: '',
        matchedQueries,
        source: 'Teamtailor',
      });
    }
    return jobs;
  } catch {
    return [];
  }
}
// ─── KOMMUNAL.SE ─────────────────────────────────────────────────────────────

async function fetchKommunalJobs({ queryDefs }) {
  // Basic HTML scraping for kommunal.se/kommunal-arbetsgivare/lediga-jobb
  const jobs = [];
  const url = 'https://www.kommunal.se/kommunal-arbetsgivare/lediga-jobb';
  try {
    const html = await fetchTextUrl(url);
    if (!html || /captcha|access denied/i.test(html)) return [];

    // Parse job cards (simplified, may need tuning)
    const cardPattern = /<a[^>]*href="(\/kommunal-arbetsgivare\/lediga-jobb\/[^"]+)"[^>]*>[\s\S]*?<h3[^>]*>([^<]+)<\/h3>[\s\S]*?<div[^>]*class="[^"]*field--name-field-employer[^"]*"[^>]*>([^<]*)<\/div>[\s\S]*?<div[^>]*class="[^"]*field--name-field-workplace[^"]*"[^>]*>([^<]*)<\/div>/gi;
    let m;
    while ((m = cardPattern.exec(html)) !== null) {
      const jobUrl = `https://www.kommunal.se${m[1]}`;
      const title = m[2].trim();
      const company = (m[3] || 'Kommunal').trim();
      const location = (m[4] || 'Sverige').trim();
      const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
      const textForMatching = `${title} ${company} ${location}`;
      const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
      jobs.push({
        id: `kommunal:${idSlug}`,
        title,
        company,
        location,
        posted: null,
        url: jobUrl,
        description: '',
        matchedQueries,
        source: 'Kommunal',
      });
    }
    return jobs;
  } catch {
    return [];
  }
}

// ─── FMV.SE ─────────────────────────────────────────────────────────────

async function fetchFMVJobs({ queryDefs }) {
  // Basic HTML scraping for fmv.se/jobb--karriar/lediga-jobb/
  const jobs = [];
  const url = 'https://www.fmv.se/jobb--karriar/lediga-jobb/';
  try {
    const html = await fetchTextUrl(url);
    if (!html || /captcha|access denied/i.test(html)) return [];

    // Parse job cards (simplified, may need tuning)
    const cardPattern = /<a[^>]*href="(\/jobb--karriar\/lediga-jobb\/[^"]+)"[^>]*>[\s\S]*?<h3[^>]*>([^<]+)<\/h3>[\s\S]*?<div[^>]*class="[^"]*field--name-field-workplace[^"]*"[^>]*>([^<]*)<\/div>[\s\S]*?<div[^>]*class="[^"]*field--name-field-location[^"]*"[^>]*>([^<]*)<\/div>/gi;
    let m;
    while ((m = cardPattern.exec(html)) !== null) {
      const jobUrl = `https://www.fmv.se${m[1]}`;
      const title = m[2].trim();
      const company = 'FMV';
      const location = (m[4] || 'Sverige').trim();
      const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
      const textForMatching = `${title} ${company} ${location}`;
      const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
      jobs.push({
        id: `fmv:${idSlug}`,
        title,
        company,
        location,
        posted: null,
        url: jobUrl,
        description: '',
        matchedQueries,
        source: 'FMV',
      });
    }
    return jobs;
  } catch {
    return [];
  }
}

// ─── SÄKERHETSVARLDEN.SE ─────────────────────────────────────────────────────
// Directly scrapes the jobs/vacancies listing on sakerhetsvarlden.se.
// Swedish security-sector news & jobs portal — always enabled, no flag needed.

async function fetchSakerhetsvarldenJobs({ queryDefs }) {
  const BASE = 'https://www.sakerhetsvarlden.se';
  // Try the most common job listing paths; fall back gracefully if none works.
  const CANDIDATE_PATHS = [
    '/jobb/',
    '/lediga-jobb/',
    '/karriar/',
    '/karriär/',
    '/jobb-karriar/',
    '/rekrytering/',
  ];

  let html = null;
  let pageUrl = null;

  for (const p of CANDIDATE_PATHS) {
    try {
      const url = `${BASE}${p}`;
      const candidate = await fetchTextUrl(url);
      if (candidate && candidate.length > 500 && !/captcha|access denied|403 forbidden/i.test(candidate.slice(0, 2000))) {
        html = candidate;
        pageUrl = url;
        break;
      }
    } catch {
      // try next path
    }
  }

  if (!html) {
    // Last-resort: try the homepage and look for job links from there
    try {
      const home = await fetchTextUrl(BASE);
      if (home && home.length > 200) { html = home; pageUrl = BASE; }
    } catch {
      return [];
    }
  }

  if (!html) return [];

  const jobs = [];
  const seen = new Set();

  // Strategy 1: LD+JSON JobPosting objects
  const ldBlocks = extractLdJsonObjects(html);
  for (const block of ldBlocks) {
    const posting = findJobPostingObject(block);
    if (!posting) continue;
    const title = String(posting.title || '').trim();
    if (!title) continue;
    const jobUrl = String(posting.url || posting['@id'] || pageUrl).trim();
    const company = String(posting?.hiringOrganization?.name || 'Säkerhetsvarlden').trim();
    const location = String(
      posting?.jobLocation?.address?.addressLocality ||
      posting?.jobLocation?.name ||
      'Sverige'
    ).trim();
    const dateRaw = String(posting.datePosted || '').trim();
    const posted = dateRaw ? new Date(dateRaw) : null;
    const key = normalizeUrlForId(jobUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    const textForMatching = `${title} ${company} ${location}`;
    const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
    const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-24);
    jobs.push({
      id: `sakerhetsvarlden:${idSlug}`,
      title, company, location,
      posted: posted && !isNaN(posted.getTime()) ? posted : null,
      url: jobUrl, description: '', matchedQueries,
      source: 'Säkerhetsvarlden',
    });
  }

  if (jobs.length > 0) return jobs;

  // Strategy 2: <a> href links that look like individual job postings
  const jobLinkRe = /<a[^>]+href="([^"]+)"[^>]*>([\S\s]*?)<\/a>/gi;
  const jobPathRe = /\/(jobb|lediga-jobb|karriar|karriär|vacancy|rekrytering|annons|tjänst|tjanst)\/[^"?#]{4,}/i;
  let m;
  while ((m = jobLinkRe.exec(html)) !== null) {
    const rawHref = m[1].trim();
    const linkText = stripHTML(m[2]).trim();
    if (!linkText || linkText.length < 5 || linkText.length > 160) continue;
    if (!jobPathRe.test(rawHref) && !/\/(jobb|career)\d/i.test(rawHref)) continue;
    let jobUrl = rawHref;
    if (rawHref.startsWith('/')) {
      jobUrl = `${BASE}${rawHref}`;
    } else if (!/^https?:\/\//i.test(rawHref)) {
      continue;
    }
    const key = normalizeUrlForId(jobUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    const textForMatching = `${linkText} Säkerhetsvarlden Sverige`;
    const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
    const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-24);
    jobs.push({
      id: `sakerhetsvarlden:${idSlug}`,
      title: linkText, company: 'Säkerhetsvarlden', location: 'Sverige',
      posted: null, url: jobUrl, description: '', matchedQueries,
      source: 'Säkerhetsvarlden',
    });
  }

  // Filter: keep only jobs with security-relevant title keywords
  return jobs.filter(j => SECURITY_SCAN_PATTERN.test(j.title || ''));
}

// ─── MUNICIPALITY SWEEP — Stockholm & Uppsala Län ────────────────────────────
// Directly scrapes the "Lediga jobb" pages of all kommuner in Stockholm and
// Uppsala län. No query needed — we just sweep every page and filter by title.
// Default OFF; enable with --municipality

const MUNICIPALITY_TARGETS = [
  // ── Stockholms stad + innerförort ──
  { name: 'Stockholm stad',    url: 'https://jobba.stockholm/lediga-jobb/' },
  { name: 'Solna',             url: 'https://www.solna.se/naringsliv-och-arbete/jobba-i-solna-stad/lediga-jobb/' },
  { name: 'Sundbyberg',        url: 'https://www.sundbyberg.se/naringsliv-och-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Sollentuna',        url: 'https://www.sollentuna.se/jobb--foretagande/jobba-i-sollentuna-kommun/lediga-jobb/' },
  { name: 'Vallentuna',        url: 'https://www.vallentuna.se/naringsliv-och-arbete/arbeta-hos-oss/lediga-jobb/' },
  { name: 'Täby',              url: 'https://www.taby.se/kommun-och-politik/arbeta-i-taby/lediga-jobb-i-taby-kommun/' },
  { name: 'Danderyd',          url: 'https://www.danderyd.se/naringsliv--arbete/jobba-hos-oss/lediga-jobb/' },
  { name: 'Lidingö',           url: 'https://www.lidingo.se/naringsliv--arbete/arbeta-i-lidingo/lediga-jobb.html' },
  { name: 'Sigtuna',           url: 'https://www.sigtuna.se/naringsliv-och-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Upplands Väsby',    url: 'https://www.upplandsvasby.se/naringsliv-och-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Upplands-Bro',      url: 'https://www.upplands-bro.se/naringsliv-och-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Järfälla',          url: 'https://www.jarfalla.se/naringsliv-arbete/jobba-i-jarfalla/lediga-jobb.html' },
  { name: 'Ekerö',             url: 'https://www.ekero.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Nacka',             url: 'https://www.nacka.se/naringsliv-arbete/jobba-i-nacka-kommun/lediga-jobb/' },
  { name: 'Värmdö',            url: 'https://www.varmdo.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Österåker',         url: 'https://www.osteraker.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Vaxholm',           url: 'https://www.vaxholm.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Norrtälje',         url: 'https://www.norrtalje.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Huddinge',          url: 'https://www.huddinge.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb/' },
  { name: 'Botkyrka',          url: 'https://www.botkyrka.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Salem',             url: 'https://www.salem.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Haninge',           url: 'https://www.haninge.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb/' },
  { name: 'Tyresö',            url: 'https://www.tyreso.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Södertälje',        url: 'https://www.sodertalje.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Nykvarn',           url: 'https://www.nykvarn.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Nynäshamn',         url: 'https://www.nynashamn.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Region Stockholm',  url: 'https://www.regionstockholm.se/jobb/lediga-jobb/' },
  // ── Uppsala län ──
  { name: 'Uppsala',           url: 'https://www.uppsala.se/jobb/lediga-jobb/' },
  { name: 'Enköping',          url: 'https://www.enkoping.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Håbo',              url: 'https://www.habo.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Knivsta',           url: 'https://www.knivsta.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Tierp',             url: 'https://www.tierp.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Älvkarleby',        url: 'https://www.alvkarleby.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Östhammar',         url: 'https://www.osthammar.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Heby',              url: 'https://www.heby.se/naringsliv-arbete/jobba-hos-oss/lediga-jobb.html' },
  { name: 'Region Uppsala',    url: 'https://regionuppsala.se/jobb-och-utbildning/lediga-tjanster/' },
  { name: 'Länsstyrelsen Uppsala', url: 'https://www.lansstyrelsen.se/uppsala/om-oss/jobba-hos-oss/lediga-jobb.html' },
];

// Security-relevant title keywords — municipality jobs are only kept if the
// title matches at least one of these (avoids returning every municipality job).
const MUNICIPALITY_SECURITY_TITLE_RE = /\b(säkerhetsskyddshandläggare|säkerhetsskyddsspecialist|säkerhetsspecialist|säkerhetssamordnare|säkerhetshandläggare|säkerhetsanalytiker|beredskapssamordnare|beredskapsstrateg|säkerhetsskyddskoordinator|säkerhetsskyddslagen|säkerhetsskyddsanalys|säkerhetsskyddsplan|skyddsvärdeanalys|säkerhetsskyddsåtgärder|säkerhetsskyddsbeslut|säkerhetsskyddsavtal|totalförsvar|civilt\s+försvar|säkerhetsprövning|registerkontroll|riskbedömning|riskanalys|fysisk\s+säkerhet|informationssäkerhet|personalsäkerhet|tillträdesskydd|behörighetskontroll|skyddsobjekt|inpasseringskontroll|passersystem|cctv|incidenthantering|krishantering|iso\s*27001|gdpr|nfpa|rakel|saab\s*safe|beredskap|säkerhet|säkerhets|skydds)\b/i;

/**
 * Parses job links out of a municipality "lediga-jobb" HTML page.
 * Tries multiple heuristics to handle the variety of kommunal CMS systems
 * (Sitevision, epi, COSMIC, etc.).
 */
function parseMunicipalityJobLinks(html, baseUrl, municipalityName) {
  const source = String(html || '');
  const jobs = [];
  const seen = new Set();

  // ── Strategy 1: JSON-LD JobPosting blocks (best quality) ──
  const ldBlocks = extractLdJsonObjects(source);
  for (const block of ldBlocks) {
    const posting = findJobPostingObject(block);
    if (!posting) continue;
    const title = String(posting.title || '').trim();
    if (!title) continue;
    const jobUrl = String(posting.url || posting['@id'] || baseUrl).trim();
    const company = String(posting?.hiringOrganization?.name || municipalityName).trim();
    const location = String(
      posting?.jobLocation?.address?.addressLocality ||
      posting?.jobLocation?.name ||
      municipalityName
    ).trim();
    const dateRaw = String(posting.datePosted || '').trim();
    const posted = dateRaw ? new Date(dateRaw) : null;
    const description = stripHTML(String(posting.description || '')).slice(0, 600);
    const key = normalizeUrlForId(jobUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push({ title, company, location, posted: posted && !isNaN(posted.getTime()) ? posted : null, url: jobUrl, description });
  }
  if (jobs.length > 0) return jobs;

  // ── Strategy 2: <a> tags that look like individual job postings ──
  // Match hrefs containing typical job-path segments
  const jobLinkRe = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const jobPathRe = /\/(lediga-jobb|ledig-tjanst|ledigajobb|jobb|vacancy|job|annons|tjänst|tjanst|rekrytering|karriar|karriär)\/[^"?#]{4,}/i;
  let m;
  while ((m = jobLinkRe.exec(source)) !== null) {
    const rawHref = m[1].trim();
    const linkText = stripHTML(m[2]).trim();
    if (!linkText || linkText.length < 4) continue;
    if (!jobPathRe.test(rawHref) && !/\/(job|jobb)\d/i.test(rawHref)) continue;

    let jobUrl = rawHref;
    if (rawHref.startsWith('/')) {
      try {
        const base = new URL(baseUrl);
        jobUrl = `${base.origin}${rawHref}`;
      } catch { jobUrl = rawHref; }
    } else if (!/^https?:\/\//i.test(rawHref)) {
      continue;
    }
    const key = normalizeUrlForId(jobUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push({ title: linkText, company: municipalityName, location: municipalityName, posted: null, url: jobUrl, description: '' });
  }
  if (jobs.length > 0) return jobs;

  // ── Strategy 3: Any heading tag near an anchor (Sitevision / generic fallback) ──
  const headingRe = /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/gi;
  while ((m = headingRe.exec(source)) !== null) {
    const heading = stripHTML(m[1]).trim();
    if (!heading || heading.length < 4 || heading.length > 160) continue;
    // Look for a nearby href within 400 chars before/after heading
    const surroundStart = Math.max(0, m.index - 200);
    const surroundEnd = Math.min(source.length, m.index + m[0].length + 400);
    const surround = source.slice(surroundStart, surroundEnd);
    const hrefM = surround.match(/href="([^"]+)"/i);
    if (!hrefM) continue;
    const rawHref = hrefM[1].trim();
    let jobUrl = rawHref;
    if (rawHref.startsWith('/')) {
      try { const base = new URL(baseUrl); jobUrl = `${base.origin}${rawHref}`; } catch { continue; }
    } else if (!/^https?:\/\//i.test(rawHref)) continue;
    if (/\/(kontakt|om-oss|nyheter|press|media|policy|cookie|gdpr|start|hem)\b/i.test(jobUrl)) continue;
    const key = normalizeUrlForId(jobUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push({ title: heading, company: municipalityName, location: municipalityName, posted: null, url: jobUrl, description: '' });
  }

  return jobs;
}

async function fetchMunicipalityJobs({ queryDefs }) {
  const tasks = MUNICIPALITY_TARGETS.map(({ name, url }) => async () => {
    try {
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied|verify you are human/i.test(html)) {
        console.warn(`  ⚠ Municipality ${name}: blocked or empty response`);
        return [];
      }

      const rawJobs = parseMunicipalityJobLinks(html, url, name);

      // Filter: keep only jobs whose title matches security-relevant keywords
      const filtered = rawJobs.filter(j => MUNICIPALITY_SECURITY_TITLE_RE.test(j.title || ''));

      return filtered.map(j => {
        const textForMatching = `${j.title} ${j.company} ${j.location} ${j.description}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
        const idSlug = j.url.replace(/[^a-z0-9]/gi, '').slice(-24);
        return {
          id: `municipality:${idSlug}`,
          title: j.title,
          company: j.company || name,
          location: j.location || name,
          posted: j.posted || null,
          url: j.url,
          description: j.description || '',
          matchedQueries,
          source: `Kommun (${name})`,
        };
      });
    } catch (err) {
      console.warn(`  ⚠ Municipality ${name}: ${String(err?.message || err)}`);
      return [];
    }
  });

  // Run concurrently — municipal servers are independent so no need to be polite to a single host
  const results = await pLimit(CONFIG.CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();

  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ...existing code...
// Helper: Always include jobs with strong security keywords in title/description
function hasStrongSecurityKeyword(job) {
  const securityKeywords = [
    'säkerhetsskydd', 'säkerhet', 'security', 'personsäkerhet', 'informationssäkerhet',
    'beredskap', 'kris', 'skydd', 'stabschef', 'sua', 'signalskydd', 'risk', 'resiliens',
    'utredare', 'handläggare', 'samordnare', 'projektledare', 'fysisk säkerhet',
    'totalförsvar', 'civil beredskap', 'krisberedskap', 'incidenthantering', 'personskydd',
    'säkerhetsprövning', 'säkerhetsspecialist', 'säkerhetssamordnare', 'säkerhetshandläggare'
  ];
  const text = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  return securityKeywords.some(kw => text.includes(kw));
}
/**
 * Multi-Source Job Search Algorithm
 * Calandra Leslie — Security roles (SE gov/defense sector)
 *
 * Usage:
 *   node linkedin-search.js
 *   node linkedin-search.js --dry-run      (print queries, don't fetch)
 *   node linkedin-search.js --export       (write results to results.txt)
 *
 * Dependencies: none (uses Node 18+ built-in fetch)
 * Sources: Jobbsafari, Chefsjobb, Platsbanken, Jobba statligt, Bing RSS fallback
 */

'use strict';

const fs = require('fs');
const path = require('path');

loadDotEnv();
initializeWindowsUtf8Output();

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;

  const preferDotEnvKeys = new Set([
    'GOOGLE_CSE_API_KEY',
    'GOOGLE_CSE_CX',
    'SERPAPI_KEY',
    'VALUE_SERP_KEY',
    'VALUESERP_KEY',
    'SCRAPINGBEE_KEY',
    'ADZUNA_APP_ID',
    'ADZUNA_APP_KEY',
  ]);

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (preferDotEnvKeys.has(key) || !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function initializeWindowsUtf8Output() {
  if (process.platform !== 'win32') return;

  const wrapStream = (stream) => {
    if (!stream || stream.isTTY || typeof stream.write !== 'function') return;

    const originalWrite = stream.write.bind(stream);
    let bomWritten = false;

    stream.write = (chunk, encoding, callback) => {
      let nextChunk = chunk;

      if (!bomWritten) {
        bomWritten = true;
        nextChunk = Buffer.isBuffer(chunk)
          ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), chunk])
          : `\uFEFF${String(chunk)}`;
      }

      return originalWrite(nextChunk, encoding, callback);
    };
  };

  wrapStream(process.stdout);
  wrapStream(process.stderr);
}

function getSerpApiKeyFromEnv() {
  return String(
    process.env.SERPAPI_KEY ||
    process.env.VALUE_SERP_KEY ||
    process.env.VALUESERP_KEY ||
    ''
  ).trim();
}

// ─── CONFIG ──────────────────────────────────────────────────────────────────

const CONFIG = {
  // Max parallel requests
  CONCURRENCY: 6,

  // Polite pacing between outbound HTTP requests (jittered)
  REQUEST_MIN_DELAY_MS: 80,
  REQUEST_MAX_DELAY_MS: 200,

  // Retry settings for 429 / 5xx
  MAX_RETRIES: 2,
  RETRY_BASE_MS: 1000,

  // Request timeout per query
  TIMEOUT_MS: 8_000,

  // Results per query page (max is 25)
  COUNT: 25,

  // Posted-time filter: default + maximum window = 60 days
  POSTED_WITHIN: 'r5184000',
  POSTED_WITHIN_MAX_DAYS: 60,

  // How many pages to fetch per query/location pair (each page is COUNT results)
  PAGES_PER_QUERY: 1,
  MAX_PAGES_PER_QUERY: 100000,

  // Age penalty (score − N per day old)
  AGE_PENALTY_PER_DAY: 2,

  // Jobbsafari source scan controls
  JOBBSAFARI_ENABLED: true,
  JOBBSAFARI_CONCURRENCY: 8,
  JOBBSAFARI_MAX_SITEMAP_CHUNKS: 80,
  JOBBSAFARI_MAX_CANDIDATE_URLS: 500,
  JOBBSAFARI_MAX_DETAIL_FETCH: 500,

  // Chefsjobb source scan controls
  CHEFSJOBB_ENABLED: true,
  CHEFSJOBB_CONCURRENCY: 8,
  CHEFSJOBB_SWEEP_PAGES: 50,

  // Platsbanken (Arbetsförmedlingen JobSearch API) controls
  PLATSBANKEN_ENABLED: true,
  PLATSBANKEN_CONCURRENCY: 8,
  PLATSBANKEN_PAGES_PER_QUERY: 100,
  PLATSBANKEN_MAX_QUERY_TERMS: 2000,
  PLATSBANKEN_LIMIT: 2000,

  // Jobba statligt (jobbastatligt.se) controls
  JOBBASTATLIGT_ENABLED: true,
  JOBBASTATLIGT_CONCURRENCY: 8,
  JOBBASTATLIGT_PAGES: 50,
  JOBBASTATLIGT_MAX_QUERY_TERMS: 500,
  JOBBASTATLIGT_MAX_DETAIL_FETCH: 500,

  // Indeed (public se.indeed.com job search pages) controls
  INDEED_ENABLED: true,
  INDEED_CONCURRENCY: 3,
  INDEED_MAX_QUERY_TERMS: 20,
  INDEED_PAGES_PER_QUERY: 2,

  // ...existing code...

  // Google Custom Search controls (captures company career-site postings)
  GOOGLE_WEB_ENABLED: true,
  GOOGLE_WEB_CONCURRENCY: 4,
  SERPAPI_ENABLED: false,
  SERPAPI_ENGINE: String(process.env.SERPAPI_ENGINE || 'duckduckgo').trim().toLowerCase() || 'duckduckgo',
  SERPAPI_DDG_KL: String(process.env.SERPAPI_DDG_KL || 'se-sv').trim() || 'se-sv',
  SCRAPINGBEE_ENABLED: false,
  GOOGLE_WEB_MAX_QUERY_TERMS: 0, // 0 = all query terms
  GOOGLE_WEB_MAX_COMPANIES: 18,
  GOOGLE_WEB_RESULTS_PER_QUERY: 10,
  GOOGLE_WEB_MIN_DELAY_MS: 1200,
  GOOGLE_WEB_MAX_DELAY_MS: 2500,
  GOOGLE_WEB_MAX_RETRIES: 2,
  GOOGLE_WEB_FALLBACK_HTML_ENABLED: true,
  GOOGLE_WEB_PROXY_FALLBACK_ENABLED: true,
  GOOGLE_WEB_FALLBACK_PAGES: 2,
  GOOGLE_WEB_FALLBACK_PAGE_SIZE: 10,
  GOOGLE_WEB_FALLBACK_MAX_RESULTS: 100,
  DDG_FALLBACK_ENABLED: false,
  DDG_FALLBACK_TIMEOUT_MS: 8_000,
  DDG_FALLBACK_MAX_RETRIES: 1,
  DDG_FALLBACK_INCLUDE_BASE_QUERY: true,
  BING_RSS_ENABLED: true,
  BING_RSS_MAX_RESULTS: 500,
  BING_RSS_PAGE_SIZE: 50,
  BING_RSS_MAX_PAGES: 10,
  BING_RSS_MAX_QUERY_TERMS: 0, // 0 = all query terms
  BING_RSS_CONCURRENCY: 6,
  SITE_SWEEP_MAX_SITES: 80,
  SITE_SWEEP_MAX_QUERY_TERMS: 6,
  LINKEDIN_DISCOVERY_ONLY: false,
  LINKEDIN_DIRECT_FETCH_BLOCKED: false,
  GOOGLE_WEB_TARGET_COMPANIES: [
    'FOI',
    'FMV',
    'Försvarsmakten',
    'SÄPO',
    'Säkerhetspolisen',
    'MSB',
    'Polisen',
    'Polismyndigheten',
    'Kriminalvården',
    'SiS',
    'Svenska Kraftnät',
    'Trafikverket',
    'SKR',
    'Riksdagsförvaltningen',
    'Länsstyrelsen',
    '2Secure',
    'Basalt',
    'Centio',
    'NERA',
    'Rejlers',
    'Secant',
    'Advania',
    'AFRY',
    'Combitech',
    '4C Strategies',
  ],
};

const FAST_PROFILE = {
  CONCURRENCY: 8,
  REQUEST_MIN_DELAY_MS: 50,
  REQUEST_MAX_DELAY_MS: 120,
  BING_RSS_CONCURRENCY: 8,
  JOBBSAFARI_CONCURRENCY: 8,
  CHEFSJOBB_CONCURRENCY: 8,
  PLATSBANKEN_CONCURRENCY: 8,
  JOBBASTATLIGT_CONCURRENCY: 8,
  GOOGLE_WEB_CONCURRENCY: 6,
  GOOGLE_WEB_MIN_DELAY_MS: 600,
  GOOGLE_WEB_MAX_DELAY_MS: 1200,
};

const GOOGLE_SAFE_PROFILE = {
  GOOGLE_WEB_CONCURRENCY: 1,
  GOOGLE_WEB_MAX_QUERY_TERMS: 3,
  GOOGLE_WEB_MAX_COMPANIES: 4,
  GOOGLE_WEB_RESULTS_PER_QUERY: 10,
  GOOGLE_WEB_MIN_DELAY_MS: 4500,
  GOOGLE_WEB_MAX_DELAY_MS: 9000,
  GOOGLE_WEB_MAX_RETRIES: 2,
  GOOGLE_WEB_PROXY_FALLBACK_ENABLED: true,
};

let ACTIVE_SPEED_PROFILE = 'safe';
let GOOGLE_SAFE_MODE_ENABLED = false;
let GOOGLE_WEB_DISABLED_FOR_RUN = false;
let GOOGLE_WEB_DISABLE_REASON = '';
let GOOGLE_WEB_DISABLE_NOTICE_SHOWN = false;
let GOOGLE_CSE_DISABLED_FOR_RUN = false;
let GOOGLE_CSE_DISABLE_REASON = '';
let GOOGLE_HTML_DISABLED_FOR_RUN = false;
let GOOGLE_HTML_DISABLE_REASON = '';

function disableGoogleWebForRun(reason) {
  if (GOOGLE_WEB_DISABLED_FOR_RUN) return;
  GOOGLE_WEB_DISABLED_FOR_RUN = true;
  GOOGLE_WEB_DISABLE_REASON = String(reason || 'blocked by upstream').trim();
  console.warn(`  ⚠ Disabling Google Web source for this run: ${GOOGLE_WEB_DISABLE_REASON}`);
}

function isGoogleWebDisabledForRun() {
  if (!GOOGLE_WEB_DISABLED_FOR_RUN) return false;

  if (!GOOGLE_WEB_DISABLE_NOTICE_SHOWN) {
    GOOGLE_WEB_DISABLE_NOTICE_SHOWN = true;
    console.warn(`  ⚠ Google Web skipped for remaining queries (${GOOGLE_WEB_DISABLE_REASON || 'blocked by upstream'})`);
  }

  return true;
}

function disableGoogleCseForRun(reason) {
  if (GOOGLE_CSE_DISABLED_FOR_RUN) return;
  GOOGLE_CSE_DISABLED_FOR_RUN = true;
  GOOGLE_CSE_DISABLE_REASON = String(reason || 'Google CSE unavailable').trim();
  console.warn(`  ⚠ Disabling Google CSE API for this run: ${GOOGLE_CSE_DISABLE_REASON}`);
}

function isGoogleCseDisabledForRun() {
  return GOOGLE_CSE_DISABLED_FOR_RUN;
}

function disableGoogleHtmlForRun(reason) {
  if (GOOGLE_HTML_DISABLED_FOR_RUN) return;
  GOOGLE_HTML_DISABLED_FOR_RUN = true;
  GOOGLE_HTML_DISABLE_REASON = String(reason || 'Google HTML unavailable').trim();
  console.warn(`  ⚠ Disabling direct Google HTML for this run: ${GOOGLE_HTML_DISABLE_REASON}`);
}

function isGoogleHtmlDisabledForRun() {
  return GOOGLE_HTML_DISABLED_FOR_RUN;
}

function isGoogleCsePermanentFailure(message) {
  const text = String(message || '').trim();
  if (!text) return false;

  return /permission_denied|forbidden|api key not valid|invalid api key|custom search json api|does not have the access|access not configured|request had insufficient authentication scopes|invalid cx|cx.*invalid|keyinvalid|access_denied/i.test(text);
}

function shouldUseFastMode(argv) {
  if (argv.includes('--fast')) return true;

  const inline = argv.find(a => a.startsWith('--speed='));
  if (inline) {
    const value = inline.split('=')[1]?.trim().toLowerCase();
    return value === 'fast';
  }

  const idx = argv.indexOf('--speed');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim().toLowerCase() === 'fast';
  }

  return false;
}

function applyFastProfile() {
  if (ACTIVE_SPEED_PROFILE === 'fast') return;

  for (const [key, value] of Object.entries(FAST_PROFILE)) {
    if (!(key in CONFIG)) continue;

    const current = Number(CONFIG[key]);
    const next = Number(value);
    if (!Number.isFinite(current) || !Number.isFinite(next)) continue;

    if (key.endsWith('_DELAY_MS')) {
      CONFIG[key] = Math.max(0, Math.min(current, next));
    } else {
      CONFIG[key] = Math.max(current, next);
    }
  }

  ACTIVE_SPEED_PROFILE = 'fast';
}

function shouldUseGoogleSafeMode(argv) {
  return argv.includes('--google-safe');
}

function shouldUseBingOnlyMode(argv) {
  return argv.includes('--bing-only') || argv.includes('--bing-rss-only');
}

function applyGoogleSafeProfile() {
  for (const [key, value] of Object.entries(GOOGLE_SAFE_PROFILE)) {
    if (!(key in CONFIG)) continue;
    CONFIG[key] = value;
  }

  GOOGLE_SAFE_MODE_ENABLED = true;
}



const MAX_DYNAMIC_ROLE_TERMS = 60;
const MAX_DYNAMIC_CV_TERMS = 120;

function safeRequire(moduleName) {
  try {
    return require(moduleName);
  } catch {
    return null;
  }
}

// ─── ROLE QUERIES ─────────────────────────────────────────────────────────────
// Each entry = one multi-source search query

// ─── SEARCH KEYWORD SETS ──────────────────────────────────────────────────────
// Single source of truth. All scoring, qualification, and query generation
// derives from these five groups. Edit here to change what the script targets.

// Core role titles — used as primary search queries
const CORE_ROLE_TERMS = [
  'säkerhetsskyddsspecialist',
  'säkerhetsskyddshandläggare',
  'säkerhetssamordnare',
  'säkerhetsanalytiker',
  'säkerhetsspecialist',
  'beredskapssamordnare',
  'säkerhetsskyddskoordinator',
  'säkerhetsskyddsrådgivare',
];

// Legislation & frameworks
const SECURITY_ANALYSIS_TERMS = [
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
];

// Operational keywords
const SECTOR_KEYWORD_TERMS = [
  'fysisk säkerhet',
  'tillträdesskydd',
  'behörighetskontroll',
  'passersystem',
  'cctv',
  'övervakningssystem',
  'inpasseringskontroll',
  'säkerhetsvisitation',
  'larmledning',
  'krishantering',
  'incidenthantering',
  'brandlarmssystem',
  'realtime-övervakning',
  'bevakningscentral',
  'ledarskap (sergeant e-5)',
  'beslutsfattande under press',
  'larmchef',
  'operativ koordinering',
  'gruppledning',
  'konflikthantering',
  'srt',
  'vip-säkerhetskoordinering',
  'saab safe-system',
  'wcu (wearable command unit)',
  'rakel',
  'x-ray säkerhetskontroll',
  'ptz',
  'domkamera',
  'säkerhetssystemimplementation',
];

// Certifications & standards
const SECTOR_CERT_TERMS = [
  'riskanalys / riskbedömning',
  'cctv / övervakningssystem',
  'cctv (ptz, domkamera, etc.)',
  'sua (säkerhetsskyddad upphandling)',
];

// Org/sector signals
const EMPLOYER_NAME_TERMS = [
  'säkerhetsklassificerat arbete',
  'registerkontroll',
  'sua',
  'säkerhetsskyddad upphandling',
  'signalskydd',
  'totalförsvar',
  'civilt försvar',
  'nato',
  'myndighet',
  'statsanställd',
  'sekretess',
  'insider threat management',
  'nato operations (bosnien ifor/sfor)',
  'vip security',
  'kriminalvården',
  'barnrättsperspektiv',
  'suicidscreening',
  'högrisksklienter',
  'säkerhetskultur',
];

// Legacy aliases kept so downstream code that references these names still works
const ENGLISH_TERMS = SECTOR_CERT_TERMS;
const CV_PROFILE_TERMS = [...CORE_ROLE_TERMS, ...SECURITY_ANALYSIS_TERMS, ...SECTOR_KEYWORD_TERMS, ...SECTOR_CERT_TERMS];

// SECURITY_PDF_KEYWORDS used by QUALIFICATION_GROUPS — same focused set
const SECURITY_PDF_KEYWORDS = [
  ...CORE_ROLE_TERMS,
  ...SECURITY_ANALYSIS_TERMS,
  ...SECTOR_KEYWORD_TERMS,
  ...SECTOR_CERT_TERMS,
];

const SECURITY_PDF_BROAD_QUERY_TERMS = [];
const SECURITY_PDF_BROAD_QUERY_SET = new Set(
  SECURITY_PDF_BROAD_QUERY_TERMS.map(term => term.toLowerCase())
);
const SECURITY_PDF_QUERY_TERMS = SECURITY_PDF_KEYWORDS.filter(
  term => !SECURITY_PDF_BROAD_QUERY_SET.has(String(term || '').toLowerCase())
);

// ALL_QUERY_TERMS — widened query set for better recall.
// Includes core roles + key legal/operational phrases.
const ALL_QUERY_TERMS = [
  ...new Set([
    ...CORE_ROLE_TERMS,
    ...SECURITY_ANALYSIS_TERMS,
    ...SECTOR_KEYWORD_TERMS,
  ].map(s => s.toLowerCase().trim()).filter(Boolean))
];

const OR_QUERY_GROUPS = [];

const TITLE_VARIATION_GROUPS = [];

const ROLE_QUERIES = [
  ...[...new Set(ALL_QUERY_TERMS.map(s => s.trim()).filter(Boolean))].map(title => ({
    title,
    query: title,
  })),
  ...OR_QUERY_GROUPS.flatMap(group =>
    group.variants.map(query => ({
      title: group.title,
      query,
    }))
  ),
  ...TITLE_VARIATION_GROUPS.flatMap(group =>
    group.variants.map(query => ({
      title: group.title,
      query,
    }))
  ),
];

const SEARCH_LOCATIONS = [
  'Stockholms län',
  'Uppsala län',
];


// Patch: Restrict all job source fetches to Stockholm/Uppsala only
// Remove/disable nationwide remote sweeps unless explicitly requested

// Patch: Restrict all job source fetches to Stockholm/Uppsala only
// Remove/disable nationwide remote sweeps unless explicitly requested
const ENABLE_REMOTE_SWEEP = false; // Set true only if you want remote jobs
const REMOTE_LOCATIONS = ENABLE_REMOTE_SWEEP ? ['Sverige'] : [];

// Nationwide remote sweep — added so distans/hybrid roles anywhere in Sweden are caught

// Jobbsafari sitemap slug filter — stems from core role titles only
const JOBBSAFARI_SEED_TERMS = [
  ...CORE_ROLE_TERMS,
];

const REMOTE_QUERY_TERMS = [];

const VALID_SEARCH_MODES = new Set(['strict', 'balanced', 'wide']);
// Lowered for broader inclusion (revert if too broad)
const CV_MATCH_THRESHOLD = 0.0;
const QUALIFY_THRESHOLD = 0.0;
const CV_MIN_FILTER_THRESHOLD = 0.0;
const QUALIFICATION_GROUP_FULL_COVERAGE = 0.30;
const QUALIFICATION_DYNAMIC_FULL_COVERAGE = 0.12;

// ─── SCORING WEIGHTS (tuned for Calandra's profile) ──────────────────────────

const SCORE = {
  // Multi-query match bonus (per additional matching query)
  MULTI_QUERY_MATCH:       20,

  // Target employer exact-match bonuses
  EMPLOYERS: {
    'foi':                 50,   // Totalförsvarets forskningsinstitut
    'försvarsmakten':      50,
    'fmv':                 50,   // Försvarets materielverk
    'must':                45,   // Militära underrättelse- och säkerhetstjänsten
    'ncsc':                45,
    'säpo':                45,
    'polismyndigheten':     40,
    'polisen':              40,
    'riksdagsförvaltningen':38,
    'msb':                 38,   // Myndigheten för samhällsskydd och beredskap
    'myndigheten för civilt försvar': 38,
    'riksdagsförvaltningen':38,
    'skr':                 36,
    'länsstyrelsen':       34,
    'svenska kraftnät':    30,
    'kriminalvården':      30,
    'trafikverket':        30,
    'åklagarmyndigheten':  28,
    'sis':                 28,   // Statens institutionsstyrelse
    'pts':                 25,   // Post- och telestyrelsen
    'försäkringskassan':   22,
    'migrationsverket':    22,
    '2secure':             35,
    'basalt':              35,
    '4c strategies':       35,
    'centio':              33,
    'nera':                32,
    'rejlers':             30,
    'secant':              30,
    'advania':             25,
    'fasticon':            20,
  },

  // Content signal bonuses — now generated from active keyword sets
  KEYWORDS: Object.fromEntries([
    ...CORE_ROLE_TERMS.map((term) => [term, 30]),
    ...SECURITY_ANALYSIS_TERMS.map((term) => [term, 20]),
    ...SECTOR_KEYWORD_TERMS.map((term) => [term, 16]),
    ...SECTOR_CERT_TERMS.map((term) => [term, 14]),
    ...EMPLOYER_NAME_TERMS.map((term) => [term, 12]),
  ]),

  // Structural bonuses
  REMOTE_OR_HYBRID:    10,
  VALLENTUNA_NEARBY:   12,   // Stockholm/Uppsala/Sollentuna area
  ALREADY_APPLIED:   -999,   // pushes applied roles to bottom (not excluded)
};

// ─── EXCLUSION FILTERS ────────────────────────────────────────────────────────
// Title must NOT contain any of these (case-insensitive)

const EXCLUDE_TITLE = [
  'IT-säkerhet', 'cybersäkerhet', 'cyber security', 'information security engineer',
  'cyber', 'cybersecurity', 'cad',
  'CAD', 'nätverkssäkerhet', 'network security', 'SOC analyst', 'penetration',
  'pentester', 'cloud security', 'devSecOps', 'application security',
  'säljare', 'försäljning', 'receptionist', 'kundtjänst',
  'servicehandläggare', 'domstolshandläggare', 'verksamhetsspecialist',
  'nätverksansvarig', 'fiberprojektör', 'technical platform owner',
  'tekniskspecialist', 'arbetsledare signal', 'service på skatteverket',
];

const EXCLUDE_TITLE_REGEX = [
  /\bcyber(?:säkerhet|security)?\b/i,
  /\bit[\s\-/]?(säkerhet|security|support|drift|arkitekt|konsult|tekniker|teknik|utvecklare|operations|infrastruktur|system)\b/i,
  /\bciso\b/i,
];

// Extra sweep: remove roles that are typically unrelated to beredskap/kris focus
const SWEEP_EXCLUDE_TITLE = [
  'psykolog', 'socialsekreterare', 'kurator', 'lärare', 'teacher',
  'läkare', 'distriktsläkare', 'tandläkare',
  'sjuksköterska', 'undersköterska', 'ambulans', 'barnmorska',
  'elevhälsa', 'fysioterapeut', 'arbetsterapeut',
  'truckförare', 'däckskiftare', 'processoperatör',
  'elektriker', 'sommarjobb', 'customer experience',
  'badvärd', 'lokalvårdare', 'avlösare', 'ordningsvakt', 'väktare',
  'brandman', 'fälthållare', 'kriminalvårdare', 'biståndshandläggare',
  'distriktsläkare', 'läkare', 'vårdcentral', 'satellitteknik',
  'digital infrastruktur', 'signal', 'plattform', 'dataskydd',
  'ange en tydlig rubrik',
];

const RELEVANT_TITLE_PATTERN = /\b(beredskap|kris|kontinuitet|risk|sårbar|civilt\s+försvar|totalförsvar|säkerhetsskydd|säkerhet|security|skydd|personsäkerhet|larmchef|bevakningsoperatör|säkerhetsoperatör|personskydd|fysisk\s+säkerhet|skyddsobjekt|utrikessäkerhet|tib|tjänsteman\s+i\s+beredskap|utredare|handläggare|samordnare|stabschef|projektledare)\b/i;
const STRONG_SAFETY_TITLE_PATTERN = /\b(säkerhetshandläggare|säkerhetssamordnare|säkerhetsskydd|säkerhetspröv|sua|beredskap|kris|kontinuitet|risk|sårbar|försvar|taktikofficer|skydd|security\s+officer|larmchef|bevakningsoperatör|säkerhetsoperatör|personskydd|executive\s+protection|security\s+operations)\b/i;
const HIGH_CONFIDENCE_SECURITY_TITLE_PATTERN = /(säkerhetsskyddsspecialist|säkerhetsskyddssamordnare|säkerhetsskyddskoordinator|säkerhetshandläggare\s+informationssäkerhet|säkerhetssamordnare\s+civil\s+beredskap|utredare\s+inom\s+skydd\s+och\s+säkerhet|handläggare\s+inom\s+personalsäkerhet|projektledare\s+säkerhet|operativ\s+stabschef|personsäkerhet)/i;
const SECURITY_SCAN_PATTERN = /\b(säkerhet|säkerhets|security|säkerhetsskydd|skydd|personsäkerhet|personalsäkerhet|informationssäkerhet|beredskap|kris|stabschef|sua|signalskydd|risk|resiliens|utredare\s+inom\s+skydd\s+och\s+säkerhet)\b/i;

// Description must NOT be dominated by these (presence of one alone is not enough)
const EXCLUDE_DESC_PATTERN = /\b(SUA-avtal\s+krävs|must\s+hold\s+SUA|relocation\s+required|omplacering\s+krävs)\b/i;

// Keep only Stockholm/Uppsala county area hits (location text-based safeguard)
const INCLUDE_LOCATION_PATTERN = /\b(stockholms?\s*län|uppsala\s*län|stockholm|uppsala|håbo|enköping|knivsta|tierp|östhammar|älvkarleby|heby|norrtälje|sigtuna|upplands\s*väsby|upplands-bro|vallentuna|täby|danderyd|solna|sundbyberg|järfälla|huddinge|botkyrka|haninge|tyresö|nacka|värmdö|södertälje|nynäshamn)\b/i;

const STRICT_MATCH_TERMS = [...new Set([
  ...CORE_ROLE_TERMS,
  ...SECURITY_ANALYSIS_TERMS,
  ...SECTOR_KEYWORD_TERMS,
  ...SECTOR_CERT_TERMS,
].map(normalizeText).filter(Boolean))];

function matchesStrictKeywordTerms(job) {
  const haystack = normalizeText([
    job?.title || '',
    job?.description || '',
    ...(Array.isArray(job?.matchedQueries) ? job.matchedQueries : []),
  ].join(' '));

  if (!haystack) return false;

  return STRICT_MATCH_TERMS.some((term) => {
    const normalizedTerm = normalizeText(term);
    if (!normalizedTerm) return false;

    const pattern = new RegExp(`(?:^|\\s)${escapeRegExp(normalizedTerm).replace(/\\ /g, '\\s+')}(?:\\s|$)`, 'i');
    return pattern.test(haystack);
  });
}

function normalizeCountyLabel(value) {
  return normalizeText(String(value || '').replace(/\s+/g, ' '));
}

function getTargetCountyLabels(locations) {
  const labels = new Set();
  for (const loc of locations || []) {
    const firstPart = String(loc || '').split(',')[0].trim();
    const norm = normalizeCountyLabel(firstPart);
    if (norm && norm.includes('län')) {
      labels.add(norm);
    }
  }
  return [...labels];
}

function getMentionedCountyLabels(locationText) {
  const text = String(locationText || '');
  const matches = [...text.matchAll(/[A-Za-zÅÄÖåäö\-]+(?:\s+[A-Za-zÅÄÖåäö\-]+)?\s+län/gi)];
  return [...new Set(matches.map(m => normalizeCountyLabel(m[0]))).values()];
}

// Lightweight post-parse location gate for Bing/Google open-web results.
// Returns true if the job's title, description, snippet, location field, or URL
// contains any Stockholm/Uppsala signal — or if we genuinely can't tell (no text at all).
function passesLocationFilter(job) {
  const text = [
    job?.title || '',
    job?.description || '',
    job?.location || '',
    job?.url || '',
  ].join(' ');
  if (!text.trim()) return true; // no signal — let downstream filter decide
  return INCLUDE_LOCATION_PATTERN.test(text);
}

function isInSelectedLocations(job, activeLocations) {
  const locationText = String(job?.location || '');
  const targetCountyLabels = getTargetCountyLabels(activeLocations);
  const mentionedCountyLabels = getMentionedCountyLabels(locationText);

  if (targetCountyLabels.length && mentionedCountyLabels.length) {
    // If county is explicitly stated, require it to be one of selected counties.
    return mentionedCountyLabels.some(label => targetCountyLabels.includes(label));
  }

  // Fallback for entries that only provide city/remote text without explicit län label.
  return INCLUDE_LOCATION_PATTERN.test(locationText);
}

const CV_REQUIREMENT_BUCKETS = [
  { name: 'core roles',      terms: CORE_ROLE_TERMS },
  { name: 'legislation',     terms: SECURITY_ANALYSIS_TERMS },
  { name: 'operations',      terms: SECTOR_KEYWORD_TERMS },
  { name: 'certifications',  terms: SECTOR_CERT_TERMS },
  { name: 'sector signals',  terms: EMPLOYER_NAME_TERMS },
];

const QUALIFICATION_GROUPS = [
  {
    name: 'core role titles',
    terms: CORE_ROLE_TERMS,
  },
  {
    name: 'legislation and frameworks',
    terms: SECURITY_ANALYSIS_TERMS,
  },
  {
    name: 'operational keywords',
    terms: SECTOR_KEYWORD_TERMS,
  },
  {
    name: 'certifications and standards',
    terms: SECTOR_CERT_TERMS,
  },
  {
    name: 'org and sector signals',
    terms: EMPLOYER_NAME_TERMS,
  },
  {
    name: 'security pdf profile',
    terms: SECURITY_PDF_KEYWORDS,
  },
];

const PUBLIC_QUERY_TERMS = [...new Set([
  ...CORE_ROLE_TERMS,
  ...SECURITY_ANALYSIS_TERMS,
  ...SECTOR_KEYWORD_TERMS,
  ...SECTOR_CERT_TERMS,
  ...EMPLOYER_NAME_TERMS,
].map((term) => String(term || '').trim()).filter(Boolean))];

const PUBLIC_QUERY_PATTERN = new RegExp(
  PUBLIC_QUERY_TERMS
    .map((term) => escapeRegExp(term).replace(/\s+/g, '\\s+'))
    .join('|'),
  'i'
);
const PUBLIC_HIGH_CONFIDENCE_EMPLOYER_PATTERN = /(försvarsmakten|foi|fmv|säpo|säkerhetspolisen|polismyndigheten|polisen|kriminalvården|sis|svenska\s+kraftnät|trafikverket|skr|riksdagsförvaltningen|länsstyrelsen|2secure|basalt|centio|nera|rejlers|secant|regeringskansliet|strålsäkerhetsmyndigheten|finansinspektionen|msb|must)/i;

const PLATSBANKEN_STYLE_TITLE_TERMS = [...new Set([
  ...CORE_ROLE_TERMS,
  'säkerhetsskydd',
  'informationssäkerhetsspecialist',
  'informationssäkerhetssamordnare',
  'krisberedskap',
  'civil beredskap',
])];

const TITLE_NOISE_PATTERN = /(sälj|säljande|försälj|parkeringsvakt|ordningsvakt|väktare|kock|bibliotekarie|undersköterska|lärare|fritids|lokalvård|butik|kundtjänst|receptionist)/i;
const EMPLOYER_NOISE_PATTERN = /(verisure|garda\s*alarm|svenska\s*trygghetslösningar)/i;

// ─── ALREADY-APPLIED TRACKER ──────────────────────────────────────────────────

const APPLIED_IDS = loadAppliedIdsFromFile();
const APPLIED_ENTRY_EXCLUSIONS = loadAppliedEntriesFromFile();
let ACTIVE_APPLIED_ENTRY_EXCLUSIONS = [...APPLIED_ENTRY_EXCLUSIONS];
let ACTIVE_DYNAMIC_CV_TERMS = [];
let ACTIVE_DYNAMIC_ROLE_TERMS = [];
let ACTIVE_DYNAMIC_QUALIFICATION_TERMS = [];
let ACTIVE_CV_SOURCE_FILES = [];

function loadAppliedIdsFromFile() {
  const set = new Set();

  try {
    const p = path.resolve(process.cwd(), 'applied_ids.json');
    if (!fs.existsSync(p)) return set;

    const raw = fs.readFileSync(p, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return set;

    for (const id of parsed) {
      const s = String(id).trim();
      if (/^\d{10,12}$/.test(s) && !/^0+$/.test(s)) {
        set.add(s);
      }
    }
  } catch {
    // ignore and continue with empty set
  }

  return set;
}

function loadAppliedEntriesFromFile() {
  try {
    const p = path.resolve(process.cwd(), 'applied_entries.txt');
    if (!fs.existsSync(p)) return [];

    return fs
      .readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .map(s => normalizeText(s))
      .filter(s => s.length >= 8);
  } catch {
    return [];
  }
}
  function hasLikelyMojibake(value) {
    const text = String(value || '');
    if (!text) return false;
    return /(Ã.|Â.|â€|â€™|â€œ|â€|â€“|â€”|Ãƒ|�)/u.test(text);
  }

  let iconvLiteCache;
  function getIconvLite() {
    if (iconvLiteCache !== undefined) return iconvLiteCache;
    try {
      iconvLiteCache = require('iconv-lite');
    } catch {
      iconvLiteCache = null;
    }
    return iconvLiteCache;
  }

  function mojibakePenalty(value) {
    const text = String(value || '');
    if (!text) return 0;

    const markerCount = (text.match(/Ã|Â|â€|â€™|â€œ|â€|â€“|â€”|Ãƒ|�/gu) || []).length;
    const swedishCount = (text.match(/[åäöÅÄÖ]/gu) || []).length;

    // Lower score is better; reward genuine Swedish chars.
    return (markerCount * 3) - swedishCount;
  }

  function applyMojibakePunctuationFixes(value) {
    let text = String(value || '');

    const replacements = [
      // Severe/double-encoded Swedish letters
      ['ÃƒÆ’Ã†’Ãƒâ€šÃ‚¤', 'ä'],
      ['ÃƒÆ’Ã†’Ãƒâ€šÃ‚¶', 'ö'],
      ['ÃƒÆ’Ã†’Ãƒâ€šÃ‚¥', 'å'],
      ['ÃƒÆ’Ã†’Ãƒâ€šÃ‚„', 'Ä'],
      ['ÃƒÆ’Ã†’Ãƒâ€šÃ‚–', 'Ö'],
      ['ÃƒÆ’Ã†’Ãƒâ€šÃ‚…', 'Å'],
      ['Ãƒâ€šÃ‚¤', 'ä'],
      ['Ãƒâ€šÃ‚¶', 'ö'],
      ['Ãƒâ€šÃ‚¥', 'å'],
      ['Ãƒâ€šÃ‚„', 'Ä'],
      ['Ãƒâ€šÃ‚–', 'Ö'],
      ['Ãƒâ€šÃ‚…', 'Å'],
      ['Ã¤', 'ä'],
      ['Ã¶', 'ö'],
      ['Ã¥', 'å'],
      ['Ã„', 'Ä'],
      ['Ã–', 'Ö'],
      ['Ã…', 'Å'],

      // Common punctuation mojibake
      ['ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œ', '—'],
      ['ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…', '—'],
      ['ÃƒÆ’Ã‚¢Ãƒ¢Ã¢â‚¬Å¡Ã‚¬Ãƒ¢Ã¢â€š¬Å“', '—'],
      ['Ý�', 'ä'],
      ['â€“', '–'],
      ['â€”', '—'],
      ['â€˜', '‘'],
      ['â€™', '’'],
      ['â€œ', '“'],
      ['â€\u009d', '”'],
      ['â€', '”'],
    ];

    for (const [bad, good] of replacements) {
      if (!bad) continue;
      text = text.split(bad).join(good);
    }

    const swedishCharMap = {
      '¤': 'ä',
      '¶': 'ö',
      '¥': 'å',
      '„': 'Ä',
      '–': 'Ö',
      '…': 'Å',
    };

    const replaceSwedishMojibakeTail = (_, tail) => swedishCharMap[tail] || tail;

    // Triple/double-encoded UTF-8 tails that commonly appear as ...Ã‚¤ / ...Ã‚¶ / ...Ã‚¥
    text = text
      .replace(/Ãƒ(?:Æ’Ã†’)?Ãƒâ€šÃ‚([¤¶¥„–…])/g, replaceSwedishMojibakeTail)
      .replace(/Ãƒâ€šÃ‚([¤¶¥„–…])/g, replaceSwedishMojibakeTail)
      .replace(/Ã([¤¶¥„–…])/g, replaceSwedishMojibakeTail)
      .replace(/ÃƒÆ’Ã‚¢\S*/g, '—')
      .replace(/ÃƒÆ’Ã‚¢Ãƒ¢Ã¢â‚¬Å¡Ã‚¬Ãƒ¢Ã¢â€š¬Ã…[“”]/g, '—')
      .replace(/ÃƒÆ’Ã‚¢[^\s]{0,40}Å“/g, '—')
      .replace(/ÃƒÆ’Ã‚¢Ãƒ¢Ã¢â‚¬Å¡Ã‚¬Ãƒ¢Ã¢â€š¬Ã…/g, '—');

    // Catch remaining variants like "Ã...¤" where the middle bytes vary by source.
    for (let i = 0; i < 4; i += 1) {
      const next = text.replace(/Ã\S{0,24}?([¤¶¥„–…])/g, replaceSwedishMojibakeTail);
      if (next === text) break;
      text = next;
    }

    text = text
      .replace(/\u0013/g, '–')
      .replace(/Â/g, '');

    return text;
  }

  function repairMojibakeText(value) {
    const original = String(value || '');
    if (!original) return '';

    let best = applyMojibakePunctuationFixes(original);
    let bestPenalty = mojibakePenalty(best);

    if (!hasLikelyMojibake(best)) {
      return best;
    }

    let current = best;
    for (let i = 0; i < 3; i += 1) {
      const candidates = [];

      candidates.push(
        applyMojibakePunctuationFixes(Buffer.from(current, 'latin1').toString('utf8'))
      );

      const iconvLite = getIconvLite();
      if (iconvLite?.encode && iconvLite?.decode) {
        try {
          const cp1252AsUtf8 = iconvLite.decode(iconvLite.encode(current, 'win1252'), 'utf8');
          candidates.push(applyMojibakePunctuationFixes(cp1252AsUtf8));
        } catch {
          // ignore cp1252 decode attempt errors
        }
      }

      let iterationBest = current;
      let iterationBestPenalty = mojibakePenalty(iterationBest);

      for (const candidate of candidates) {
        const candidatePenalty = mojibakePenalty(candidate);
        if (candidatePenalty < iterationBestPenalty) {
          iterationBest = candidate;
          iterationBestPenalty = candidatePenalty;
        }
        if (candidatePenalty < bestPenalty) {
          best = candidate;
          bestPenalty = candidatePenalty;
        }
      }

      if (!hasLikelyMojibake(iterationBest)) break;
      current = iterationBest;
    }

    return best;
  }

function normalizeText(s) {
  return repairMojibakeText(String(s || ''))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractDomainFromSiteTarget(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return '';

  const withoutMarkdown = raw
    .replace(/^\*+\s*/g, '')
    .replace(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/i, '$1')
    .trim();

  const candidate = withoutMarkdown.startsWith('http://') || withoutMarkdown.startsWith('https://')
    ? withoutMarkdown
    : `https://${withoutMarkdown.replace(/^site:/i, '').trim()}`;

  try {
    const url = new URL(candidate);
    const host = String(url.hostname || '').toLowerCase().replace(/^www\./, '').trim();
    if (!host) return '';
    if (!/^[a-z0-9.-]+$/.test(host)) return '';
    return host;
  } catch {
    const fallback = withoutMarkdown
      .toLowerCase()
      .replace(/^site:/i, '')
      .replace(/^www\./, '')
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .trim();

    if (!fallback || !/^[a-z0-9.-]+$/.test(fallback)) return '';
    return fallback;
  }
}

function loadSiteSweepTargetsFromFile() {
  try {
    const filePath = path.resolve(process.cwd(), 'sweep-site-targets.txt');
    if (!fs.existsSync(filePath)) return [];

    const content = fs.readFileSync(filePath, 'utf8');
    const domains = content
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#'))
      .map(extractDomainFromSiteTarget)
      .filter(Boolean);

    return [...new Set(domains)];
  } catch {
    return [];
  }
}

const SITE_SWEEP_TARGETS = loadSiteSweepTargetsFromFile();

const MUNICIPALITY_SWEEP_HOSTS = (() => {
  const hosts = new Set();
  for (const target of MUNICIPALITY_TARGETS || []) {
    try {
      const host = String(new URL(String(target?.url || '')).hostname || '').toLowerCase().replace(/^www\./, '').trim();
      if (host) hosts.add(host);
    } catch {
      // ignore malformed municipality URL
    }
  }
  return hosts;
})();

function isMunicipalitySweepDomain(domain) {
  const normalized = extractDomainFromSiteTarget(domain);
  if (!normalized) return false;
  return MUNICIPALITY_SWEEP_HOSTS.has(normalized);
}

const BING_OPEN_WEB_BLOCKED_DOMAINS = new Set([
  // Aggregator mirrors / boards we do not want in strict Bing-open-web mode
  'jobbsafari.se',
  'ledigajobb.se',
  'vakanser.se',
  'jooble.org',
  'indeed.com',
  'indeed.se',
  'arbetsformedlingen.se',
  'jobbastatligt.se',
  'platsbanken.se',

  // Government / authority / municipal examples
  'regeringen.se',
  'riksdagen.se',
  'polisen.se',
  'sakerhetspolisen.se',
  'forsvarsmakten.se',
  'fmv.se',
  'msb.se',
  'kriminalvarden.se',
  'trafikverket.se',
  'lansstyrelsen.se',
  'finansinspektionen.se',
  'stralsakerhetsmyndigheten.se',
  'ehalsomyndigheten.se',
  'energimyndigheten.se',
  'pts.se',
]);

const BING_OPEN_WEB_BLOCKED_HOST_PATTERNS = [
  /(^|\.)kommun\.se$/i,
  /(^|\.)region[a-z0-9-]*\.se$/i,
  /(^|\.)lansstyrelsen\.se$/i,
  /(^|\.)gov\.se$/i,
  /(^|\.)se\/myndighet$/i,
  /(^|\.)myndighet[a-z0-9-]*\.se$/i,
  /(^|\.)arbetsformedlingen\.se$/i,
  /(^|\.)jobbastatligt\.se$/i,
];

function extractHostFromUrl(urlValue) {
  const raw = String(urlValue || '').trim();
  if (!raw) return '';

  try {
    return String(new URL(raw).hostname || '').toLowerCase().replace(/^www\./, '').trim();
  } catch {
    const fallback = raw
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .trim();
    return fallback;
  }
}

function isBlockedBingOpenWebHost(host) {
  const normalizedHost = String(host || '').toLowerCase().replace(/^www\./, '').trim();
  if (!normalizedHost) return false;

  if (MUNICIPALITY_SWEEP_HOSTS.has(normalizedHost)) return true;

  if (BING_OPEN_WEB_BLOCKED_DOMAINS.has(normalizedHost)) return true;

  for (const blockedDomain of BING_OPEN_WEB_BLOCKED_DOMAINS) {
    if (normalizedHost.endsWith(`.${blockedDomain}`)) return true;
  }

  return BING_OPEN_WEB_BLOCKED_HOST_PATTERNS.some((pattern) => pattern.test(normalizedHost));
}

function shouldUseBingOpenWebNoGovMode(argv = process.argv) {
  if (argv.includes('--bing-open-web-no-gov')) return true;
  if (argv.includes('--bing-allow-gov-and-kommun')) return false;
  return shouldUseBingOnlyMode(argv);
}

function shouldUseSiteSweepMode(argv = process.argv) {
  return argv.includes('--site-sweep');
}

function shouldIncludeMunicipalitySitesForBing(argv = process.argv) {
  return argv.includes('--bing-include-kommun-sites') || argv.includes('--bing-include-municipality-sites');
}

function shouldDebugSakerhetsvarlden(argv = process.argv) {
  return argv.includes('--debug-sakerhetsvarlden');
}

function isSakerhetsvarldenDomain(value) {
  const host = normalizeText(String(value || '').replace(/^www\./i, ''));
  return host === 'sakerhetsvarlden se';
}

function containsNormalizedTerm(textNorm, term) {
  const termNorm = normalizeText(term);
  if (!textNorm || !termNorm) return false;

  // Broaden: always allow substring match for all terms (fuzzy/partial match)
  return textNorm.includes(termNorm);
}

function percentageMatched(haystack, terms) {
  const source = normalizeText(haystack);
  if (!source || !terms.length) return 0;
  const matched = terms.filter(term => source.includes(normalizeText(term))).length;
  return matched / terms.length;
}

function cvMatchScore(job) {
  const queryText = Array.isArray(job.matchedQueries) ? job.matchedQueries.join(' ') : '';
  const text = `${job.title || ''} ${job.company || ''} ${job.description || ''} ${queryText} ${job.source || ''}`;
  const bucketScores = CV_REQUIREMENT_BUCKETS.map((bucket) => {
    const ratio = percentageMatched(text, bucket.terms);
    // Use a smooth score per bucket. Reaching ~20% term coverage counts as full bucket fit.
    return Math.min(1, ratio / 0.2);
  });

  const hasDynamicCvTerms = ACTIVE_DYNAMIC_CV_TERMS.length > 0;
  const dynamicBucketScore = hasDynamicCvTerms
    ? Math.min(1, percentageMatched(text, ACTIVE_DYNAMIC_CV_TERMS) / 0.08)
    : 0;

  const sortedBucketScores = [...bucketScores].sort((a, b) => b - a);
  const topBucketMean = sortedBucketScores.length
    ? sortedBucketScores.slice(0, 3).reduce((a, b) => a + b, 0) / Math.min(3, sortedBucketScores.length)
    : 0;

  const totalHits = bucketScores.reduce((a, b) => a + b, 0) + dynamicBucketScore + topBucketMean;
  const totalBuckets = CV_REQUIREMENT_BUCKETS.length + (hasDynamicCvTerms ? 1 : 0) + 1;

  return totalBuckets > 0 ? totalHits / totalBuckets : 0;
}

function hasMinimumCvScore(job, minScore = CV_MIN_FILTER_THRESHOLD) {
  // Thresholds removed: always include all jobs
  return true;
}

function qualificationScore(job) {
  const text = normalizeText(`${job.title || ''} ${job.company || ''} ${job.description || ''}`);
  if (!text) return 0;

  const groupScores = QUALIFICATION_GROUPS.map((group) => {
    const terms = (group.terms || []).map(normalizeText).filter(Boolean);
    if (!terms.length) return 0;

    const matchedCount = terms.filter((term) => containsNormalizedTerm(text, term)).length;
    if (matchedCount === 0) return 0;

    const coverage = matchedCount / terms.length;
    return Math.min(1, coverage / QUALIFICATION_GROUP_FULL_COVERAGE);
  });

  const hasDynamicQualificationTerms = ACTIVE_DYNAMIC_QUALIFICATION_TERMS.length > 0;
  const dynamicQualificationScore = hasDynamicQualificationTerms
    ? (() => {
        const terms = [...new Set(ACTIVE_DYNAMIC_QUALIFICATION_TERMS.map(normalizeText).filter(Boolean))];
        if (!terms.length) return 0;
        const matchedCount = terms.filter((term) => containsNormalizedTerm(text, term)).length;
        if (matchedCount === 0) return 0;
        const coverage = matchedCount / terms.length;
        return Math.min(1, coverage / QUALIFICATION_DYNAMIC_FULL_COVERAGE);
      })()
    : 0;

  const totalScore = groupScores.reduce((a, b) => a + b, 0) + dynamicQualificationScore;
  const totalGroups = QUALIFICATION_GROUPS.length + (hasDynamicQualificationTerms ? 1 : 0);
  return totalGroups > 0 ? totalScore / totalGroups : 0;
}

function hasMinimumQualificationScore(job, minScore = QUALIFY_THRESHOLD) {
  // Thresholds removed: always include all jobs
  return true;
}

function isPublicFocusedQuery(query) {
  return PUBLIC_QUERY_PATTERN.test(query || '');
}

function isAlreadyApplied(job) {
  if (APPLIED_IDS.has(job.id)) return true;

  if (!ACTIVE_APPLIED_ENTRY_EXCLUSIONS.length) return false;
  const titleNorm = normalizeText(job.title);
  const companyNorm = normalizeText(job.company);
  const combinedNorm = normalizeText(`${job.company} ${job.title}`);

  for (const entry of ACTIVE_APPLIED_ENTRY_EXCLUSIONS) {
    if (!entry) continue;

    if (entry.includes(combinedNorm) || combinedNorm.includes(entry)) return true;

    if (titleNorm.length >= 12 && entry.includes(titleNorm)) {
      if (!companyNorm || entry.includes(companyNorm) || combinedNorm.includes(entry)) {
        return true;
      }
    }
  }

  return false;
}

function extractLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(line => line.replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function extractSecurityLineCandidates(text, maxItems = 200) {
  const pattern = /\b(säkerhet|security|skydd|säkerhetsskydd|personsäkerhet|personalsäkerhet|informationssäkerhet|beredskap|kris|kontinuitet|sua|must|signalskydd|risk|resiliens|utredare|handläggare|samordnare|stabschef|projektledare)\b/i;
  const unique = new Set();

  for (const line of extractLines(text)) {
    if (!pattern.test(line)) continue;
    if (line.length < 8 || line.length > 180) continue;
    unique.add(line);
    if (unique.size >= maxItems) break;
  }

  return [...unique];
}

function toSearchableRoleTerm(line) {
  const keywordMatch = line.match(/(säkerhetsskyddsspecialist|säkerhetsskyddssamordnare|säkerhetsskyddshandläggare|säkerhetshandläggare|säkerhetsspecialist|säkerhetssamordnare|säkerhetschef|säkerhetsansvarig|beredskapssamordnare|krisberedskapssamordnare|beredskapsstrateg|utredare inom skydd och säkerhet|utredare|handläggare|samordnare|stabschef|projektledare|signalskydd|security manager|security specialist|security coordinator|physical security|protective security)/i);
  if (!keywordMatch) return '';

  const startIdx = line.toLowerCase().indexOf(keywordMatch[0].toLowerCase());
  const sliced = startIdx >= 0 ? line.slice(startIdx) : line;
  const cleaned = sliced
    .replace(/[|]/g, ' ')
    .replace(/\b(from|tests?|interview|copy|note|phonecall|fill in form)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 6) return '';
  const words = cleaned.split(/\s+/).slice(0, 10);
  return words.join(' ').trim();
}

function dedupeRoleQueries(queries) {
  const map = new Map();
  for (const q of queries) {
    const key = normalizeText(`${q.title || ''} ${q.query || ''}`);
    if (!key || map.has(key)) continue;
    map.set(key, q);
  }
  return [...map.values()];
}

function readTextFromXlsx(filePath) {
  if (!fs.existsSync(filePath)) return '';
  const xlsx = safeRequire('xlsx');
  if (!xlsx) {
    console.warn(`⚠  Missing dependency "xlsx". Cannot parse ${path.basename(filePath)}.`);
    return '';
  }

  const workbook = xlsx.readFile(filePath, { cellDates: false });
  const chunks = [];

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    const rows = xlsx.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    for (const row of rows) {
      const line = Array.isArray(row)
        ? row.map(cell => String(cell || '').trim()).filter(Boolean).join(' ')
        : String(row || '').trim();
      if (line) chunks.push(line);
    }
  }

  return chunks.join('\n');
}

async function readTextFromDocx(filePath) {
  if (!fs.existsSync(filePath)) return '';
  const mammoth = safeRequire('mammoth');
  if (!mammoth) {
    console.warn(`⚠  Missing dependency "mammoth". Cannot parse ${path.basename(filePath)}.`);
    return '';
  }

  try {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value || '';
  } catch (err) {
    console.warn(`⚠  Failed to parse DOCX ${path.basename(filePath)}: ${err.message}`);
    return '';
  }
}

async function readTextFromPdf(filePath) {
  if (!fs.existsSync(filePath)) return '';
  const pdfParseModule = safeRequire('pdf-parse');
  const pdfParse = typeof pdfParseModule === 'function'
    ? pdfParseModule
    : (typeof pdfParseModule?.default === 'function' ? pdfParseModule.default : null);
  const PdfParseClass = typeof pdfParseModule?.PDFParse === 'function'
    ? pdfParseModule.PDFParse
    : null;

  if (!pdfParse && !PdfParseClass) {
    console.warn(`⚠  Missing dependency "pdf-parse". Cannot parse ${path.basename(filePath)}.`);
    return '';
  }

  try {
    const buffer = fs.readFileSync(filePath);
    if (pdfParse) {
      const data = await pdfParse(buffer);
      return data?.text || '';
    }

    const parser = new PdfParseClass({ data: buffer });
    const data = await parser.getText();
    if (typeof parser.destroy === 'function') {
      await parser.destroy();
    }
    return data?.text || '';
  } catch (err) {
    console.warn(`⚠  Failed to parse PDF ${path.basename(filePath)}: ${err.message}`);
    return '';
  }
}

async function loadExternalProfileData(options = {}) {
  const cwd = process.cwd();
  // Fix: define templateOnly from options
  const templateOnly = options.templateOnly || false;
  const workbookPath = path.resolve(cwd, 'Jobs_applied.xlsx');
  const jobsListPath = path.resolve(cwd, 'jobs list.docx');
  const jobsListPdfPath = path.resolve(cwd, 'jobs list.pdf');
  const totalJobsPdfPath = path.resolve(cwd, 'Total_Jobs.pdf');
  const securityPdfPath = path.resolve(cwd, 'security.pdf');
  const templatePdfPath = path.resolve(cwd, 'Template.pdf');

  // Only use Template.pdf as the CV
  const cvFiles = fs.existsSync(templatePdfPath) ? ['Template.pdf'] : [];

  const workbookText = readTextFromXlsx(workbookPath);
  const jobsListText = await readTextFromDocx(jobsListPath);
  const jobsListPdfText = await readTextFromPdf(jobsListPdfPath);
  const totalJobsPdfText = await readTextFromPdf(totalJobsPdfPath);
  const securityPdfText = await readTextFromPdf(securityPdfPath);

  const cvTextParts = [];
  for (const fileName of cvFiles) {
    const fullPath = path.resolve(cwd, fileName);
    if (/\.pdf$/i.test(fileName)) {
      cvTextParts.push(await readTextFromPdf(fullPath));
    }
  }

  const cvText = cvTextParts.join('\n');

  const appliedLines = extractLines(`${workbookText}\n${jobsListText}\n${jobsListPdfText}\n${totalJobsPdfText}`)
    .map(normalizeText)
    .filter(s => s.length >= 8);

  const roleTermLines = extractSecurityLineCandidates(`${jobsListText}\n${jobsListPdfText}\n${totalJobsPdfText}\n${workbookText}\n${cvText}`, 300)
    .map(toSearchableRoleTerm)
    .filter(Boolean);

  const cvTerms = extractSecurityLineCandidates(cvText, 260)
    .map(s => s.toLowerCase())
    .filter(Boolean);

  const qualificationTerms = extractSecurityLineCandidates(
    `${securityPdfText}\n${jobsListText}\n${jobsListPdfText}\n${cvText}`,
    300
  )
    .map(s => s.toLowerCase())
    .filter(Boolean);

  return {
    appliedEntries: [...new Set(appliedLines)],
    roleTerms: [...new Set(roleTermLines)].slice(0, MAX_DYNAMIC_ROLE_TERMS),
    cvTerms: [...new Set(cvTerms)].slice(0, MAX_DYNAMIC_CV_TERMS),
    qualificationTerms: [...new Set(qualificationTerms)].slice(0, MAX_DYNAMIC_CV_TERMS),
    cvSourceFiles: cvFiles,
    stats: {
      workbookLoaded: fs.existsSync(workbookPath),
      jobsListLoaded: fs.existsSync(jobsListPath) || fs.existsSync(jobsListPdfPath),
      securityPdfLoaded: fs.existsSync(securityPdfPath),
      templatePdfLoaded: fs.existsSync(templatePdfPath),
      templateOnly,
      cvFilesLoaded: cvFiles.length,
      appliedEntries: [...new Set(appliedLines)].length,
      roleTerms: [...new Set(roleTermLines)].length,
      cvTerms: [...new Set(cvTerms)].length,
      qualificationTerms: [...new Set(qualificationTerms)].length,
    },
  };
}



function stripAccents(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function slugifyTerm(value) {
  return stripAccents(String(value || '').toLowerCase())
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function stableHash(value) {
  const input = String(value || '');
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash) + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function normalizeUrlForId(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';

  try {
    const u = new URL(raw);
    u.hash = '';
    if (u.pathname !== '/' && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return raw.replace(/#.*$/, '').replace(/\/$/, '');
  }
}

function parseDateFromGoogleSnippet(snippet) {
  const text = String(snippet || '').trim();
  if (!text) return null;

  const prefix = text.split('—')[0] || text;
  const cleaned = prefix.trim();

  const direct = new Date(cleaned);
  if (!Number.isNaN(direct.getTime())) return direct;

  const monthMap = {
    jan: 0, januari: 0,
    feb: 1, februari: 1,
    mar: 2, mars: 2,
    apr: 3, april: 3,
    maj: 4,
    jun: 5, juni: 5,
    jul: 6, juli: 6,
    aug: 7, augusti: 7,
    sep: 8, sept: 8, september: 8,
    okt: 9, oktober: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
  };

  const m = cleaned.toLowerCase().match(/^(\d{1,2})\s+([a-zåäö]+)\s+(\d{4})$/i);
  if (!m) return null;

  const day = Number.parseInt(m[1], 10);
  const month = monthMap[m[2]];
  const year = Number.parseInt(m[3], 10);

  if (!Number.isFinite(day) || !Number.isFinite(year) || !Number.isFinite(month)) return null;

  const candidate = new Date(year, month, day);
  return Number.isNaN(candidate.getTime()) ? null : candidate;
}

function inferLocationFromGoogleText(text) {
  const raw = String(text || '');
  if (!raw) return '';

  const m = raw.match(/(Stockholm|Uppsala|Solna|Sundbyberg|Vallentuna|Täby|Sverige|Sweden)/i);
  return m ? m[1] : '';
}

function likelyJobPostingFromGoogle({ title, snippet, link }) {
  const text = `${title || ''} ${snippet || ''} ${link || ''}`.toLowerCase();
  const includePattern = /(jobb|lediga-jobb|ledig tjänst|lediga tjänster|karriar|karriär|career|careers|job\b|vacan|vacancy|vacancies|position|positioner|tjanst|tjänst|job-posting|jobposting|rekrytering|ansök|ansok|apply|rollen|arbetsuppgifter|work with us|join us)/i;
  const excludePattern = /(blogg|blog|nyhet|news|utbildning|course|linkedin\.com\/learning|privacy|cookie|kontakt|about\b)/i;
  const urlPattern = /\/(jobb|jobb\/|lediga-jobb|karriar|karri[aä]r|career|careers|jobs|vacancies|vacancy|join-us|work-with-us|positions?)\b/i;

  return (includePattern.test(text) || urlPattern.test(String(link || ''))) && !excludePattern.test(text);
}

function isMostlySwedishOrEnglishText(text) {
  const raw = String(text || '').trim();
  if (!raw) return true;

  // Hard reject obvious non-Latin scripts.
  if (/[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF]/u.test(raw)) {
    return false;
  }

  const normalized = normalizeText(raw);
  if (!normalized) return true;

  // Swedish/English signal words for lightweight language gating.
  const svSignal = /\b(och|att|med|som|for|för|av|på|i|en|ett|sakerhet|säkerhet|beredskap|handlaggare|handläggare|samordnare|tjanst|tjänst|jobb|ansok|ansök)\b/g;
  const enSignal = /\b(and|with|for|the|to|in|of|security|preparedness|specialist|coordinator|officer|position|job|apply)\b/g;
  const otherLatinSignal = /\b(der|die|das|und|mit|pour|avec|con|para|sin|dei|gli|les|des|una|uno|trabajo|emploi|stelle|arbeit)\b/g;

  const svCount = (normalized.match(svSignal) || []).length;
  const enCount = (normalized.match(enSignal) || []).length;
  const otherCount = (normalized.match(otherLatinSignal) || []).length;
  const hasSwedishChars = /[åäö]/i.test(raw);

  // Allow clear Swedish or English signals, block when "other" dominates.
  const seEnScore = svCount + enCount + (hasSwedishChars ? 1 : 0);
  if (seEnScore >= 2) return true;
  if (otherCount >= 2 && seEnScore === 0) return false;

  // Default permissive fallback for short ambiguous snippets.
  return true;
}

function isLinkedInUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'linkedin.com' || host.endsWith('.linkedin.com');
  } catch {
    return /(^|\.)linkedin\.com/i.test(raw);
  }
}

function isLinkedInJobUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  return /linkedin\.com\/jobs(?:\/|\?|$)/i.test(raw);
}

function isLinkedInIndividualJobUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  return /linkedin\.com\/jobs\/view\//i.test(raw);
}

function isLinkedInGenericListingUrl(url) {
  const raw = String(url || '').trim();
  if (!raw || !isLinkedInJobUrl(raw) || isLinkedInIndividualJobUrl(raw)) return false;

  return /linkedin\.com\/jobs\/(search|collections)\b|linkedin\.com\/jobs\/[^/?#]+-jobs(?:[/?#]|$)|[?&](keywords|location|geoId|f_TPR|currentJobId)=/i.test(raw);
}

function isLinkedInDirectJobUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  return /linkedin\.com\/jobs\/view\//i.test(raw);
}

function canonicalizeLinkedInJobUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return raw;

  try {
    const parsed = new URL(raw);
    const host = String(parsed.hostname || '').toLowerCase();
    if (!/(^|\.)linkedin\.com$/i.test(host)) return raw;
    if (!isLinkedInJobUrl(parsed.toString())) return raw;

    // Canonicalize locale subdomains (fr.linkedin.com, de.linkedin.com, etc.)
    // to reduce duplicates/noise and keep stable IDs.
    if (host !== 'www.linkedin.com' && host !== 'linkedin.com') {
      parsed.hostname = 'www.linkedin.com';
    }

    return parsed.toString();
  } catch {
    return raw;
  }
}

function shouldUseLinkedinDirectOnlyMode(argv = process.argv) {
  return argv.includes('--linkedin-direct-only') || argv.includes('--google-linkedin-direct-only');
}

function preferLinkedInIndividualJobs(jobs) {
  const rows = Array.isArray(jobs) ? jobs : [];
  if (!rows.length) return rows;

  const grouped = new Map();
  for (const job of rows) {
    const key = [...new Set(job?.matchedQueries || [])].sort().join('|') || '__all__';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(job);
  }

  const kept = [];
  for (const groupJobs of grouped.values()) {
    const hasIndividual = groupJobs.some((job) => isLinkedInIndividualJobUrl(job?.url || ''));
    if (!hasIndividual) {
      kept.push(...groupJobs);
      continue;
    }

    kept.push(...groupJobs.filter((job) => !isLinkedInGenericListingUrl(job?.url || '')));
  }

  return kept;
}

function parseGoogleMetaPostedDate(item) {
  const metatags = Array.isArray(item?.pagemap?.metatags) ? item.pagemap.metatags : [];
  for (const tag of metatags) {
    const candidates = [
      tag?.['article:published_time'],
      tag?.['article:modified_time'],
      tag?.['og:updated_time'],
      tag?.['date'],
      tag?.['publishdate'],
    ];
    for (const raw of candidates) {
      if (!raw) continue;
      const d = new Date(String(raw));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

function parseGoogleResultItem(item, queryTitle, companyHint = '', source = 'Google Web') {
  const normalizedLink = normalizeUrlForId(item?.link || '');
  const link = isLinkedInJobUrl(normalizedLink)
    ? canonicalizeLinkedInJobUrl(normalizedLink)
    : normalizedLink;
  if (!link) return null;

  const parseLinkedInSerpTitle = (rawTitle = '') => {
    const title = String(rawTitle || '').replace(/\s+/g, ' ').trim();
    if (!title) return null;

    const withoutLinkedInSuffix = title
      .replace(/\s*[-–—]\s*LinkedIn\s*.*$/i, '')
      .trim();

    if (
      /^\d+\+?\s+jobb\s+f[öo]r\b/i.test(withoutLinkedInSuffix)
      || /offres\s+d[’']emploi\s+linkedin/i.test(withoutLinkedInSuffix)
      || /jobs\s+for\s+.+\s+in\s+.+linkedin/i.test(withoutLinkedInSuffix)
    ) {
      return { isGenericListing: true, company: '', title: '' };
    }

    let m = withoutLinkedInSuffix.match(/^(.+?)\s*[-–—|]\s*(.+?)\s*[-–—|]\s*LinkedIn\b/i);
    if (m) {
      const role = String(m[1] || '').trim();
      const company = String(m[2] || '').trim();
      if (company && role) {
        return { isGenericListing: false, company, title: role };
      }
    }

    m = withoutLinkedInSuffix.match(/^(.+?)\s+s[öo]ker\s+(.+)$/i);
    if (!m) m = withoutLinkedInSuffix.match(/^(.+?)\s+anst[aä]ller\s+(.+)$/i);
    if (!m) m = withoutLinkedInSuffix.match(/^(.+?)\s+hiring\s+(.+)$/i);
    if (!m) m = withoutLinkedInSuffix.match(/^(.+?)\s+is\s+hiring\s+(.+)$/i);

    if (m) {
      const company = String(m[1] || '').trim();
      const role = String(m[2] || '').replace(/\s*\.\.\.$/, '').trim();
      if (company && role) {
        return { isGenericListing: false, company, title: role };
      }
    }

    return {
      isGenericListing: false,
      company: '',
      title: withoutLinkedInSuffix,
    };
  };

  const title = stripHTML(item?.title || '').trim();
  const snippet = stripHTML(item?.snippet || '').trim();
  const displayLink = stripHTML(item?.displayLink || '').replace(/^www\./i, '').trim();
  const isLinkedinSerpSource = isLinkedInUrl(link) || /(^|\.)linkedin\.com$/i.test(displayLink);
  const isLinkedinJobLink = isLinkedInJobUrl(link);
  const linkedinSerpMeta = isLinkedinSerpSource ? parseLinkedInSerpTitle(title) : null;

  if (!title) {
    return null;
  }

  if (linkedinSerpMeta?.isGenericListing) {
    return null;
  }

  if (isLinkedinSerpSource && (!linkedinSerpMeta?.company || !linkedinSerpMeta?.title)) {
    return null;
  }

  if (!isLinkedinSerpSource && !isLinkedinJobLink && !likelyJobPostingFromGoogle({ title, snippet, link })) {
    return null;
  }

  const posted = parseGoogleMetaPostedDate(item) || parseDateFromGoogleSnippet(snippet);
  const location = inferLocationFromGoogleText(`${title} ${snippet}`);
  const company =
    (linkedinSerpMeta?.company || '').trim() ||
    companyHint ||
    displayLink ||
    'Okänt';
  const normalizedTitle = (linkedinSerpMeta?.title || title).trim();

  return {
    id: `google:${stableHash(link)}`,
    title: normalizedTitle,
    company,
    location: location || 'Okänd plats',
    posted: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    url: link,
    description: snippet,
    matchedQueries: [queryTitle].filter(Boolean),
    source,
  };
}

function parseBingResultItem(item, queryTitle, companyHint = '', locationHint = '', options = {}) {
  const link = normalizeUrlForId(item?.link || '');
  if (!link) return null;

  const blockGovAndMunicipalDomains = Boolean(options?.blockGovAndMunicipalDomains);
  if (blockGovAndMunicipalDomains) {
    const host = extractHostFromUrl(link);
    if (isBlockedBingOpenWebHost(host)) return null;
  }

  const title = stripHTML(item?.title || '').trim();
  const snippet = stripHTML(item?.snippet || '').trim();
  const displayLink = stripHTML(item?.displayLink || '').replace(/^www\./i, '').trim();

  // Bing RSS is treated as discovery-oriented: keep candidates even if they
  // don't look like classic job pages yet. Downstream filters still apply.
  const normalizedTitle = title || queryTitle || displayLink || 'Okänd tjänst';
  if (!isMostlySwedishOrEnglishText(`${normalizedTitle} ${snippet}`)) return null;

  const posted = parseGoogleMetaPostedDate(item) || parseDateFromGoogleSnippet(snippet);
  const inferredLocation = inferLocationFromGoogleText(`${normalizedTitle} ${snippet}`);
  const location = inferredLocation || locationHint || 'Okänd plats';
  const company = companyHint || displayLink || 'Okänt';

  return {
    id: `bing:${stableHash(link)}`,
    title: normalizedTitle,
    company,
    location,
    posted: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    url: link,
    description: snippet,
    matchedQueries: [queryTitle].filter(Boolean),
    source: 'Bing RSS',
  };
}

async function fetchBingRssJobs({ queryDefs }) {
  const bingOnlyMode = shouldUseBingOnlyMode(process.argv);
  const bingOpenWebNoGovMode = shouldUseBingOpenWebNoGovMode(process.argv);
  const linkedinOnlyMode = process.argv.includes('--google-linkedin-jobs');
  const linkedinDirectOnly = shouldUseLinkedinDirectOnlyMode(process.argv);
  const debugSakerhetsvarlden = shouldDebugSakerhetsvarlden(process.argv);
  const includeMunicipalitySitesForBing = shouldIncludeMunicipalitySitesForBing(process.argv);
  const siteSweepMode = shouldUseSiteSweepMode(process.argv);
  const rawSiteSweepTargets = siteSweepMode
    ? SITE_SWEEP_TARGETS.slice(0, Math.max(0, Number(CONFIG.SITE_SWEEP_MAX_SITES) || 0))
    : [];
  const siteSweepTargets = includeMunicipalitySitesForBing
    ? rawSiteSweepTargets
    : rawSiteSweepTargets.filter((domain) => !isMunicipalitySweepDomain(domain));

  if (siteSweepMode && !includeMunicipalitySitesForBing && rawSiteSweepTargets.length !== siteSweepTargets.length) {
    console.log(`  • Bing site sweep: excluded ${rawSiteSweepTargets.length - siteSweepTargets.length} municipality domains (use --bing-include-kommun-sites to include them)`);
  }

  if (!CONFIG.BING_RSS_ENABLED && !bingOnlyMode) return [];

  // Restrict queries to Stockholm/Uppsala only
  const regionLocations = SEARCH_LOCATIONS;
  const maxQueryTerms = Number(CONFIG.BING_RSS_MAX_QUERY_TERMS) || 0;
  const baseQueries = maxQueryTerms > 0
    ? (queryDefs || []).slice(0, maxQueryTerms)
    : (queryDefs || []);
  const siteSweepQueryCap = Math.max(1, Number(CONFIG.SITE_SWEEP_MAX_QUERY_TERMS) || 1);
  const limitedQueries = siteSweepMode
    ? baseQueries.slice(0, siteSweepQueryCap)
    : baseQueries;
  const maxResults = Math.max(10, Number(CONFIG.BING_RSS_MAX_RESULTS) || 500);
  const tasks = [];
  for (const q of limitedQueries) {
    for (const loc of regionLocations) {
      const baseTerm = `${q.query || q.title || ''}`.trim();
      const linkedinQueries = linkedinOnlyMode
        ? [
            `site:se.linkedin.com/jobs ${baseTerm} ${loc}`,
            `site:www.linkedin.com/jobs ${baseTerm} ${loc}`,
            `site:linkedin.com/jobs "${baseTerm}" ${loc}`,
          ]
        : [`${baseTerm} ${loc}`];

      for (const queryWithLoc of linkedinQueries) {
        tasks.push(async () => {
          try {
            const items = await fetchBingRssSearchResults({ query: queryWithLoc, num: maxResults });
            const filtered = linkedinOnlyMode
              ? items.filter((item) => {
                const link = String(item?.link || '');
                const displayLink = String(item?.displayLink || '').trim();
                if (linkedinDirectOnly) return isLinkedInDirectJobUrl(link);
                return isLinkedInUrl(link) || /(^|\.)linkedin\.com$/i.test(displayLink);
              })
              : items;

            return filtered
              .map((item) => parseBingResultItem(item, q.title || q.query, '', loc, {
                blockGovAndMunicipalDomains: bingOpenWebNoGovMode,
              }))
              .filter(Boolean)
              .filter((job) => passesLocationFilter(job));
          } catch {
            return [];
          }
        });
      }

      if (!linkedinOnlyMode && siteSweepTargets.length) {
        for (const domain of siteSweepTargets) {
          tasks.push(async () => {
            try {
              const baseTerm = `${q.query || q.title || ''}`.trim();
              const queryWithLoc = `site:${domain} ${baseTerm} ${loc}`.trim();
              const items = await fetchBingRssSearchResults({ query: queryWithLoc, num: maxResults });

              if (debugSakerhetsvarlden && isSakerhetsvarldenDomain(domain)) {
                const rawSample = items
                  .slice(0, 3)
                  .map((item) => normalizeUrlForId(item?.link || ''))
                  .filter(Boolean);
                console.log(`  • Debug sakerhetsvarlden raw (${shortGoogleQueryLabel(queryWithLoc)}): ${rawSample.length ? rawSample.join(' | ') : '(none)'}`);
              }

              const parsed = items
                .map((item) => parseBingResultItem(item, q.title || q.query, domain, loc, {
                  blockGovAndMunicipalDomains: bingOpenWebNoGovMode,
                }))
                .filter(Boolean)
                .filter((job) => passesLocationFilter(job));

              if (debugSakerhetsvarlden && isSakerhetsvarldenDomain(domain)) {
                const parsedSample = parsed
                  .slice(0, 3)
                  .map((item) => normalizeUrlForId(item?.url || ''))
                  .filter(Boolean);
                console.log(`  • Debug sakerhetsvarlden parsed: kept=${parsed.length}, sample=${parsedSample.length ? parsedSample.join(' | ') : '(none)'}`);
              }

              return parsed;
            } catch {
              return [];
            }
          });
        }
      }
    }
  }

  if (!tasks.length) return [];

  const results = await pLimit(CONFIG.BING_RSS_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();

  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) {
      seen.set(job.id, job);
    } else {
      seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
    }
  }

  let out = [...seen.values()].map((job) => ({
    ...job,
    matchedQueries: [...new Set(job.matchedQueries || [])],
  }));

  if (linkedinOnlyMode && !linkedinDirectOnly) {
    out = preferLinkedInIndividualJobs(out);
  }

  return out;
}

function extractGoogleRedirectTarget(href) {
  const raw = String(href || '').trim();
  if (!raw) return '';

  if (/^https?:\/\//i.test(raw) && !/\/url\?q=/i.test(raw)) {
    return raw;
  }

  const decoded = decodeHtmlEntities(raw);
  const m = decoded.match(/[?&]q=([^&]+)/i);
  if (!m) return '';

  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function parseGoogleHtmlSearchResults(html) {
  const source = String(html || '');
  if (!source) return [];

  if (/captcha|unusual traffic|detected unusual|sorry\, but your computer or network|g-recaptcha|hcaptcha/i.test(source)) {
    return [];
  }

  const jobs = [];
  const seenHrefs = new Set();

  // Try multiple Google HTML block selectors (class names rotate across deployments)
  // Priority order: most-specific first
  const blockPatterns = [
    /<div[^>]+class="[^"]*MjjYud[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi,
    /<div[^>]+class="[^"]*Ww4FFb[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi,
    /<div[^>]+class="[^"]*tF2Cxc[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi,
    /<div[^>]+class="[^"]*yuRUbf[^"]*"[^>]*>([\s\S]*?)<\/div>/gi,
  ];

  let blocks = [];
  for (const pat of blockPatterns) {
    const found = [...source.matchAll(pat)];
    if (found.length > 0) { blocks = found; break; }
  }

  // Fallback: extract all external hrefs + adjacent heading text
  if (blocks.length === 0) {
    const hrefPattern = /href="(https?:\/\/[^"]{10,300})"/gi;
    let m;
    while ((m = hrefPattern.exec(source)) !== null) {
      const href = extractGoogleRedirectTarget(m[1]);
      if (!href || /google\.|gstatic\.|googleapis\./i.test(href)) continue;
      if (seenHrefs.has(href)) continue;
      seenHrefs.add(href);
      // Grab some surrounding text as title
      const around = source.slice(Math.max(0, m.index - 200), m.index + 200);
      const t = stripHTML((around.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || '').trim();
      const title = t.length >= 3 ? t : (() => {
        try { return new URL(href).hostname; } catch { return ''; }
      })();
      if (!title) continue;
      jobs.push({ title, link: href, snippet: '', displayLink: (() => { try { return new URL(href).hostname; } catch { return ''; } })(), pagemap: {} });
    }
    return jobs;
  }

  for (const blockMatch of blocks) {
    const block = blockMatch[0] || blockMatch[1] || '';

    const anchor = block.match(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;

    const href = extractGoogleRedirectTarget(anchor[1]);
    if (!href || !/^https?:\/\//i.test(href)) continue;
    if (/google\./i.test(href)) continue;
    if (seenHrefs.has(href)) continue;
    seenHrefs.add(href);

    const title = stripHTML(anchor[2] || '').trim() ||
      stripHTML((block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || '').trim();
    if (!title || title.length < 3) continue;

    const snippet = stripHTML((block.match(/<div[^>]*class="[^"]*(?:VwiC3b|s3v9rd|yDYNvb|lEBKkf)[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '').trim();

    jobs.push({
      title,
      link: href,
      snippet,
      displayLink: (() => {
        try {
          return new URL(href).hostname;
        } catch {
          return '';
        }
      })(),
      pagemap: {},
    });
  }

  return jobs;
}

function parseGoogleProxySearchResults(text) {
  const source = String(text || '');
  if (!source) return [];

  const items = [];
  const seen = new Set();

  const pushItem = (title, url, snippet = '') => {
    const link = normalizeUrlForId(url);
    if (!link || !/^https?:\/\//i.test(link)) return;
    if (/google\./i.test(link)) return;
    if (seen.has(link)) return;
    seen.add(link);

    const cleanTitle = stripHTML(String(title || '').trim()) || link;
    const cleanSnippet = stripHTML(String(snippet || '').trim());

    items.push({
      title: cleanTitle,
      link,
      snippet: cleanSnippet,
      displayLink: (() => {
        try {
          return new URL(link).hostname;
        } catch {
          return '';
        }
      })(),
      pagemap: {},
    });
  };

  for (const m of source.matchAll(/\[([^\]]{2,200})\]\((https?:\/\/[^)\s]+)\)/g)) {
    pushItem(m[1], m[2]);
  }

  for (const m of source.matchAll(/(?:^|\s)(https?:\/\/[^\s<>"]+)/g)) {
    const link = m[1].replace(/[),.;]+$/g, '');
    pushItem('', link);
  }

  return items;
}

function shortGoogleQueryLabel(query) {
  const text = String(query || '').replace(/\s+/g, ' ').trim();
  if (!text) return '(empty query)';
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

function extractLinkedInJobUrlFromText(text) {
  const raw = decodeHtmlEntities(String(text || ''));
  if (!raw) return '';

  const match = raw.match(/https?:\/\/(?:[a-z]{2}\.)?linkedin\.com\/jobs[^\s<>"]+/i);
  if (!match) return '';

  return String(match[0] || '').replace(/[),.;]+$/g, '');
}

function extractLinkedInUrlFromText(text) {
  const raw = decodeHtmlEntities(String(text || ''));
  if (!raw) return '';

  const match = raw.match(/https?:\/\/(?:[a-z]{2}\.)?linkedin\.com\/[^\s<>"']+/i);
  if (!match) return '';

  return String(match[0] || '').replace(/[),.;]+$/g, '');
}

function buildGoogleExpandedTerm(term) {
  const raw = String(term || '').trim();
  if (!raw) return '';

  const variants = new Set([raw]);
  const lower = raw.toLowerCase();

  if (lower.includes('säkerhetsskyddssamordnare')) {
    variants.add('Säkerhetssamordnare');
    variants.add('Säkerhetsspecialist');
  }

  if (lower.includes('säkerhetsskyddsspecialist')) {
    variants.add('Säkerhetsspecialist');
    variants.add('Säkerhetssamordnare');
  }

  if (lower.includes('säkerhetsspecialist')) {
    variants.add('Säkerhet');
  }

  if (lower.includes('säkerhetssamordnare')) {
    variants.add('Säkerhet');
  }

  if (lower.includes('beredskapssamordnare') || lower.includes('krisberedskapssamordnare')) {
    variants.add('Beredskap');
    variants.add('Krisberedskap');
  }

  if (lower.includes('säkerhetsanalytiker') || lower.includes('riskanalytiker') || lower.includes('skyddsanalytiker')) {
    variants.add('Säkerhetsanalytiker');
    variants.add('Riskanalytiker');
  }

  if (lower.includes('security specialist')) {
    variants.add('Security');
    variants.add('Protective Security');
  }

  if (lower.includes('security analyst') || lower.includes('risk analyst')) {
    variants.add('Security');
    variants.add('Security Analyst');
  }

  const expanded = [...variants].filter(Boolean).slice(0, 3);
  if (expanded.length <= 1) return raw;
  return `(${expanded.map(value => `"${value}"`).join(' OR ')})`;
}

function buildGoogleWebQuery({ term, linkedinJobsOnly = false, filterPdfLinks = false }) {
  const rawTerm = String(term || '').trim();
  const expandedTerm = buildGoogleExpandedTerm(rawTerm);
  const linkedinDirectOnly = shouldUseLinkedinDirectOnlyMode(process.argv);
  const baseQuery = linkedinJobsOnly
    ? (linkedinDirectOnly
      ? `site:linkedin.com/jobs/view "${rawTerm}" ("Stockholms län" OR "Uppsala län")`
      : `site:linkedin.com/jobs "${rawTerm}" ("Stockholms län" OR "Uppsala län")`)
    : `${expandedTerm} ("Stockholms län" OR "Uppsala län")`;

  // Keyword-only sweep: do not force extra "jobb/karriär/careers" suffix.
  return `${baseQuery}${filterPdfLinks ? ' -filetype:pdf' : ''}`.trim();
}

function buildEngineFriendlyWebQuery(query) {
  const raw = String(query || '').trim();
  if (!raw) return '';

  const keepLinkedinSiteRestriction = /\bsite\s*:\s*linkedin\.com\/jobs\b/i.test(raw);

  // Preserve location phrases before stripping quotes/parens so Bing keeps them.
  const hasStockholm = /stockholms?\s*l[äa]n/i.test(raw);
  const hasUppsala   = /uppsala\s*l[äa]n/i.test(raw);

  const quoted = [...raw.matchAll(/"([^"]+)"/g)]
    .map(match => String(match[1] || '').trim())
    .filter(Boolean);

  const uniquePhrases = [...new Set(quoted)].slice(0, 2);
  const unquoted = raw
    .replace(/"[^"]+"/g, ' ')
    .replace(
      keepLinkedinSiteRestriction
        ? /\b(?:filetype|inurl)\s*:\s*[^\s]+/gi
        : /\b(?:site|filetype|inurl)\s*:\s*[^\s]+/gi,
      ' '
    )
    .replace(/\b(?:OR|AND)\b/gi, ' ')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const pieces = [...uniquePhrases];
  if (unquoted) {
    pieces.push(...unquoted.split(/\s+/).filter(Boolean).slice(0, 6));
  }

  let normalized = [...new Set(pieces)].join(' ').trim();
  if (!normalized) {
    normalized = raw.replace(/[()"]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (!/\b(jobb|ledig|lediga|tjänst|tjanst|karri[aä]r|career|careers|rekrytering)\b/i.test(normalized)) {
    normalized = `${normalized} jobb karriär careers`.trim();
  }

  if (keepLinkedinSiteRestriction && !/\bsite:linkedin\.com\/jobs\b/i.test(normalized)) {
    normalized = `site:linkedin.com/jobs ${normalized}`.trim();
  }

  // Re-append location context if it was present in the original but got stripped.
  if ((hasStockholm || hasUppsala) && !/stockholms?\s*l[äa]n|uppsala\s*l[äa]n/i.test(normalized)) {
    if (hasStockholm && hasUppsala) {
      normalized = `${normalized} ("Stockholms län" OR "Uppsala län")`.trim();
    } else if (hasStockholm) {
      normalized = `${normalized} "Stockholms län"`.trim();
    } else {
      normalized = `${normalized} "Uppsala län"`.trim();
    }
  }

  return normalized;
}

function getBingRequiredKeywordTerms() {
  return [...new Set([
    ...CORE_ROLE_TERMS,
    ...SECURITY_ANALYSIS_TERMS,
    ...SECTOR_KEYWORD_TERMS,
    ...ACTIVE_DYNAMIC_ROLE_TERMS,
    ...ACTIVE_DYNAMIC_QUALIFICATION_TERMS,
  ].map(normalizeText).filter(Boolean))];
}

function bingResultHasRequiredKeyword(item) {
  const terms = getBingRequiredKeywordTerms();
  if (!terms.length) return true;

  const haystack = normalizeText([
    item?.title || '',
    item?.snippet || '',
    item?.link || '',
    item?.displayLink || '',
  ].join(' '));

  if (!haystack) return false;
  return terms.some((term) => haystack.includes(term));
}

async function fetchBingRssSearchResults({ query, num = 10 }) {
  // Bing RSS doesn't handle boolean-heavy queries well.
  // Convert them into a plain-text, job-biased query first.
  let bingBaseQuery = buildEngineFriendlyWebQuery(query);
  // Bing provides a public RSS feed for search results — structured XML, no JS required.
  const hasJobContext = /\bjobb\b|career|lediga|tjänst|vacancy|rekryt/i.test(bingBaseQuery);
  const bingWithJob = hasJobContext ? bingBaseQuery : `${bingBaseQuery} lediga jobb`;
  // Always enforce Stockholm/Uppsala location so Bing doesn't return nationwide noise.
  const hasLocationInQuery = /stockholms?\s*l[äa]n|uppsala\s*l[äa]n/i.test(bingWithJob);
  const bingQuery = hasLocationInQuery
    ? bingWithJob
    : `${bingWithJob} ("Stockholms län" OR "Uppsala län")`;
  const perPage = Math.min(Math.max(1, Number(CONFIG.BING_RSS_PAGE_SIZE) || 50), 50);
  const maxResults = Math.max(1, Number(CONFIG.BING_RSS_MAX_RESULTS) || 500);
  const requested = Math.max(1, Number(num) || 0);
  const target = Math.min(maxResults, requested);
  const maxPages = Math.max(1, Number(CONFIG.BING_RSS_MAX_PAGES) || Math.ceil(maxResults / perPage));
  const pages = Math.max(1, Math.min(maxPages, Math.ceil(target / perPage)));

  const queryVariants = [...new Set([
    bingQuery,
    /\bsite:linkedin\.com\/jobs\b/i.test(bingQuery)
      ? bingQuery.replace(/\bsite:linkedin\.com\/jobs\b/gi, 'site:linkedin.com/jobs/view')
      : '',
    /linkedin/i.test(bingQuery) ? `site:se.linkedin.com/jobs/view ${bingBaseQuery}`.trim() : '',
  ].filter(Boolean))];

  const merged = [];
  const seenLinks = new Set();

  try {
    for (const variant of queryVariants) {
      for (let page = 0; page < pages && merged.length < target; page += 1) {
        const first = page * perPage + 1;
        const params = new URLSearchParams({
          format: 'rss',
          q: variant,
          mkt: 'sv-SE',
          setlang: 'sv',
          count: String(perPage),
          first: String(first),
        });
        const url = `https://www.bing.com/search?${params.toString()}`;

        await applyRequestPacing();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), CONFIG.TIMEOUT_MS);
        let text;
        try {
          const res = await fetch(url, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept': 'application/rss+xml,text/xml,*/*;q=0.8',
              'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
            },
          });
          clearTimeout(timer);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          text = await res.text();
        } catch (err) {
          clearTimeout(timer);
          throw err;
        }

        if (!text || !/<item>/i.test(text)) {
          if (page === 0) {
            console.warn(`  ⚠ Bing RSS returned no items for ${shortGoogleQueryLabel(variant)} (${text?.length ?? 0} chars)`);
          }
          break;
        }

        const parsed = parseBingRssSearchResults(text);
        if (!parsed.length) break;

        const keywordFiltered = parsed.filter((item) => bingResultHasRequiredKeyword(item));
        if (!keywordFiltered.length) {
          continue;
        }

        const linkedinConstrained = /linkedin\.com\/jobs/i.test(String(query || '')) || /linkedin\.com\/jobs/i.test(String(variant || ''));

        for (const item of keywordFiltered) {
          let normalizedItem = item;

          if (linkedinConstrained && !isLinkedInJobUrl(item?.link || '')) {
            const recoveredLinkedinUrl = extractLinkedInJobUrlFromText(`${item?.link || ''} ${item?.title || ''} ${item?.snippet || ''}`);
            const recoveredAnyLinkedinUrl = extractLinkedInUrlFromText(`${item?.link || ''} ${item?.title || ''} ${item?.snippet || ''}`);
            if (recoveredLinkedinUrl) {
              normalizedItem = {
                ...item,
                link: canonicalizeLinkedInJobUrl(recoveredLinkedinUrl),
                displayLink: (() => {
                  try {
                    return new URL(canonicalizeLinkedInJobUrl(recoveredLinkedinUrl)).hostname;
                  } catch {
                    return item?.displayLink || '';
                  }
                })(),
              };
            } else if (recoveredAnyLinkedinUrl) {
              normalizedItem = {
                ...item,
                link: normalizeUrlForId(recoveredAnyLinkedinUrl),
                displayLink: (() => {
                  try {
                    return new URL(recoveredAnyLinkedinUrl).hostname;
                  } catch {
                    return item?.displayLink || '';
                  }
                })(),
              };
            }
          }

          const normalizedLink = String(normalizedItem?.link || '');
          const normalizedDisplayLink = String(normalizedItem?.displayLink || '').trim();
          const looksLinkedIn = isLinkedInUrl(normalizedLink) || /(^|\.)linkedin\.com$/i.test(normalizedDisplayLink);

          if (linkedinConstrained && !looksLinkedIn) {
            continue;
          }

          if (isLinkedInJobUrl(normalizedLink)) {
            normalizedItem = {
              ...normalizedItem,
              link: canonicalizeLinkedInJobUrl(normalizedLink),
            };
          }

          const key = normalizeUrlForId(normalizedItem?.link || '');
          if (!key || seenLinks.has(key)) continue;
          seenLinks.add(key);
          merged.push(normalizedItem);
          if (merged.length >= target) break;
        }
      }
    }

    console.log(`  • Bing RSS candidates: ${merged.length} for ${shortGoogleQueryLabel(query)} (variants+paged)`);
    return merged.slice(0, target);
  } catch (err) {
    console.warn(`  ⚠ Bing RSS fallback failed for ${shortGoogleQueryLabel(query)}: ${String(err?.message || err)}`);
    return [];
  }
}

function parseBingRssSearchResults(xml) {
  const source = String(xml || '');
  if (!source) return [];
  const items = [];
  const seen = new Set();

  const unwrapBingRedirectUrl = (rawHref, snippet = '') => {
    const href = String(rawHref || '').trim();
    if (!href) return '';

    const decodeSafe = (value) => {
      try {
        return decodeURIComponent(value);
      } catch {
        return String(value || '');
      }
    };

    const decodeBingEncodedTarget = (value) => {
      const rawValue = String(value || '').trim();
      if (!rawValue) return '';

      const decodedOnce = decodeSafe(rawValue);
      if (/^https?:\/\//i.test(decodedOnce)) return decodedOnce;

      const tryBase64Decode = (input) => {
        try {
          const normalized = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
          const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
          const plain = Buffer.from(padded, 'base64').toString('utf8');
          return /^https?:\/\//i.test(plain) ? plain : '';
        } catch {
          return '';
        }
      };

      if (/^a[01]/i.test(decodedOnce) && decodedOnce.length > 2) {
        const candidate = tryBase64Decode(decodedOnce.slice(2));
        if (candidate) return candidate;
      }

      const directCandidate = tryBase64Decode(decodedOnce);
      if (directCandidate) return directCandidate;

      return '';
    };

    const pickExternalUrl = (text) => {
      const decodedText = decodeSafe(String(text || ''));
      const matches = decodedText.match(/https?:\/\/[^\s<>"]+/gi) || [];
      for (const candidate of matches) {
        if (!/\/\/([a-z0-9\-]+\.)*bing\.com\b/i.test(candidate)) {
          return candidate.replace(/[),.;]+$/g, '');
        }
      }
      return '';
    };

    try {
      const url = new URL(href);
      const isBingHost = /(^|\.)bing\.com$/i.test(url.hostname);
      if (isBingHost) {
        for (const key of ['url', 'u', 'r', 'redir', 'redirect', 'target']) {
          const value = url.searchParams.get(key);
          if (!value) continue;
          const decoded = decodeSafe(value);
          if (/^https?:\/\//i.test(decoded) && !/\/\/([a-z0-9\-]+\.)*bing\.com\b/i.test(decoded)) {
            return decoded;
          }
          const decodedEncodedTarget = decodeBingEncodedTarget(value);
          if (decodedEncodedTarget && !/\/\/([a-z0-9\-]+\.)*bing\.com\b/i.test(decodedEncodedTarget)) {
            return decodedEncodedTarget;
          }
          const embedded = pickExternalUrl(decoded);
          if (embedded) return embedded;
        }

        const fromHref = pickExternalUrl(href);
        if (fromHref) return fromHref;

        const fromSnippet = pickExternalUrl(snippet);
        if (fromSnippet) return fromSnippet;
      }
    } catch {
      const recovered = pickExternalUrl(`${href} ${snippet}`);
      if (recovered) return recovered;
    }

    return href;
  };

  const itemPattern = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemPattern.exec(source)) !== null) {
    const block = m[1] || '';
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
    if (!titleMatch || !linkMatch) continue;
    const title = stripHTML(decodeHtmlEntities(titleMatch[1])).trim();
    const snippet = stripHTML(decodeHtmlEntities(descMatch?.[1] || '')).trim();
    let href = unwrapBingRedirectUrl((linkMatch[1] || '').trim(), snippet);
    if (!href || !/^https?:\/\//i.test(href)) continue;
    if (seen.has(href)) continue;
    seen.add(href);
    items.push({
      title,
      link: href,
      snippet,
      displayLink: (() => { try { return new URL(href).hostname; } catch { return ''; } })(),
      pagemap: {},
    });
  }
  return items;
}

async function fetchDuckDuckGoHtmlResults({ query, num = 10 }) {
  // DDG doesn't handle boolean-heavy queries well.
  // Convert them into a plain-text, job-biased query first.
  let ddgBaseQuery = buildEngineFriendlyWebQuery(query);
  // Restrict to Stockholm/Uppsala only
  const regionLocations = SEARCH_LOCATIONS;
  const ddgQueries = [
    ...regionLocations.map(loc => `${ddgBaseQuery} ${loc}`),
    ...(CONFIG.DDG_FALLBACK_INCLUDE_BASE_QUERY ? [ddgBaseQuery] : []),
  ].map(q => String(q || '').trim()).filter(Boolean);
  const perPage = Math.min(Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_PAGE_SIZE) || 10), 10);
  const pages = Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_PAGES) || 1);
  const maxResults = Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_MAX_RESULTS) || 50);
  const target = Math.min(maxResults, Math.max(Number(num) || 0, perPage * pages));
  const url = 'https://html.duckduckgo.com/html/';
  const merged = [];
  const seenLinks = new Set();
  const ddgTimeoutMs = Math.max(5_000, Number(CONFIG.DDG_FALLBACK_TIMEOUT_MS) || Number(CONFIG.TIMEOUT_MS) || 20_000);
  const ddgMaxRetries = Math.max(0, Number(CONFIG.DDG_FALLBACK_MAX_RETRIES) || 0);
  try {
    for (const ddgQuery of ddgQueries) {
      for (let page = 0; page < pages && merged.length < target; page += 1) {
        const body = new URLSearchParams({
          q: ddgQuery,
          kl: 'se-sv',
          kp: '-2',
          b: '',
          s: String(page * perPage),
        });

        let text;
        let requestSucceeded = false;
        let lastErr = null;

        for (let attempt = 0; attempt <= ddgMaxRetries; attempt += 1) {
          await applyRequestPacing();
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), ddgTimeoutMs);

          try {
            const res = await fetch(url, {
              method: 'POST',
              signal: controller.signal,
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
                'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
                'Content-Type': 'application/x-www-form-urlencoded',
                'Origin': 'https://duckduckgo.com',
                'Referer': 'https://duckduckgo.com/',
              },
              body: body.toString(),
            });
            clearTimeout(timer);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            text = await res.text();
            requestSucceeded = true;
            break;
          } catch (err) {
            clearTimeout(timer);
            lastErr = err;
            const message = String(err?.message || err);
            const retryable =
              err?.name === 'AbortError' ||
              /aborted|timed out|HTTP\s*429|HTTP\s*5\d\d|ECONNRESET|ENOTFOUND|EAI_AGAIN|network/i.test(message);

            if (!retryable || attempt >= ddgMaxRetries) {
              break;
            }

            await sleep(exponentialBackoffMs(attempt));
          }
        }

        if (!requestSucceeded) {
          throw lastErr || new Error('DuckDuckGo HTML request failed');
        }

        // If DDG returned a non-result page (rate-limited/challenge/home), bail out for this query.
        // Keep heuristics permissive for better recall.
        const hasResultMarkers =
          /<a[^>]+class="[^"]*result__a/i.test(text || '') ||
          /class="[^"]*result__body/i.test(text || '') ||
          /result__title/i.test(text || '');

        if (!text || (text.length < 8000 && !hasResultMarkers)) {
          if (page === 0) {
            console.warn(`  ⚠ DuckDuckGo returned no result page for ${shortGoogleQueryLabel(ddgQuery)} (${text?.length ?? 0} chars)`);
          }
          break;
        }

        const parsed = parseDuckDuckGoHtmlResults(text);
        if (!parsed.length) break;

        for (const item of parsed) {
          const key = normalizeUrlForId(item?.link || '');
          if (!key || seenLinks.has(key)) continue;
          seenLinks.add(key);
          merged.push(item);
          if (merged.length >= target) break;
        }

        if (parsed.length < perPage) break;
      }
    }

    console.log(`  • DuckDuckGo HTML candidates: ${merged.length} for Stockholm/Uppsala (paged)`);
    return merged.slice(0, target);
  } catch (err) {
    console.warn(`  ⚠ DuckDuckGo HTML fallback failed for Stockholm/Uppsala: ${String(err?.message || err)}`);
    return [];
  }
}

function parseDuckDuckGoHtmlResults(html) {
  const source = String(html || '');
  if (!source) return [];
  const items = [];
  const seen = new Set();
  // DDG HTML result links use class="result__a" with href="//duckduckgo.com/l/?uddg=ENCODED_URL"
  const linkPat = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkPat.exec(source)) !== null) {
    let rawHref = m[1].trim();
    // Normalize protocol-relative URLs
    if (rawHref.startsWith('//')) rawHref = 'https:' + rawHref;
    let href = rawHref;
    // DDG redirects via /l/?uddg=ENCODED — extract real URL
    try {
      const parsed = new URL(rawHref);
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) href = decodeURIComponent(uddg);
    } catch { /* keep raw */ }
    if (!href || !/^https?:\/\//i.test(href)) continue;
    // Skip DDG/Bing ad tracking links
    if (/duckduckgo\.com|bing\.com\/aclick|clickserve\./i.test(href)) continue;
    if (seen.has(href)) continue;
    seen.add(href);
    const title = stripHTML(m[2] || '').trim();
    if (!title || title.length < 3) continue;
    items.push({
      title,
      link: href,
      snippet: '',
      displayLink: (() => { try { return new URL(href).hostname; } catch { return ''; } })(),
      pagemap: {},
    });
  }
  return items;
}

async function fetchGoogleProxySearchResults({ query, num = 10 }) {
  const perPage = Math.min(Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_PAGE_SIZE) || 10), 10);
  const pages = Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_PAGES) || 1);
  const maxResults = Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_MAX_RESULTS) || 50);
  const target = Math.min(maxResults, Math.max(Number(num) || 0, perPage * pages));

  const merged = [];
  const seenLinks = new Set();

  try {
    for (let page = 0; page < pages && merged.length < target; page += 1) {
      const params = new URLSearchParams({
        q: query,
        num: String(perPage),
        start: String(page * perPage),
        hl: 'sv',
        gl: 'se',
        pws: '0',
      });

      const googleUrl = `http://www.google.com/search?${params.toString()}`;
      const proxyUrl = `https://r.jina.ai/${googleUrl}`;

      const proxyText = await fetchTextUrl(proxyUrl);
      const parsed = parseGoogleProxySearchResults(proxyText);
      if (!parsed.length) break;

      for (const item of parsed) {
        const key = normalizeUrlForId(item?.link || '');
        if (!key || seenLinks.has(key)) continue;
        seenLinks.add(key);
        merged.push(item);
        if (merged.length >= target) break;
      }

      if (parsed.length < perPage) break;
    }

    console.log(`  • Google proxy raw candidates: ${merged.length} for ${shortGoogleQueryLabel(query)} (paged)`);
    return merged.slice(0, target);
  } catch (err) {
    console.warn(`  ⚠ Google proxy fallback failed for ${shortGoogleQueryLabel(query)}: ${String(err?.message || err)}`);
    return [];
  }
}

async function fetchScrapingBeeGoogleResults({ apiKey, query, num = 10 }) {
  const googleParams = new URLSearchParams({
    q: query,
    num: String(Math.min(Math.max(1, num), 10)),
    hl: 'sv',
    gl: 'se',
    pws: '0',
  });

  const targetUrl = `https://www.google.com/search?${googleParams.toString()}`;
  const beeParams = new URLSearchParams({
    api_key: apiKey,
    url: targetUrl,
    render_js: 'false',
    premium_proxy: 'true',
    country_code: 'se',
  });

  const beeUrl = `https://app.scrapingbee.com/api/v1/?${beeParams.toString()}`;
  const maxRetries = Math.max(0, Number(CONFIG.GOOGLE_WEB_MAX_RETRIES) || 0);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    await sleep(randomInt(
      Math.max(0, Number(CONFIG.GOOGLE_WEB_MIN_DELAY_MS) || 0),
      Math.max(
        Math.max(0, Number(CONFIG.GOOGLE_WEB_MIN_DELAY_MS) || 0),
        Number(CONFIG.GOOGLE_WEB_MAX_DELAY_MS) || 0
      )
    ));

    try {
      const htmlText = await fetchTextUrl(beeUrl);
      if (!htmlText) return [];

      if (/captcha|unusual traffic|detected unusual|g-recaptcha|hcaptcha/i.test(htmlText)) {
        console.warn(`  ⚠ ScrapingBee Google result was CAPTCHA'd for ${shortGoogleQueryLabel(query)}`);
        return [];
      }

      const parsed = parseGoogleHtmlSearchResults(htmlText);
      console.log(`  • ScrapingBee Google raw candidates: ${parsed.length} for ${shortGoogleQueryLabel(query)}`);
      return parsed;
    } catch (err) {
      const message = String(err?.message || '');
      const retryable = /(HTTP\s*429|HTTP\s*5\d\d|timed out|ECONNRESET|ENOTFOUND|EAI_AGAIN|network)/i.test(message);

      if (!retryable || attempt >= maxRetries) {
        console.warn(`  ⚠ ScrapingBee Google fetch failed for ${shortGoogleQueryLabel(query)}: ${message}`);
        if (/HTTP\s*401|HTTP\s*403/i.test(message) && CONFIG.GOOGLE_WEB_FALLBACK_HTML_ENABLED) {
          console.warn(`  ⚠ Falling back to Google HTML for ${shortGoogleQueryLabel(query)} due to ScrapingBee auth failure`);
          return await fetchGoogleHtmlSearchResults({ query, num });
        }
        return [];
      }

      await sleep(exponentialBackoffMs(attempt));
    }
  }

  return [];
}

async function fetchGoogleHtmlSearchResults({ query, num = 10 }) {
  const perPage = Math.min(Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_PAGE_SIZE) || 10), 10);
  const pages = Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_PAGES) || 1);
  const maxResults = Math.max(1, Number(CONFIG.GOOGLE_WEB_FALLBACK_MAX_RESULTS) || 50);
  const target = Math.min(maxResults, Math.max(Number(num) || 0, perPage * pages));
  const canUseProxyFallback = Boolean(CONFIG.GOOGLE_WEB_PROXY_FALLBACK_ENABLED);
  const canUseDdgFallback = Boolean(CONFIG.DDG_FALLBACK_ENABLED);
  const fetchSearchEngineFallbackResults = async ({ reason = '' } = {}) => {
    if (reason) {
      console.warn(`  ⚠ ${reason} — trying Bing RSS fallback...`);
    }

    const bingResults = await fetchBingRssSearchResults({ query, num: target });
    if (bingResults.length > 0) return bingResults;

    if (canUseDdgFallback) {
      const ddgResults = await fetchDuckDuckGoHtmlResults({ query, num: target });
      if (ddgResults.length > 0) return ddgResults;
    }

    if (canUseProxyFallback) {
      return await fetchGoogleProxySearchResults({ query, num: target });
    }

    return [];
  };

  if (isGoogleWebDisabledForRun()) {
    return [];
  }

  if (isGoogleHtmlDisabledForRun()) {
    return await fetchSearchEngineFallbackResults({ reason: `Direct Google HTML already disabled for ${shortGoogleQueryLabel(query)}` });
  }

  const params = new URLSearchParams({
    q: query,
    num: String(perPage),
    hl: 'sv',
    gl: 'se',
    pws: '0',
    udm: '14',
  });

  const url = `https://www.google.com/search?${params.toString()}`;
  const maxRetries = 3;
  let lastStatusCode = 0;

  const googleHtmlFetch = async (targetUrl) => {
    await applyRequestPacing();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.TIMEOUT_MS);
    try {
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'sv-SE,sv;q=0.9,en-US;q=0.8,en;q=0.7',
          'Accept-Encoding': 'gzip, deflate, br',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Upgrade-Insecure-Requests': '1',
          // EU consent cookie bypass — avoids JS-only interstitial page
          'Cookie': 'SOCS=CAESHAgCEhJnd3NfMjAyNDAzMjItMF9SQzEaAmVuIAEaBgiA_K-zBg; CONSENT=YES+cb.20240101-17-p0.sv+FX+667; NID=511=abc',
        },
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') throw new Error('Request timed out');
      throw err;
    }
  };

  let htmlText = '';
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const html = await googleHtmlFetch(url);
      htmlText = String(html || '');
      break;
    } catch (err) {
      const errMsg = String(err?.message || err);
      const statusMatch = errMsg.match(/HTTP\s*(\d{3})/i);
      const statusCode = statusMatch ? Number.parseInt(statusMatch[1], 10) : 0;
      lastStatusCode = Number.isFinite(statusCode) ? statusCode : 0;
      const is451 = lastStatusCode === 451;
      const is428 = lastStatusCode === 428;
      const is429 = lastStatusCode === 429;

      if (is451) {
        disableGoogleWebForRun('HTTP 451 (Unavailable for Legal Reasons)');
        return [];
      }

      if ((is428 || is429) && canUseProxyFallback) {
        disableGoogleHtmlForRun(`HTTP ${lastStatusCode}`);
        return await fetchSearchEngineFallbackResults({ reason: `Google blocked (${lastStatusCode}) for ${shortGoogleQueryLabel(query)}` });
      }

      if ((is451 || is428 || is429) && attempt < maxRetries) {
        const delayMs = Math.pow(2, attempt) * 10000; // 10s, 20s, 40s exponential backoff
        console.warn(`  ⚠ Google blocked (${is451 ? '451' : is429 ? '429' : '428'}), retrying in ${Math.round(delayMs/1000)}s...`);
        await sleep(delayMs);
        continue;
      }

      if ((is428 || is429) && attempt >= maxRetries) {
        disableGoogleWebForRun(`repeated HTTP ${lastStatusCode} after retries`);
      }
      
      console.warn(`  ⚠ Google HTML request failed for ${shortGoogleQueryLabel(query)}: ${errMsg}`);
      return await fetchSearchEngineFallbackResults({ reason: `Google HTML request failed for ${shortGoogleQueryLabel(query)}` });
    }
  }

  if (!htmlText && (lastStatusCode === 428 || lastStatusCode === 429)) {
    disableGoogleWebForRun(`repeated HTTP ${lastStatusCode} after retries`);
    return [];
  }

  const isJsInterstitial = /httpservice\/retry\/enablejs|\/httpservice\/retry/i.test(htmlText) &&
    !/<div[^>]*\bMjjYud\b|<div[^>]*\bTbwUpd\b|<div[^>]*\byuRUbf\b|id="search"/i.test(htmlText);

  if (isJsInterstitial) {
    return await fetchSearchEngineFallbackResults({ reason: 'Google HTML returned JS-only interstitial' });
  }

  if (/captcha|unusual traffic|detected unusual|sorry\, but your computer or network|g-recaptcha|hcaptcha/i.test(htmlText)) {
    const recovered = await fetchSearchEngineFallbackResults({ reason: 'Google HTML fallback blocked by CAPTCHA/unusual traffic' });
    if (recovered.length > 0) return recovered;
    console.warn('  ⚠ Add GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX in .env for reliable Google results.');
    return [];
  }

  const parsed = parseGoogleHtmlSearchResults(htmlText);
  const mergedParsed = [];
  const seenLinks = new Set();

  for (const item of parsed) {
    const key = normalizeUrlForId(item?.link || '');
    if (!key || seenLinks.has(key)) continue;
    seenLinks.add(key);
    mergedParsed.push(item);
    if (mergedParsed.length >= target) break;
  }

  if (mergedParsed.length > 0 && pages > 1 && mergedParsed.length < target) {
    for (let page = 1; page < pages && mergedParsed.length < target; page += 1) {
      const pageParams = new URLSearchParams({
        q: query,
        num: String(perPage),
        start: String(page * perPage),
        hl: 'sv',
        gl: 'se',
        pws: '0',
        udm: '14',
      });
      const pageUrl = `https://www.google.com/search?${pageParams.toString()}`;

      try {
        const pageHtml = await googleHtmlFetch(pageUrl);
        if (!pageHtml || /captcha|unusual traffic|detected unusual|sorry\, but your computer or network|g-recaptcha|hcaptcha/i.test(pageHtml)) {
          break;
        }

        const pageParsed = parseGoogleHtmlSearchResults(pageHtml);
        if (!pageParsed.length) break;

        for (const item of pageParsed) {
          const key = normalizeUrlForId(item?.link || '');
          if (!key || seenLinks.has(key)) continue;
          seenLinks.add(key);
          mergedParsed.push(item);
          if (mergedParsed.length >= target) break;
        }

        if (pageParsed.length < perPage) break;
      } catch {
        break;
      }
    }
  }

  console.log(`  • Google HTML raw candidates: ${mergedParsed.length} for ${shortGoogleQueryLabel(query)} (paged, first html ${htmlText.length} chars)`);
  if (mergedParsed.length > 0) return mergedParsed;

  // HTML parsed 0 — try Bing RSS then DDG before broken proxy
  const bingRecovered = await fetchBingRssSearchResults({ query, num: target });
  if (bingRecovered.length > 0) {
    console.log(`  • Bing RSS recovered ${bingRecovered.length} candidates`);
    return bingRecovered;
  }

  if (canUseDdgFallback) {
    const ddgRecovered = await fetchDuckDuckGoHtmlResults({ query, num: target });
    if (ddgRecovered.length > 0) {
      console.log(`  • DuckDuckGo HTML recovered ${ddgRecovered.length} candidates`);
      return ddgRecovered;
    }
  }

  if (canUseProxyFallback) {
    const proxyParsed = await fetchGoogleProxySearchResults({ query, num: target });
    if (proxyParsed.length > 0) {
      console.log(`  • Google proxy fallback recovered ${proxyParsed.length} candidates`);
      return proxyParsed;
    }
    console.log(`  • Google proxy fallback also returned 0 candidates for ${shortGoogleQueryLabel(query)}`);
  }

  return parsed;
}

async function fetchGoogleCustomSearchResults({ apiKey, cx, query, num = 10 }) {
  if (isGoogleCseDisabledForRun()) {
    if (CONFIG.GOOGLE_WEB_FALLBACK_HTML_ENABLED) {
      return await fetchGoogleHtmlSearchResults({ query, num });
    }
    return [];
  }

  const params = new URLSearchParams({
    key: apiKey,
    cx,
    q: query,
    num: String(Math.min(Math.max(1, num), 10)),
    lr: 'lang_sv|lang_en',
    safe: 'off',
  });

  const url = `https://www.googleapis.com/customsearch/v1?${params.toString()}`;
  const maxRetries = Math.max(0, Number(CONFIG.GOOGLE_WEB_MAX_RETRIES) || 0);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    await sleep(randomInt(
      Math.max(0, Number(CONFIG.GOOGLE_WEB_MIN_DELAY_MS) || 0),
      Math.max(
        Math.max(0, Number(CONFIG.GOOGLE_WEB_MIN_DELAY_MS) || 0),
        Number(CONFIG.GOOGLE_WEB_MAX_DELAY_MS) || 0
      )
    ));

    try {
      const data = await fetchJsonUrl(url);
      if (!data || data.error) {
        if (data?.error?.message) {
          const msg = String(data.error.message);
          const retryable = /(rate|quota|429|timeout|internal|backend|unavailable|5\d\d)/i.test(msg);
          if (retryable && attempt < maxRetries) {
            await sleep(exponentialBackoffMs(attempt));
            continue;
          }

          if (isGoogleCsePermanentFailure(msg)) {
            disableGoogleCseForRun(msg);
            if (CONFIG.GOOGLE_WEB_FALLBACK_HTML_ENABLED) {
              console.warn(`  ⚠ Falling back from Google CSE API to Google HTML for ${shortGoogleQueryLabel(query)}`);
              return await fetchGoogleHtmlSearchResults({ query, num });
            }
          }
        }
        return [];
      }

      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      const message = String(err?.message || '');
      const retryable = /(HTTP\s*429|HTTP\s*5\d\d|timed out|ECONNRESET|ENOTFOUND|EAI_AGAIN|network)/i.test(message);

      if (isGoogleCsePermanentFailure(message)) {
        disableGoogleCseForRun(message || 'HTTP auth/permission failure');
        if (CONFIG.GOOGLE_WEB_FALLBACK_HTML_ENABLED) {
          console.warn(`  ⚠ Falling back from Google CSE API to Google HTML for ${shortGoogleQueryLabel(query)}`);
          return await fetchGoogleHtmlSearchResults({ query, num });
        }
        return [];
      }

      if (/HTTP\s*401|HTTP\s*403/i.test(message)) {
        if (CONFIG.GOOGLE_WEB_FALLBACK_HTML_ENABLED) {
          console.warn(`  ⚠ Google CSE API returned ${message.trim() || 'auth error'} for ${shortGoogleQueryLabel(query)}; trying HTML fallback for this query`);
          return await fetchGoogleHtmlSearchResults({ query, num });
        }
        return [];
      }

      if (!retryable || attempt >= maxRetries) {
        return [];
      }

      await sleep(exponentialBackoffMs(attempt));
    }
  }

  return [];
}

function getSerpApiEngineConfig() {
  const raw = String(CONFIG.SERPAPI_ENGINE || process.env.SERPAPI_ENGINE || 'duckduckgo').trim().toLowerCase();
  const engine = raw === 'google' ? 'google' : 'duckduckgo';
  const ddgKl = String(CONFIG.SERPAPI_DDG_KL || process.env.SERPAPI_DDG_KL || 'se-sv').trim() || 'se-sv';
  return { engine, ddgKl };
}

async function fetchSerpApiResults({ apiKey, query, num = 10 }) {
  const { engine, ddgKl } = getSerpApiEngineConfig();
  const safeNum = String(Math.min(Math.max(1, num), 10));
  const params = new URLSearchParams(
    engine === 'google'
      ? {
          engine: 'google',
          q: query,
          google_domain: 'google.se',
          gl: 'se',
          hl: 'sv',
          num: safeNum,
          api_key: apiKey,
        }
      : {
          engine: 'duckduckgo',
          q: query,
          kl: ddgKl,
          api_key: apiKey,
        }
  );

  const url = `https://serpapi.com/search.json?${params.toString()}`;
  const maxRetries = Math.max(0, Number(CONFIG.GOOGLE_WEB_MAX_RETRIES) || 0);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    await sleep(randomInt(
      Math.max(0, Number(CONFIG.GOOGLE_WEB_MIN_DELAY_MS) || 0),
      Math.max(
        Math.max(0, Number(CONFIG.GOOGLE_WEB_MIN_DELAY_MS) || 0),
        Number(CONFIG.GOOGLE_WEB_MAX_DELAY_MS) || 0
      )
    ));

    try {
      const data = await fetchJsonUrl(url);
      if (!data) return [];

      if (data.error) {
        const msg = String(data.error || 'SerpAPI error');
        const retryable = /(rate|quota|429|timeout|internal|backend|unavailable|5\d\d)/i.test(msg);
        if (retryable && attempt < maxRetries) {
          await sleep(exponentialBackoffMs(attempt));
          continue;
        }
        return [];
      }

      const results = Array.isArray(data.organic_results) ? data.organic_results : [];
      return results.map((item) => ({
        title: item?.title || '',
        link: item?.link || item?.redirect_link || '',
        snippet: item?.snippet || '',
        displayLink: item?.displayed_link || item?.source || '',
        pagemap: {},
      }));
    } catch (err) {
      const message = String(err?.message || '');
      const retryable = /(HTTP\s*429|HTTP\s*5\d\d|timed out|ECONNRESET|ENOTFOUND|EAI_AGAIN|network)/i.test(message);

      if (!retryable || attempt >= maxRetries) {
        return [];
      }

      await sleep(exponentialBackoffMs(attempt));
    }
  }

  return [];
}

async function fetchGoogleWebJobs({ queryDefs, filterPdfLinks = false, genericOnly = false, linkedinJobsOnly = false }) {
  if (!CONFIG.GOOGLE_WEB_ENABLED) return [];
  if (isGoogleWebDisabledForRun()) return [];

  const apiKey = String(process.env.GOOGLE_CSE_API_KEY || '').trim();
  const cx = String(process.env.GOOGLE_CSE_CX || '').trim();
  const serpApiKey = getSerpApiKeyFromEnv();
  const scrapingBeeKey = String(process.env.SCRAPINGBEE_KEY || '').trim();
  const hasPlaceholderValues =
    /YOUR_.*_HERE/i.test(apiKey) ||
    /YOUR_.*_HERE/i.test(cx) ||
    /^(NO_API_KEY|NO_CX|NONE|N\/A)$/i.test(apiKey) ||
    /^(NO_API_KEY|NO_CX|NONE|N\/A)$/i.test(cx);
  const canUseCseApi = Boolean(apiKey && cx && !hasPlaceholderValues);
  const hasSerpApiKey = Boolean(
    serpApiKey &&
    !/YOUR_.*_HERE/i.test(serpApiKey) &&
    !/^(NO_API_KEY|NONE|N\/A)$/i.test(serpApiKey)
  );
  const canUseDdgFallback = Boolean(CONFIG.DDG_FALLBACK_ENABLED);
  const serpApiEnabledForRun = Boolean(CONFIG.SERPAPI_ENABLED || hasSerpApiKey);
  const canUseSerpApi = Boolean(serpApiEnabledForRun && hasSerpApiKey);
  const { engine: serpApiEngine } = getSerpApiEngineConfig();
  const useSerpApiFirst = Boolean(canUseSerpApi && (serpApiEngine === 'duckduckgo' || linkedinJobsOnly));
  const canUseScrapingBee = Boolean(CONFIG.SCRAPINGBEE_ENABLED && scrapingBeeKey && !/YOUR_.*_HERE/i.test(scrapingBeeKey));
  const useHtmlFallback = Boolean(CONFIG.GOOGLE_WEB_FALLBACK_HTML_ENABLED);

  if (!canUseCseApi && !canUseSerpApi && !canUseScrapingBee && !useHtmlFallback) {
    console.warn('  ⚠ Google Web source skipped: set GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX, or SERPAPI_KEY / VALUE_SERP_KEY, or SCRAPINGBEE_KEY, or enable GOOGLE_WEB_FALLBACK_HTML_ENABLED');
    return [];
  }

  if (useSerpApiFirst) {
    console.log(`  • Google Web mode: SerpAPI (${serpApiEngine}, priority)`);
  } else if (canUseCseApi) {
    console.log('  • Google Web mode: CSE API');
  } else if (canUseSerpApi) {
    console.log(`  • Google Web mode: SerpAPI (${serpApiEngine})`);
  } else if (canUseScrapingBee) {
    console.log('  • Google Web mode: ScrapingBee');
  } else {
    console.log('  • Google Web mode: HTML fallback (no API key/CX found)');
  }

  let serpApiFallbackNoticeShown = false;

  const fetchGoogleProviderItems = async ({ query, num }) => {
    const providers = [];

    if (useSerpApiFirst && canUseSerpApi) providers.push('serpapi');
    if (canUseCseApi) providers.push('cse');
    if (!useSerpApiFirst && canUseSerpApi) providers.push('serpapi');
    if (canUseScrapingBee) providers.push('scrapingbee');
    if (useHtmlFallback) providers.push('html');

    const uniqueProviders = [...new Set(providers)];

    for (const provider of uniqueProviders) {
      let items = [];

      if (provider === 'serpapi') {
        items = await fetchSerpApiResults({ apiKey: serpApiKey, query, num });
        if (!items.length && canUseCseApi && !serpApiFallbackNoticeShown) {
          serpApiFallbackNoticeShown = true;
          console.warn('  ⚠ SerpAPI returned 0 candidates; falling back to Google CSE/HTML providers for this run.');
        }
      } else if (provider === 'cse') {
        items = await fetchGoogleCustomSearchResults({ apiKey, cx, query, num });
      } else if (provider === 'scrapingbee') {
        items = await fetchScrapingBeeGoogleResults({ apiKey: scrapingBeeKey, query, num });
      } else {
        items = await fetchGoogleHtmlSearchResults({ query, num });
      }

      if (Array.isArray(items) && items.length > 0) {
        return items;
      }
    }

    return [];
  };

  const maxQueryTerms = Number(CONFIG.GOOGLE_WEB_MAX_QUERY_TERMS) || 0;
  const limitedQueries = maxQueryTerms > 0
    ? (queryDefs || []).slice(0, maxQueryTerms)
    : (queryDefs || []);
  const siteSweepMode = shouldUseSiteSweepMode(process.argv);
  const siteSweepTargets = siteSweepMode
    ? SITE_SWEEP_TARGETS.slice(0, Math.max(0, Number(CONFIG.SITE_SWEEP_MAX_SITES) || 0))
    : [];
  const siteSweepQueryCap = Math.max(1, Number(CONFIG.SITE_SWEEP_MAX_QUERY_TERMS) || 1);
  const siteSweepQueries = siteSweepMode
    ? limitedQueries.slice(0, siteSweepQueryCap)
    : [];
  const maxCompanies = Math.max(0, Number(CONFIG.GOOGLE_WEB_MAX_COMPANIES) || 0);
  const enableGoogleCompanySweeps = process.argv.includes('--google-company-sweeps');
  const targetCompanies = (genericOnly || !enableGoogleCompanySweeps)
    ? []
    : [...new Set((CONFIG.GOOGLE_WEB_TARGET_COMPANIES || []).map((company) => String(company || '').trim()).filter(Boolean))]
        .slice(0, maxCompanies || undefined);
  const normalizedCompanyTerms = new Set([
    ...targetCompanies.map((company) => normalizeText(company)),
    ...EMPLOYER_NAME_TERMS.map((company) => normalizeText(company)),
  ].filter(Boolean));

  const googleDebugStats = {
    queries: 0,
    fetched: 0,
    parsed: 0,
    linkedinUrl: 0,
    kept: 0,
    rescueBing: 0,
    rescueProxy: 0,
    rescueDdg: 0,
  };

  const tasks = [];
  const companyKeywordOnlyTasksSeen = new Set(); // tracks keyword terms that already have a keyword-only sweep task
  const linkedinDirectOnly = shouldUseLinkedinDirectOnlyMode(process.argv);
  const linkedinPerQueryLimit = linkedinJobsOnly
    ? Math.max(
        Number(CONFIG.GOOGLE_WEB_RESULTS_PER_QUERY) || 10,
        Math.min(Number(CONFIG.BING_RSS_MAX_RESULTS) || 200, 2000)
      )
    : Number(CONFIG.GOOGLE_WEB_RESULTS_PER_QUERY) || 10;

  for (const q of limitedQueries) {
    const term = q?.query || q?.title || '';
    if (!term) continue;
    const termNorm = normalizeText(term);
    const isCompanyLikeQuery = normalizedCompanyTerms.has(termNorm);

    const genericQuery = buildGoogleWebQuery({
      term,
      linkedinJobsOnly,
      filterPdfLinks,
    });
    tasks.push(async () => {
      try {
        const items = await fetchGoogleProviderItems({
          query: genericQuery,
          num: linkedinPerQueryLimit,
        });

        let parsedJobs = items
          .map(item => parseGoogleResultItem(item, q.title || q.query))
          .filter(Boolean)
          .filter((job) => linkedinJobsOnly ? (linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || '')) : true);

        if (linkedinJobsOnly) {
          const parsedAll = items
            .map(item => parseGoogleResultItem(item, q.title || q.query))
            .filter(Boolean);
          const linkedinUrlJobs = parsedAll
            .filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || ''));
          googleDebugStats.queries += 1;
          googleDebugStats.fetched += items.length;
          googleDebugStats.parsed += parsedAll.length;
          googleDebugStats.linkedinUrl += linkedinUrlJobs.length;
        }

        if (linkedinJobsOnly && !linkedinDirectOnly) {
          parsedJobs = preferLinkedInIndividualJobs(parsedJobs);
        }

        if (linkedinJobsOnly && parsedJobs.length === 0) {
          const bingItems = await fetchBingRssSearchResults({
            query: genericQuery,
            num: linkedinPerQueryLimit,
          });

          const bingParsed = bingItems
            .map(item => parseGoogleResultItem(item, q.title || q.query))
            .filter(Boolean)
            .filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || ''));

          const bingPreferred = !linkedinDirectOnly
            ? preferLinkedInIndividualJobs(bingParsed)
            : bingParsed;

          if (bingPreferred.length > 0) {
            console.log(`  • LinkedIn rescue via Bing RSS: ${bingPreferred.length} for ${shortGoogleQueryLabel(genericQuery)}`);
            parsedJobs = bingPreferred;
            googleDebugStats.rescueBing += bingPreferred.length;
          }
        }

        if (linkedinJobsOnly && parsedJobs.length === 0) {
          const proxyItems = await fetchGoogleProxySearchResults({
            query: genericQuery,
            num: linkedinPerQueryLimit,
          });

          const proxyParsed = proxyItems
            .map(item => parseGoogleResultItem(item, q.title || q.query))
            .filter(Boolean)
            .filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || ''));

          const proxyPreferred = !linkedinDirectOnly
            ? preferLinkedInIndividualJobs(proxyParsed)
            : proxyParsed;

          if (proxyPreferred.length > 0) {
            console.log(`  • LinkedIn rescue via Google proxy: ${proxyPreferred.length} for ${shortGoogleQueryLabel(genericQuery)}`);
            parsedJobs = proxyPreferred;
            googleDebugStats.rescueProxy += proxyPreferred.length;
          }
        }

        if (canUseDdgFallback && linkedinJobsOnly && parsedJobs.length === 0) {
          const ddgItems = await fetchDuckDuckGoHtmlResults({
            query: genericQuery,
            num: linkedinPerQueryLimit,
          });

          const ddgParsed = ddgItems
            .map(item => parseGoogleResultItem(item, q.title || q.query))
            .filter(Boolean)
            .filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || ''));

          const ddgPreferred = !linkedinDirectOnly
            ? preferLinkedInIndividualJobs(ddgParsed)
            : ddgParsed;

          if (ddgPreferred.length > 0) {
            console.log(`  • LinkedIn rescue via DuckDuckGo: ${ddgPreferred.length} for ${shortGoogleQueryLabel(genericQuery)}`);
            parsedJobs = ddgPreferred;
            googleDebugStats.rescueDdg += ddgPreferred.length;
          }
        }

        if (linkedinJobsOnly) {
          googleDebugStats.kept += parsedJobs.length;
          console.log(`  • LinkedIn query counters: fetched=${items.length}, parsed=${items.map(item => parseGoogleResultItem(item, q.title || q.query)).filter(Boolean).length}, linkedinUrl=${items.map(item => parseGoogleResultItem(item, q.title || q.query)).filter(Boolean).filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || '')).length}, kept=${parsedJobs.length}`);
        }

        console.log(`  • Google generic query jobs: ${parsedJobs.length}/${items.length} for ${shortGoogleQueryLabel(genericQuery)}`);
        return parsedJobs;
      } catch (err) {
        console.warn(`  ⚠ Google generic query failed for ${shortGoogleQueryLabel(genericQuery)}: ${String(err?.message || err)}`);
        return [];
      }
    });

    // Open-web keyword sweep — keyword + selected locations only.
    // Runs once per query term (skipped in LinkedIn-only mode).
    if (!linkedinJobsOnly && !isCompanyLikeQuery) {
      const rawTerm = String(term || '').trim();
      const openWebQuery = `${rawTerm} ("Stockholms län" OR "Uppsala län")${filterPdfLinks ? ' -filetype:pdf' : ''}`;
      tasks.push(async () => {
        try {
          const items = await fetchGoogleProviderItems({
            query: openWebQuery,
            num: CONFIG.GOOGLE_WEB_RESULTS_PER_QUERY,
          });

          const parsedJobsRaw = items
            .map(item => parseGoogleResultItem(item, q.title || q.query))
            .filter(Boolean);
          const parsedJobs = parsedJobsRaw.filter((job) => passesLocationFilter(job));
          if (parsedJobsRaw.length !== parsedJobs.length) {
            console.log(`  • Google open-web location filter: ${parsedJobsRaw.length}→${parsedJobs.length}`);
          }
          console.log(`  • Google generic query jobs: ${parsedJobs.length}/${items.length} for ${rawTerm} ("Stockholms län" OR "Uppsala län")`);
          return parsedJobs;
        } catch (err) {
          console.warn(`  ⚠ Google open-web query failed for ${shortGoogleQueryLabel(openWebQuery)}: ${String(err?.message || err)}`);
          return [];
        }
      });
    }

    if (isCompanyLikeQuery) {
      // Company-name terms should be searched directly once (generic query),
      // but should not be cross-combined with other company names.
      continue;
    }

    if (linkedinJobsOnly) {
      // In LinkedIn discovery mode we only run the explicit LinkedIn site query.
      // Company-career queries add non-LinkedIn noise and should be skipped.
      continue;
    }

    for (const company of targetCompanies) {
      // Query A — company + keyword term (opt-in via --google-company-sweeps)
      const baseTermQuery = buildGoogleWebQuery({ term, linkedinJobsOnly: false, filterPdfLinks });
      const companyQuery = `"${company}" ${baseTermQuery}`;

      // Query B — keyword-only location sweep (once per unique keyword term, not per company):
      // Uses the search keyword term + location so results reflect your actual search terms,
      // not company names. Catches postings whose title doesn't contain the role keyword term.
      const companyKeywordOnlyQuery = `${term} ("Stockholms län" OR "Uppsala län")${filterPdfLinks ? ' -filetype:pdf' : ''}`;

      const makeCompanyTask = (queryStr) => async () => {
        try {
          const items = await fetchGoogleProviderItems({
            query: queryStr,
            num: CONFIG.GOOGLE_WEB_RESULTS_PER_QUERY,
          });

          const parsedJobs = items
            .map(item => parseGoogleResultItem(item, q.title || q.query, company))
            .filter(Boolean);

          console.log(`  • Google company query jobs: ${parsedJobs.length}/${items.length} for ${shortGoogleQueryLabel(queryStr)}`);
          return parsedJobs;
        } catch (err) {
          console.warn(`  ⚠ Google company query failed for ${shortGoogleQueryLabel(queryStr)}: ${String(err?.message || err)}`);
          return [];
        }
      };

      // Always run term+company query
      tasks.push(makeCompanyTask(companyQuery));

      // Run keyword-only (term+location) sweep once per keyword term across all companies
      if (!companyKeywordOnlyTasksSeen.has(term)) {
        companyKeywordOnlyTasksSeen.add(term);
        tasks.push(makeCompanyTask(companyKeywordOnlyQuery));
      }
    }
  }

  if (!tasks.length) return [];

  const results = await pLimit(CONFIG.GOOGLE_WEB_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();

  if (linkedinJobsOnly && googleDebugStats.queries > 0) {
    console.log(`  • LinkedIn totals: queries=${googleDebugStats.queries}, fetched=${googleDebugStats.fetched}, parsed=${googleDebugStats.parsed}, linkedinUrl=${googleDebugStats.linkedinUrl}, kept=${googleDebugStats.kept}, rescue(Bing/Proxy/DDG)=${googleDebugStats.rescueBing}/${googleDebugStats.rescueProxy}/${googleDebugStats.rescueDdg}`);
  }

  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) {
      seen.set(job.id, job);
    } else {
      seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
    }
  }

  return [...seen.values()].map((job) => ({
    ...job,
    matchedQueries: [...new Set(job.matchedQueries || [])],
  }));
}

function parseXmlLocs(xmlText) {
  const locs = [];
  const pattern = /<loc>([^<]+)<\/loc>/g;
  let match;
  while ((match = pattern.exec(String(xmlText || ''))) !== null) {
    const url = String(match[1] || '').trim();
    if (url) locs.push(url);
  }
  return locs;
}

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function stripScriptsAndStyles(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
}

function extractLdJsonObjects(html) {
  const blocks = [];
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = pattern.exec(String(html || ''))) !== null) {
    const raw = decodeHtmlEntities(match[1]);
    if (!raw.trim()) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // ignore malformed block
    }
  }

  return blocks;
}

function findJobPostingObject(node) {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJobPostingObject(item);
      if (found) return found;
    }
    return null;
  }

  if (typeof node !== 'object') return null;

  const type = String(node['@type'] || '').toLowerCase();
  if (type === 'jobposting') return node;

  for (const value of Object.values(node)) {
    const found = findJobPostingObject(value);
    if (found) return found;
  }

  return null;
}

function buildJobbsafariKeywordRegex(queryDefs) {
  const tokens = new Set(JOBBSAFARI_SEED_TERMS.map(slugifyTerm).filter(Boolean));

  for (const q of queryDefs || []) {
    const raw = `${q.title || ''} ${q.query || ''}`;
    const pieces = raw
      .split(/[^\p{L}\p{N}]+/u)
      .map(slugifyTerm)
      .filter(Boolean)
      .filter(part => part.length >= 4);

    for (const part of pieces) {
      tokens.add(part);
      if (tokens.size >= 180) break;
    }
    if (tokens.size >= 180) break;
  }

  if (!tokens.size) return null;

  const escaped = [...tokens]
    .map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .slice(0, 180);

  return new RegExp(`(?:^|-)(${escaped.join('|')})(?:-|$)`, 'i');
}

function buildJobbsafariLocationRegex(locations) {
  const locationTokens = new Set();

  for (const loc of locations || []) {
    const norm = slugifyTerm(loc);
    if (!norm) continue;
    for (const token of norm.split('-')) {
      if (token.length >= 4) locationTokens.add(token);
    }
  }

  ['stockholm', 'uppsala', 'solna', 'sundbyberg', 'vallentuna', 'taby', 'jarfalla'].forEach(token => locationTokens.add(token));

  const escaped = [...locationTokens].map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return escaped.length ? new RegExp(`(?:^|-)(${escaped.join('|')})(?:-|$)`, 'i') : null;
}

function titleFromJobbsafariSlug(url) {
  try {
    const u = new URL(url);
    const slug = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    if (!slug) return 'Okänd tjänst';

    const parts = slug.split('-').filter(Boolean);
    let useful = parts;

    if (parts.length >= 2 && /^\d{6,}$/.test(parts[parts.length - 1])) {
      useful = parts.slice(0, -1);
    }
    if (useful.length >= 2 && /^[a-z]{4,7}$/i.test(useful[useful.length - 1])) {
      useful = useful.slice(0, -1);
    }

    return useful
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
      .trim() || 'Okänd tjänst';
  } catch {
    return 'Okänd tjänst';
  }
}

function inferMatchedQueries(text, queryDefs) {
  const norm = normalizeText(text);
  if (!norm) return [];

  const hits = [];
  for (const q of queryDefs || []) {
    const titleNorm = normalizeText(q.title || '');
    const queryNorm = normalizeText(q.query || '');
    if ((titleNorm && norm.includes(titleNorm)) || (queryNorm && norm.includes(queryNorm))) {
      hits.push(q.title || q.query || 'jobbsafari');
    }
  }

  return [...new Set(hits)].slice(0, 8);
}

function parseIndeedDateLabelToDate(label) {
  const text = normalizeText(label);
  if (!text) return null;

  if (/(just posted|nyss|idag)/i.test(text)) {
    return new Date();
  }

  if (/ig[aå]r/i.test(text) || /1\s+day\s+ago/i.test(text)) {
    return new Date(Date.now() - 86_400_000);
  }

  const dayMatchSv = text.match(/(\d+)\s+dag(?:ar)?\s+sedan/i);
  const dayMatchEn = text.match(/(\d+)\s+days?\s+ago/i);
  const n = Number.parseInt((dayMatchSv || dayMatchEn || [])[1] || '', 10);
  if (Number.isFinite(n) && n >= 0) {
    return new Date(Date.now() - (n * 86_400_000));
  }

  if (/30\+\s*days?\s*ago/i.test(text)) {
    return null; // no date limit — keep the posting, date unknown
  }

  return null;
}

function postedWithinToDays(postedWithinRaw) {
  const value = String(postedWithinRaw || '').trim();
  if (!value || value === 'null') return null; // no date limit

  const m = value.match(/^r(\d+)$/i);
  if (!m) return null;

  const seconds = Number.parseInt(m[1], 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;

  const days = Math.round(seconds / 86_400);
  return Math.max(days, 1);
}

function isWithinPostedWindow(job, postedWithinRaw) {
  const maxDays = postedWithinToDays(postedWithinRaw);
  if (maxDays == null) return true;

  const posted = job?.posted;
  if (!(posted instanceof Date) || Number.isNaN(posted.getTime())) {
    // Jobs from sources that already filter server-side (Platsbanken) or
    // sources that don't expose a date (Teamtailor, FMV, etc.) pass through
    // — we trust the source's own freshness rather than dropping them blindly.
    const source = String(job?.source || '').toLowerCase();
    if (/platsbanken|jobba statligt|teamtailor|fmv|kommunal|centio|indeed/i.test(source)) return true;
    return false;
  }

  const ageDays = (Date.now() - posted.getTime()) / 86_400_000;
  return ageDays <= maxDays;
}

function shouldKeepUndatedLinkedinBypass(job, postedWithinRaw, keepUndatedLinkedin = false) {
  if (isWithinPostedWindow(job, postedWithinRaw)) return true;

  const posted = job?.posted;
  const hasValidPosted = posted instanceof Date && !Number.isNaN(posted.getTime());
  if (hasValidPosted) return false;

  // Keep undated Bing RSS discoveries; Bing often omits posted date metadata.
  const isBingRssSource = collectJobSources(job).some((source) => /bing rss/i.test(String(source || '')));
  if (isBingRssSource) return true;

  if (!keepUndatedLinkedin) return false;

  return isLinkedInJobUrl(job?.url || '');
}

function shouldDropGenericWebListing(job, webIndividualOnly = false) {
  if (!webIndividualOnly) return false;

  const sources = collectJobSources(job);
  const isWebSearchSource = sources.some((s) => /google web|bing rss/i.test(String(s || '')));
  if (!isWebSearchSource) return false;

  const rawUrl = String(job?.url || '').trim();
  if (!rawUrl) return true;

  const urlText = decodeURIComponent(rawUrl).toLowerCase();
  const title = String(job?.title || '').trim();

  const genericUrlPattern = [
    /\/jobs\/?$/i,
    /\/jobs\/(search|collections)\b/i,
    /[?&](keywords|location|geoid|f_tpr|currentjobid|q|query|search|what|where)=/i,
    /\/(search|job-search|jobbsok|jobb-sok|sok|sök)\b/i,
    /\/lediga-jobb\/?$/i,
    /\/tagg\//i,
    /\/yrke\//i,
  ];

  const genericTitlePattern = [
    /^\d{1,4}\+?\s+jobb\b/i,
    /lediga\s+jobb\b/i,
    /jobb\s+f[oö]r\b/i,
  ];

  return genericUrlPattern.some((p) => p.test(urlText)) || genericTitlePattern.some((p) => p.test(title));
}

function mapLocationForPlatsbanken(location) {
  const normalized = normalizeText(location);
  if (normalized.includes('uppsala')) return 'Uppsala län';
  if (normalized.includes('stockholm')) return 'Stockholms län';
  return '';
}

function mapLocationForIndeed(location) {
  const normalized = normalizeText(location);
  if (normalized.includes('uppsala')) return 'Uppsala län';
  if (normalized.includes('stockholm')) return 'Stockholms län';
  return String(location || '').split(',')[0].trim() || 'Stockholms län';
}

function extractJkFromIndeedHref(href) {
  if (!href) return '';
  const match = String(href).match(/[?&]jk=([a-z0-9]+)/i);
  return match ? match[1] : '';
}

function normalizeIndeedHref(href) {
  if (!href) return '';
  const raw = decodeHtmlEntities(href).replace(/\\u0026/g, '&').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/')) return `https://se.indeed.com${raw}`;
  return `https://se.indeed.com/${raw}`;
}

function parseIndeedJobCards(html, queryTitle) {
  const sourceHtml = String(html || '');
  const jobs = [];
  const seenJk = new Set();

  const pushIndeedJob = ({ hrefRaw = '', title = '', company = '', location = '', dateLabel = '', description = '' }) => {
    const href = normalizeIndeedHref(hrefRaw);
    const jk = extractJkFromIndeedHref(href);
    if (!jk || seenJk.has(jk)) return;

    const cleanTitle = stripHTML(title).trim();
    if (!cleanTitle) return;

    seenJk.add(jk);
    jobs.push({
      id: `indeed:${jk}`,
      title: cleanTitle,
      company: stripHTML(company).trim() || 'Okänt',
      location: stripHTML(location).trim(),
      posted: parseIndeedDateLabelToDate(stripHTML(dateLabel).trim()),
      url: href,
      description: stripHTML(description).trim(),
      matchedQueries: [queryTitle].filter(Boolean),
      source: 'Indeed',
    });
  };

  const cardPattern = /<div[^>]*class="[^"]*job_seen_beacon[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
  let card;

  while ((card = cardPattern.exec(sourceHtml)) !== null) {
    const block = card[1];

    const hrefRaw = (block.match(/href="([^"]*(?:\/viewjob\?jk=[^"&]+[^"\s]*|\/rc\/clk\?jk=[^"&]+[^"\s]*))"/i) || [])[1] || '';
    const title =
      (block.match(/aria-label="([^"]+)"/i) || [])[1]
      || (block.match(/<h2[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h2>/i) || [])[1]
      || '';

    const company =
      (block.match(/data-testid="company-name"[^>]*>([\s\S]*?)<\//i) || [])[1]
      || (block.match(/class="[^"]*companyName[^"]*"[^>]*>([\s\S]*?)<\//i) || [])[1]
      || 'Okänt';

    const location =
      (block.match(/data-testid="text-location"[^>]*>([\s\S]*?)<\//i) || [])[1]
      || (block.match(/class="[^"]*companyLocation[^"]*"[^>]*>([\s\S]*?)<\//i) || [])[1]
      || '';

    const dateLabel =
      (block.match(/data-testid="myJobsStateDate"[^>]*>([\s\S]*?)<\//i) || [])[1]
      || (block.match(/class="[^"]*date[^"]*"[^>]*>([\s\S]*?)<\//i) || [])[1]
      || '';

    const description =
      (block.match(/<div[^>]*class="[^"]*job-snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1]
      || '';

    pushIndeedJob({ hrefRaw, title, company, location, dateLabel, description });
  }

  // Fallback parser: newer Indeed SERP markup can omit job_seen_beacon wrappers.
  if (jobs.length === 0) {
    const linkPattern = /<a[^>]+href="([^"]*(?:\/viewjob\?jk=[^"&]+[^"\s]*|\/rc\/clk\?jk=[^"&]+[^"\s]*))"[^>]*>([\s\S]*?)<\/a>/gi;
    let linkMatch;

    while ((linkMatch = linkPattern.exec(sourceHtml)) !== null) {
      const hrefRaw = linkMatch[1] || '';
      const anchorHtml = linkMatch[2] || '';
      const title = stripHTML(anchorHtml).trim();
      if (!title || title.length < 2) continue;

      const start = Math.max(0, linkMatch.index - 700);
      const end = Math.min(sourceHtml.length, linkMatch.index + linkMatch[0].length + 1500);
      const near = sourceHtml.slice(start, end);

      const company =
        (near.match(/data-testid="company-name"[^>]*>([\s\S]*?)<\//i) || [])[1]
        || (near.match(/class="[^"]*companyName[^"]*"[^>]*>([\s\S]*?)<\//i) || [])[1]
        || 'Okänt';

      const location =
        (near.match(/data-testid="text-location"[^>]*>([\s\S]*?)<\//i) || [])[1]
        || (near.match(/class="[^"]*companyLocation[^"]*"[^>]*>([\s\S]*?)<\//i) || [])[1]
        || '';

      const dateLabel =
        (near.match(/data-testid="myJobsStateDate"[^>]*>([\s\S]*?)<\//i) || [])[1]
        || (near.match(/class="[^"]*date[^"]*"[^>]*>([\s\S]*?)<\//i) || [])[1]
        || '';

      const description =
        (near.match(/<div[^>]*class="[^"]*job-snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1]
        || '';

      pushIndeedJob({ hrefRaw, title, company, location, dateLabel, description });
    }
  }

  return jobs;
}

async function fetchIndeedJobs({ queryDefs, locations, postedWithin, logPrefix = 'Indeed direct fetch' }) {
  if (!CONFIG.INDEED_ENABLED) return [];

  const days = postedWithinToDays(postedWithin);
  const limitedQueryDefs = (queryDefs || []).slice(0, CONFIG.INDEED_MAX_QUERY_TERMS);
  const locationTerms = [...new Set((locations || []).map(mapLocationForIndeed).filter(Boolean))];
  const plannedRequests = limitedQueryDefs.length * locationTerms.length * Math.max(1, CONFIG.INDEED_PAGES_PER_QUERY);
  let blockedResponses = 0;
  let requestErrors = 0;
  let emptyParsedResponses = 0;
  let parsedCardCount = 0;
  const errorSamples = [];

  const tasks = limitedQueryDefs.flatMap((q) =>
    locationTerms.flatMap((locationTerm) =>
      Array.from({ length: CONFIG.INDEED_PAGES_PER_QUERY }, (_, page) => async () => {
        const start = page * 10;
        const params = new URLSearchParams({
          q: q.query || q.title || '',
          l: locationTerm,
          sort: 'date',
          start: String(start),
        });

        const url = `https://se.indeed.com/jobs?${params.toString()}`;
        let html = '';
        try {
          html = await fetchTextUrl(url);
        } catch (err) {
          requestErrors += 1;
          const message = String(err?.message || err || 'unknown error');
          if (/HTTP\s*(403|429)|access denied|forbidden|captcha|challenge|robot|verify/i.test(message)) {
            blockedResponses += 1;
          }
          if (errorSamples.length < 3) {
            errorSamples.push(message);
          }
          return [];
        }

        if (/security check|verify you are a human|additional verification required|access denied|challenge|captcha|robot|cf-chl|ray id/i.test(html)) {
          blockedResponses += 1;
          return [];
        }

        const parsed = parseIndeedJobCards(html, q.title);
        parsedCardCount += parsed.length;
        if (!parsed.length) {
          emptyParsedResponses += 1;
        }

        return parsed;
      })
    )
  );

  if (!tasks.length) return [];

  const results = await pLimit(CONFIG.INDEED_CONCURRENCY, tasks);
  const allJobs = results
    .filter(batch => Array.isArray(batch))
    .flat();
  const matchedQueryRows = allJobs.filter((job) => (job?.matchedQueries || []).length > 0).length;

  console.log(`  • ${logPrefix} requests: ${plannedRequests}`);
  console.log(`  • ${logPrefix} parsed cards: ${parsedCardCount}`);
  console.log(`  • ${logPrefix} unique candidates: ${allJobs.length}`);
  console.log(`  • ${logPrefix} candidates with matchedQueries > 0: ${matchedQueryRows}`);

  if (allJobs.length === 0 && (blockedResponses > 0 || requestErrors > 0 || emptyParsedResponses > 0)) {
    console.warn(`  ⚠ Indeed returned anti-bot/challenge pages (${blockedResponses} request(s)); no Indeed jobs parsed in this run.`);
    if (requestErrors > 0) {
      console.warn(`  ⚠ Indeed request errors: ${requestErrors}`);
    }
    if (emptyParsedResponses > 0) {
      console.warn(`  ⚠ Indeed empty HTML parses: ${emptyParsedResponses}`);
    }
    if (errorSamples.length > 0) {
      console.warn(`  ⚠ Indeed error samples: ${errorSamples.join(' | ')}`);
    }
    console.warn('  ℹ Tip: completing "I am human" in a browser tab may not carry over to Node fetch requests unless the same session/cookies are reused.');
  }

  const seen = new Map();
  for (const job of allJobs) {
    if (!job || !job.id) continue;
    if (!seen.has(job.id)) {
      seen.set(job.id, job);
      continue;
    }

    const existing = seen.get(job.id);
    existing.matchedQueries.push(...(job.matchedQueries || []));
  }

  return [...seen.values()].map((job) => ({
    ...job,
    matchedQueries: [...new Set(job.matchedQueries || [])],
  }));
}

async function fetchTextUrl(url, timeoutMs = CONFIG.TIMEOUT_MS) {
  // Public LinkedIn job pages (/jobs/search, /jobs/view) are accessible
  // without login and are indexed by Google — allow fetching them directly.
  // All other linkedin.com pages (profiles, company, learning…) are blocked.
  if (isLinkedInUrl(url) && !isLinkedInJobUrl(url)) {
    throw new Error('LinkedIn non-job page blocked (only /jobs/* pages are allowed)');
  }

  await applyRequestPacing();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xml,text/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
      },
    });

    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') throw new Error('Request timed out');
    throw err;
  }
}

async function applyRequestPacing() {
  const minDelay = Math.max(0, Number(CONFIG.REQUEST_MIN_DELAY_MS) || 0);
  const maxDelayRaw = Number(CONFIG.REQUEST_MAX_DELAY_MS);
  const maxDelay = Number.isFinite(maxDelayRaw)
    ? Math.max(minDelay, maxDelayRaw)
    : minDelay;

  const waitMs = minDelay === maxDelay
    ? minDelay
    : Math.floor(Math.random() * (maxDelay - minDelay + 1)) + minDelay;

  if (waitMs > 0) {
    await sleep(waitMs);
  }
}

async function fetchJsonUrl(url, timeoutMs = CONFIG.TIMEOUT_MS) {
  const text = await fetchTextUrl(url, timeoutMs);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parsePlatsbankenHit(hit, queryTitle) {
  if (!hit || !hit.id) return null;

  const id = `platsbanken:${hit.id}`;
  const title = String(hit.headline || '').trim();
  if (!title) return null;

  const employerName = String(hit?.employer?.name || hit?.employer?.workplace || '').trim();
  const city = String(hit?.workplace_address?.city || '').trim();
  const region = String(hit?.workplace_address?.region || '').trim();
  const location = [city, region].filter(Boolean).join(', ');

  const postedRaw = String(hit.publication_date || '').trim();
  const posted = postedRaw ? new Date(postedRaw) : null;

  const descriptionText = String(hit?.description?.text || hit?.description?.text_formatted || '').trim();

  return {
    id,
    title,
    company: employerName || 'Okänt',
    location,
    posted: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    url: String(hit.webpage_url || `https://arbetsformedlingen.se/platsbanken/annonser/${hit.id}`),
    description: descriptionText,
    matchedQueries: [queryTitle].filter(Boolean),
    source: 'Platsbanken',
  };
}

async function fetchPlatsbankenJobs({
  queryDefs,
  postedWithin,
  locations,
  fetchAll = false,
  pagesPerQueryOverride = null,
  limitOverride = null,
}) {
  if (!CONFIG.PLATSBANKEN_ENABLED) return [];

  const defaultPages = Math.max(1, Number(CONFIG.PLATSBANKEN_PAGES_PER_QUERY) || 1);
  const pagesPerQuery = Math.max(
    1,
    Number.isFinite(pagesPerQueryOverride)
      ? Math.trunc(pagesPerQueryOverride)
      : defaultPages
  );

  const defaultLimit = Number(CONFIG.PLATSBANKEN_LIMIT) || 50;
  const chosenLimit = Number.isFinite(limitOverride)
    ? Math.trunc(limitOverride)
    : defaultLimit;
  // API hard cap per page is 100 — do not exceed or the API silently clamps/errors.
  // Use PLATSBANKEN_PAGES_PER_QUERY to sweep more results via pagination.
  const limit = Math.min(Math.max(1, chosenLimit), 100);

  // Jobtechdev API region-concept-id values for target regions.
  // These are stable ontology IDs — Stockholms län = 01, Uppsala län = 03.
  // Using the correct `region` param (not `municipality-concept-id`) ensures
  // the API filters server-side; many ads only list city name, not "Stockholms län".
  const REGION_CONCEPT_IDS = [
    '01', // Stockholms län
    '03', // Uppsala län
  ];

  let effectiveQueryDefs = (queryDefs || []).slice(0, CONFIG.PLATSBANKEN_MAX_QUERY_TERMS);

  if (fetchAll) {
    // Important: using county names as q-terms is too restrictive and can
    // drastically undercount (many ads don't include "Stockholms län" in text).
    // Use region concept IDs instead — API filters server-side.
    // In fetchAll mode we auto-paginate until the API returns 0 hits.
    effectiveQueryDefs = [{
      title: 'platsbanken-all',
      query: '',
      _autoPageAll: true,
    }];
  }

  // Always add a blank-query region sweep (in addition to keyword queries) to
  // capture all postings in Stockholms/Uppsala län. Many ads don't contain the
  // exact keyword term in their text but are still relevant — this sweep ensures
  // we see all 500–700 ads the API has for the two regions and let the scoring/
  // filtering stage decide what's relevant. Skipped only in fetchAll mode (redundant).
  if (!fetchAll) {
    effectiveQueryDefs = [
      ...effectiveQueryDefs,
      { title: 'platsbanken-region-sweep', query: '', _autoPageAll: true },
    ];
  }

  // Auto-paginate mode for fetchAll (--platsbanken-all): keep fetching pages
  // until the API returns 0 hits or we exceed a safety cap.
  const autoPageAllDefs = effectiveQueryDefs.filter(q => q?._autoPageAll);
  const normalDefs = effectiveQueryDefs.filter(q => !q?._autoPageAll);

  const tasks = normalDefs.flatMap((q) =>
    Array.from({ length: pagesPerQuery }, (_, page) => async () => {
      const offset = page * limit;

      // Build published-after: use a rolling window based on postedWithin
      // but always allow fetching up to today (no future cutoff).
      // If postedWithin is null we fetch all; otherwise clamp to window.
      let publishedAfterParam = '';
      if (postedWithin) {
        const maxDays = postedWithinToDays(postedWithin);
        if (maxDays != null && maxDays > 0) {
          const since = new Date(Date.now() - maxDays * 86_400_000);
          publishedAfterParam = since.toISOString().slice(0, 10); // YYYY-MM-DD
        }
      }

      const params = new URLSearchParams({
        q: String(q?.query ?? '').trim(),
        limit: String(limit),
        offset: String(offset),
        sort: 'pubdate-desc',
      });
      if (publishedAfterParam) {
        params.set('published-after', publishedAfterParam);
      }
      // Append one region param per target county (URLSearchParams.append keeps duplicates)
      for (const regionId of REGION_CONCEPT_IDS) {
        params.append('region', regionId);
      }

      const url = `https://jobsearch.api.jobtechdev.se/search?${params.toString()}`;
      const data = await fetchJsonUrl(url);
      const hits = Array.isArray(data?.hits) ? data.hits : [];

      if (!hits.length) return [];

      return hits
        .map(hit => parsePlatsbankenHit(hit, q.title))
        .filter(Boolean);
    })
  );

  if (!tasks.length && !autoPageAllDefs.length) return [];

  // Auto-paginate fetchAll queries: exhaust API until 0 hits (max 2000 safety cap)
  const autoPageAllJobs = [];
  for (const q of autoPageAllDefs) {
    let publishedAfterParam = '';
    if (postedWithin) {
      const maxDays = postedWithinToDays(postedWithin);
      if (maxDays != null && maxDays > 0) {
        const since = new Date(Date.now() - maxDays * 86_400_000);
        publishedAfterParam = since.toISOString().slice(0, 10);
      }
    }
    let pageOffset = 0;
    const maxAutoPages = 40; // 40 × 100 = 4000 results safety cap
    for (let autoPage = 0; autoPage < maxAutoPages; autoPage++) {
      const params = new URLSearchParams({
        q: '',
        limit: '100',
        offset: String(pageOffset),
        sort: 'pubdate-desc',
      });
      if (publishedAfterParam) params.set('published-after', publishedAfterParam);
      for (const regionId of REGION_CONCEPT_IDS) params.append('region', regionId);
      try {
        const url = `https://jobsearch.api.jobtechdev.se/search?${params.toString()}`;
        const data = await fetchJsonUrl(url);
        const hits = Array.isArray(data?.hits) ? data.hits : [];
        if (!hits.length) break;
        for (const hit of hits) {
          const job = parsePlatsbankenHit(hit, q.title);
          if (job) autoPageAllJobs.push(job);
        }
        if (hits.length < 100) break; // last page
        pageOffset += 100;
      } catch {
        break;
      }
    }
    console.log(`  • Platsbanken auto-paginated (${q.title || 'sweep'}): ${autoPageAllJobs.length} raw hits`);
  }

  const results = await pLimit(CONFIG.PLATSBANKEN_CONCURRENCY, tasks);
  const allJobs = [...results.filter(Array.isArray).flat(), ...autoPageAllJobs];

  const seen = new Map();
  for (const job of allJobs) {
    if (!job || !job.id) continue;
    if (!seen.has(job.id)) {
      seen.set(job.id, job);
    } else {
      seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
    }
  }

  return [...seen.values()].map((job) => ({
    ...job,
    matchedQueries: [...new Set(job.matchedQueries || [])],
  }));
}

function parseChefsjobbJobCards(html, queryTitle) {
  const jobs = [];
  const str = String(html || '');

  if (/verify you are a human|access denied|cf-chl|hcaptcha|g-recaptcha/i.test(str)) return [];

  const allLinks = [...str.matchAll(/<a\s[^>]*href="([^"]*#redirect:\/jobb\/([a-z0-9]+)\/([^?"]+)(?:\?[^"]*?)?)"[^>]*>([\s\S]*?)<\/a>/gi)];

  for (const link of allLinks) {
    const [fullMatch, , jobId, slug, rawTitle] = link;
    const title = rawTitle.replace(/<[^>]+>/g, '').trim();
    if (!title) continue;

    const afterPos = link.index + fullMatch.length;
    const context = str.slice(afterPos, afterPos + 600);

    const companyM = context.match(/^([\s\S]{2,80?}?)(?=\s*(?:Annons\s*)?<a[^>]*chefsjobb\.nu\/lediga-jobb)/i);
    const company = companyM
      ? companyM[1].replace(/<[^>]+>/g, '').replace(/Annons/g, '').trim().replace(/\s+/g, ' ')
      : 'Okänt';

    const locationM = context.match(/lediga-jobb\/([^#"]+)#sl"[^>]*>([^<]+)<\/a>/i);
    const location = locationM ? locationM[2].trim() : '';

    const url = `https://ledigajobb.se/jobb/${jobId}/${slug}`;
    const id = `chefsjobb:${jobId}`;

    jobs.push({
      id,
      title,
      company,
      location,
      posted: null,
      url,
      description: '',
      matchedQueries: [queryTitle].filter(Boolean),
      source: 'Chefsjobb',
    });
  }

  return jobs;
}

async function fetchChefsjobbJobs({ queryDefs }) {
  if (!CONFIG.CHEFSJOBB_ENABLED) return [];

  const sweepPages = Math.max(1, Number(CONFIG.CHEFSJOBB_SWEEP_PAGES) || 1);
  const tasks = Array.from({ length: sweepPages }, (_, page) => async () => {
    const url = page === 0
      ? 'https://chefsjobb.nu/lediga-jobb'
      : `https://chefsjobb.nu/lediga-jobb/${page + 1}`;
    try {
      const html = await fetchTextUrl(url);
      return parseChefsjobbJobCards(html, null);
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.CHEFSJOBB_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();

  const seen = new Map();
  for (const job of allJobs) {
    if (!job || !job.id) continue;
    if (!seen.has(job.id)) {
      seen.set(job.id, job);
    } else {
      seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
    }
  }

  return [...seen.values()].map((job) => ({
    ...job,
    matchedQueries: [...new Set(job.matchedQueries || [])],
  }));
}

async function fetchJobbsafariJobs({ queryDefs, locations }) {
  if (!CONFIG.JOBBSAFARI_ENABLED) return [];

  const keywordRegex = buildJobbsafariKeywordRegex(queryDefs);
  const locationRegex = buildJobbsafariLocationRegex(locations);

  try {
    const indexXml = await fetchTextUrl('https://jobbsafari.se/sitemap-jobentries.xml');
    const sitemapUrls = parseXmlLocs(indexXml)
      .filter(url => /\/sitemap-jobentries\//.test(url))
      .slice(0, CONFIG.JOBBSAFARI_MAX_SITEMAP_CHUNKS);

    if (!sitemapUrls.length) return [];

    const sitemapResults = await pLimit(
      CONFIG.JOBBSAFARI_CONCURRENCY,
      sitemapUrls.map((sitemapUrl) => async () => {
        try {
          const xml = await fetchTextUrl(sitemapUrl);
          return parseXmlLocs(xml).filter(url => /\/jobb\//.test(url));
        } catch {
          return [];
        }
      })
    );

    const allJobUrls = [...new Set(sitemapResults.flat())];
    const filteredBySlug = allJobUrls.filter((jobUrl) => {
      const slug = slugifyTerm(jobUrl.split('/').filter(Boolean).pop() || '');
      if (!slug) return false;

      const keywordHit = keywordRegex ? keywordRegex.test(slug) : true;

      // Do not require location token in slug.
      // Many valid Jobbsafari ads omit city/län in URL slug and were dropped.
      return keywordHit;
    });

    const candidateUrls = filteredBySlug.slice(0, CONFIG.JOBBSAFARI_MAX_CANDIDATE_URLS);
    const detailUrls = candidateUrls.slice(0, CONFIG.JOBBSAFARI_MAX_DETAIL_FETCH);

    const jobs = [];
    const detailResults = await pLimit(
      CONFIG.JOBBSAFARI_CONCURRENCY,
      detailUrls.map((jobUrl) => async () => {
        try {
          const html = await fetchTextUrl(jobUrl);

          const ldBlocks = extractLdJsonObjects(html);
          const posting = findJobPostingObject(ldBlocks);
          const cleanedHtml = stripScriptsAndStyles(html);

          const title = posting?.title
            || stripHTML((cleanedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '')
            || titleFromJobbsafariSlug(jobUrl);

          const company = posting?.hiringOrganization?.name
            || stripHTML((cleanedHtml.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i) || [])[1] || '')
            || 'Okänt';

          const location = posting?.jobLocation?.address?.addressLocality
            || (Array.isArray(posting?.jobLocation)
              ? posting.jobLocation
                  .map(item => item?.address?.addressLocality || item?.name || '')
                  .find(Boolean)
              : '')
            || stripHTML((cleanedHtml.match(/\b(Stockholm|Uppsala|Solna|Sundbyberg|Vallentuna|Täby|Järfälla)\b/i) || [])[0] || '');

          const dateRaw = posting?.datePosted
            || (cleanedHtml.match(/<meta[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i) || [])[1]
            || '';

          const posted = dateRaw ? new Date(dateRaw) : null;

          const description = posting?.description
            ? stripHTML(posting.description)
            : stripHTML((cleanedHtml.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i) || [])[1] || '');

          const textForMatching = `${title} ${company} ${location} ${description}`;
          const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);

          const idFromUrl = (jobUrl.match(/-(\d{6,})$/) || [])[1] || slugifyTerm(jobUrl).slice(-16);

          return {
            id: `jobbsafari:${idFromUrl}`,
            title,
            company,
            location,
            posted: posted && !Number.isNaN(posted.getTime()) ? posted : null,
            url: jobUrl,
            description,
            matchedQueries,
            source: 'Jobbsafari',
          };
        } catch {
          return null;
        }
      })
    );

    for (const job of detailResults) {
      if (!job) continue;
      jobs.push(job);
    }

    return jobs;
  } catch {
    return [];
  }
}

// ─── MONSTER.SE ───────────────────────────────────────────────────────────────

async function fetchMonsterJobs({ queryDefs }) {
  if (!CONFIG.MONSTER_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.MONSTER_MAX_QUERY_TERMS);
  const tasks = limited.flatMap(q =>
    Array.from({ length: CONFIG.MONSTER_PAGES_PER_QUERY }, (_, page) => async () => {
      try {
        const term = encodeURIComponent(q.query || q.title || '');
        const url = `https://www.monster.se/jobb/sok?q=${term}&where=Sverige&page=${page + 1}`;
        const html = await fetchTextUrl(url);
        if (!html || /verify you are human|captcha|access denied/i.test(html)) return [];

        const jobs = [];
        const cardPattern = /<article[^>]*class="[^"]*job-search-card[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
        let m;
        while ((m = cardPattern.exec(html)) !== null) {
          const card = m[1];
          const titleM = card.match(/<h2[^>]*class="[^"]*title[^"]*"[^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>/i)
            || card.match(/<a[^>]*class="[^"]*job-title[^"]*"[^>]*>([^<]+)<\/a>/i);
          const title = titleM ? titleM[1].trim() : '';
          if (!title) continue;

          const companyM = card.match(/<div[^>]*class="[^"]*company[^"]*"[^>]*>([^<]+)<\/div>/i)
            || card.match(/<span[^>]*class="[^"]*name[^"]*"[^>]*>([^<]+)<\/span>/i);
          const company = companyM ? companyM[1].trim() : 'Okänt';

          const locationM = card.match(/<div[^>]*class="[^"]*location[^"]*"[^>]*>([^<]+)<\/div>/i);
          const location = locationM ? locationM[1].trim() : 'Sverige';

          const urlM = card.match(/href="(https?:\/\/[^"]*monster\.se\/[^"]*jobb[^"]+)"/i)
            || card.match(/href="(\/jobb\/[^"]+)"/i);
          const jobUrl = urlM
            ? (urlM[1].startsWith('http') ? urlM[1] : `https://www.monster.se${urlM[1]}`)
            : url;

          const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
          const textForMatching = `${title} ${company} ${location}`;
          const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);

          jobs.push({
            id: `monster:${idSlug}`,
            title,
            company,
            location,
            posted: null,
            url: jobUrl,
            description: '',
            matchedQueries,
            source: 'Monster',
          });
        }
        return jobs;
      } catch {
        return [];
      }
    })
  );

  const results = await pLimit(CONFIG.MONSTER_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── KARRIAR.SE ───────────────────────────────────────────────────────────────

async function fetchKarriarJobs({ queryDefs }) {
  if (!CONFIG.KARRIAR_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.KARRIAR_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://karriar.se/lediga-jobb?q=${term}&l=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      const jobs = [];
      const cardPattern = /<li[^>]*class="[^"]*job-listing[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
      let m;
      while ((m = cardPattern.exec(html)) !== null) {
        const card = m[1];
        const titleM = card.match(/<a[^>]*class="[^"]*job-title[^"]*"[^>]*>([^<]+)<\/a>/i)
          || card.match(/<h2[^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
        const title = titleM ? titleM[1].trim() : '';
        if (!title) continue;

        const companyM = card.match(/<span[^>]*class="[^"]*company[^"]*"[^>]*>([^<]+)<\/span>/i);
        const company = companyM ? companyM[1].trim() : 'Okänt';

        const locationM = card.match(/<span[^>]*class="[^"]*location[^"]*"[^>]*>([^<]+)<\/span>/i);
        const location = locationM ? locationM[1].trim() : 'Sverige';

        const urlM = card.match(/href="(https?:\/\/karriar\.se\/[^"]+)"/i)
          || card.match(/href="(\/[^"]+jobb[^"]+)"/i);
        const jobUrl = urlM
          ? (urlM[1].startsWith('http') ? urlM[1] : `https://karriar.se${urlM[1]}`)
          : url;

        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        const textForMatching = `${title} ${company} ${location}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);

        jobs.push({
          id: `karriar:${idSlug}`,
          title,
          company,
          location,
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries,
          source: 'Karriar',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.KARRIAR_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── JOBBET.SE ────────────────────────────────────────────────────────────────

async function fetchJobbetJobs({ queryDefs }) {
  if (!CONFIG.JOBBET_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.JOBBET_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://www.jobbet.se/jobb/?q=${term}&region=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      const jobs = [];
      const cardPattern = /<div[^>]*class="[^"]*job[^"]*"[^>]*data-job-id="(\d+)"[^>]*>([\s\S]*?)<\/div>/gi;
      let m;
      while ((m = cardPattern.exec(html)) !== null) {
        const [, jobId, card] = m;
        const titleM = card.match(/<h\d[^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>/i)
          || card.match(/<a[^>]*class="[^"]*title[^"]*"[^>]*>([^<]+)<\/a>/i);
        const title = titleM ? titleM[1].trim() : '';
        if (!title) continue;

        const companyM = card.match(/<span[^>]*class="[^"]*company[^"]*"[^>]*>([^<]+)<\/span>/i)
          || card.match(/<strong[^>]*>([^<]+)<\/strong>/i);
        const company = companyM ? companyM[1].trim() : 'Okänt';

        const locationM = card.match(/Stockholm|Uppsala|Solna|Sundbyberg|Göteborg|Malmö/i);
        const location = locationM ? locationM[0] : 'Sverige';

        const urlM = card.match(/href="(https?:\/\/[^"]*jobbet[^"]+)"/i)
          || card.match(/href="(\/jobb\/[^"]+)"/i);
        const jobUrl = urlM
          ? (urlM[1].startsWith('http') ? urlM[1] : `https://www.jobbet.se${urlM[1]}`)
          : `https://www.jobbet.se/jobb/${jobId}`;

        const textForMatching = `${title} ${company} ${location}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);

        jobs.push({
          id: `jobbet:${jobId}`,
          title,
          company,
          location,
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries,
          source: 'Jobbet',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.JOBBET_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── ADZUNA.COM (SE) ─────────────────────────────────────────────────────────

async function fetchAdzunaJobs({ queryDefs, locations, postedWithin }) {
  if (!CONFIG.ADZUNA_ENABLED) return [];

  const appId = String(process.env.ADZUNA_APP_ID || '').trim();
  const appKey = String(process.env.ADZUNA_APP_KEY || '').trim();
  if (!appId || !appKey) {
    console.warn('  ⚠ Adzuna skipped: set ADZUNA_APP_ID and ADZUNA_APP_KEY in .env');
    return [];
  }

  const days = postedWithinToDays(postedWithin);
  const maxAge = Math.max(1, days);
  const limited = (queryDefs || []).slice(0, CONFIG.ADZUNA_MAX_QUERY_TERMS);
  const locationTerms = [...new Set((locations || []).map(loc => {
    const n = normalizeText(loc);
    if (n.includes('uppsala')) return 'Uppsala län';
    if (n.includes('stockholm')) return 'Stockholms län';
    return String(loc || '').split(',')[0].trim() || 'Stockholms län';
  }).filter(Boolean))];

  const tasks = limited.flatMap(q =>
    locationTerms.flatMap(locationTerm =>
      Array.from({ length: CONFIG.ADZUNA_PAGES_PER_QUERY }, (_, page) => async () => {
        const pageNum = page + 1;
        const params = new URLSearchParams({
          app_id: appId,
          app_key: appKey,
          results_per_page: String(CONFIG.ADZUNA_RESULTS_PER_PAGE),
          what: q.query || q.title || '',
          where: locationTerm,
          'content-type': 'application/json',
        });
        const url = `https://api.adzuna.com/v1/api/jobs/se/search/${pageNum}?${params.toString()}`;
        try {
          const data = await fetchJsonUrl(url);
          const results = Array.isArray(data?.results) ? data.results : [];
          return results.map(item => {
            const id = String(item?.id || item?.adref || '').trim();
            if (!id) return null;
            const title = String(item?.title || '').trim();
            if (!title) return null;
            const company = String(item?.company?.display_name || 'Okänt').trim();
            const location = String(item?.location?.display_name || locationTerm).trim();
            const postedRaw = String(item?.created || '').trim();
            const posted = postedRaw ? new Date(postedRaw) : null;
            const description = String(item?.description || '').trim();
            const jobUrl = String(item?.redirect_url || item?.canonical_url || `https://www.adzuna.se/jobs/details/${id}`).trim();
            return {
              id: `adzuna:${id}`,
              title,
              company,
              location,
              posted: posted && !Number.isNaN(posted.getTime()) ? posted : null,
              url: jobUrl,
              description,
              matchedQueries: [q.title || q.query].filter(Boolean),
              source: 'Adzuna',
            };
          }).filter(Boolean);
        } catch {
          return [];
        }
      })
    )
  );

  if (!tasks.length) return [];

  const results = await pLimit(CONFIG.ADZUNA_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

function stripHTML(s) {
  return s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function parseJobbaStatligtDateFromText(text) {
  const m = String(text || '').match(/Publicerad\s+(\d{4}-\d{2}-\d{2})/i);
  if (!m) return null;
  const d = new Date(`${m[1]}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function guessCompanyFromJobbaStatligtUrl(jobUrl) {
  const slug = String(jobUrl || '').split('/').filter(Boolean).pop() || '';
  const parts = slug.split('-').filter(Boolean);
  const idIx = parts.findIndex(p => /^\d{6,}$/.test(p));
  if (idIx >= 0 && idIx < parts.length - 1) {
    const raw = parts.slice(idIx + 1).join(' ');
    return raw
      .replace(/\b(ab|myndigheten|for|och|the|of)\b/gi, m => m.toLowerCase())
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, c => c.toUpperCase()) || 'Okänt';
  }
  return 'Okänt';
}

function parseJobbaStatligtDetailHtml(html, jobUrl) {
  const page = String(html || '');
  const title = stripHTML((page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').trim();

  const linkedApplyUrl = (page.match(/<a[^>]*href="(https?:\/\/[^"#]+)"[^>]*>\s*Ans[öo]k\s*<\/a>/i) || [])[1] || '';
  const canonicalUrl = linkedApplyUrl || jobUrl;

  const text = stripHTML(page);
  const posted = parseJobbaStatligtDateFromText(text);

  const locationMatch = text.match(/\b(Stockholm|Solna|Uppsala|Sundbyberg|Kista|Täby|Vallentuna|Arlanda)\b/i);
  const location = locationMatch ? locationMatch[1] : 'Stockholm';

  const companyFromText = (text.match(/Publicerad[^\n]*?\s+([A-ZÅÄÖa-zåäö0-9,.'\-\s]{3,80})\s+(?:Sista\s+ans[öo]kan|Ans[öo]k|L[äa]s\s+mer)/i) || [])[1] || '';
  const company = companyFromText.trim() || guessCompanyFromJobbaStatligtUrl(jobUrl);

  return {
    title: title || '',
    company: company || 'Okänt',
    location,
    posted,
    url: canonicalUrl || jobUrl,
    description: '',
  };
}

// ─── STEPSTONE.SE ────────────────────────────────────────────────────────────

async function fetchStepStoneJobs({ queryDefs }) {
  if (!CONFIG.STEPSTONE_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.STEPSTONE_MAX_QUERY_TERMS);
  const tasks = limited.flatMap(q =>
    Array.from({ length: CONFIG.STEPSTONE_PAGES_PER_QUERY }, (_, page) => async () => {
      try {
        const term = encodeURIComponent(q.query || q.title || '');
        const url = page === 0
          ? `https://www.stepstone.se/jobb/?ke=${term}&loc=Stockholms+l%C3%A4n`
          : `https://www.stepstone.se/jobb/${page + 1}/?ke=${term}&loc=Stockholms+l%C3%A4n`;
        const html = await fetchTextUrl(url);
        if (!html || /captcha|access denied|verify you are human/i.test(html)) return [];

        const jobs = [];
        // StepStone job cards are <article> elements with data attributes
        const cardPat = /<article[^>]*class="[^"]*sc-[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
        // Fallback: any <article> tag
        const cardPat2 = /<article[^>]*>([\s\S]*?)<\/article>/gi;
        const pattern = cardPat.test(html) ? cardPat : cardPat2;
        // Reset lastIndex
        cardPat.lastIndex = 0;
        cardPat2.lastIndex = 0;
        const pat = /<article[^>]*>([\s\S]*?)<\/article>/gi;

        let m;
        while ((m = pat.exec(html)) !== null) {
          const card = m[1];
          const titleM = card.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)
            || card.match(/data-testid="[^"]*title[^"]*"[^>]*>([^<]+)</i);
          const title = titleM ? stripHTML(titleM[1]).trim() : '';
          if (!title || title.length < 3) continue;

          const companyM = card.match(/data-testid="[^"]*company[^"]*"[^>]*>([^<]+)</i)
            || card.match(/<span[^>]*class="[^"]*company[^"]*"[^>]*>([^<]+)<\/span>/i);
          const company = companyM ? companyM[1].trim() : 'Okänt';

          const locationM = card.match(/data-testid="[^"]*location[^"]*"[^>]*>([^<]+)</i)
            || card.match(/<span[^>]*class="[^"]*location[^"]*"[^>]*>([^<]+)<\/span>/i);
          const location = locationM ? locationM[1].trim() : 'Sverige';

          const urlM = card.match(/href="(https?:\/\/[^"]*stepstone[^"]+)"/i)
            || card.match(/href="(\/jobb\/[^"]+)"/i);
          const jobUrl = urlM
            ? (urlM[1].startsWith('http') ? urlM[1] : `https://www.stepstone.se${urlM[1]}`)
            : url;

          const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
          const textForMatching = `${title} ${company} ${location}`;
          const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);

          jobs.push({
            id: `stepstone:${idSlug}`,
            title,
            company,
            location,
            posted: null,
            url: jobUrl,
            description: '',
            matchedQueries,
            source: 'StepStone',
          });
        }
        return jobs;
      } catch {
        return [];
      }
    })
  );

  const results = await pLimit(CONFIG.STEPSTONE_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── JOBBASTATLIGT.SE ────────────────────────────────────────────────────────

function parseJobbaStatligtListingHtml(html) {
  // Job entries embedded as JSON: "heading":"...","location":"...","agency":"...","published":"Publicerad YYYY-MM-DD","modelType":"GovJobAdPage","hitId":"...","trackId":"...","url":"/jobb/...","id":"..."
  const results = [];
  const pat = /"heading":"([^"]+)","location":"([^"]+)","agency":"([^"]+)","published":"Publicerad (\d{4}-\d{2}-\d{2})","modelType":"GovJobAdPage","hitId":"[^"]*","trackId":"[^"]*","url":"(\/jobb\/[^"]+)","id":"(\d+)"/g;
  let m;
  while ((m = pat.exec(html)) !== null) {
    const posted = new Date(`${m[4]}T00:00:00`);
    results.push({
      title: decodeHtmlEntities(m[1]),
      location: decodeHtmlEntities(m[2]),
      company: decodeHtmlEntities(m[3]),
      posted: Number.isNaN(posted.getTime()) ? null : posted,
      url: `https://www.jobbastatligt.se${m[5]}`,
      id: m[6],
    });
  }
  return results;
}

async function fetchJobbaStatligtJobs({ queryDefs }) {
  if (!CONFIG.JOBBASTATLIGT_ENABLED) return [];

  const pages = Math.max(1, Number(CONFIG.JOBBASTATLIGT_PAGES) || 1);
  const limited = (queryDefs || []).slice(0, CONFIG.JOBBASTATLIGT_MAX_QUERY_TERMS);

  // Build per-query paginated tasks — extract all data from listing page, no detail fetches needed
  const pageTasks = limited.flatMap(q =>
    Array.from({ length: pages }, (_, idx) => async () => {
      const page = idx + 1;
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://www.jobbastatligt.se/sok?query=${term}&page=${page}`;
      try {
        const html = await fetchTextUrl(url);
        if (!html || /access denied|captcha|verify you are human/i.test(html)) return [];
        return parseJobbaStatligtListingHtml(html);
      } catch {
        return [];
      }
    })
  );

  const pageResults = await pLimit(CONFIG.JOBBASTATLIGT_CONCURRENCY, pageTasks);
  const rawJobs = pageResults.filter(Array.isArray).flat()
    .slice(0, Math.max(1, Number(CONFIG.JOBBASTATLIGT_MAX_DETAIL_FETCH) || 80));

  const seen = new Map();
  for (const item of rawJobs) {
    if (!item?.id) continue;
    const idKey = `jobbastatligt:${item.id}`;
    const textForMatching = `${item.title} ${item.company} ${item.location}`;
    const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
    if (!seen.has(idKey)) {
      seen.set(idKey, {
        id: idKey,
        title: item.title,
        company: item.company,
        location: item.location,
        posted: item.posted,
        url: item.url,
        description: '',
        matchedQueries,
        source: 'Jobba statligt',
      });
    } else {
      seen.get(idKey).matchedQueries.push(...matchedQueries);
    }
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── CAREERJET.SE (free JSON API) ────────────────────────────────────────────

async function fetchCareerjetJobs({ queryDefs }) {
  if (!CONFIG.CAREERJET_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.CAREERJET_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const params = new URLSearchParams({
        locale_code: 'sv_SE',
        url: 'www.careerjet.se',
        keywords: q.query || q.title || '',
        location: 'Stockholm',
        affid: 'se_jobsearch',
        format: 'json',
        hits_per_page: String(CONFIG.CAREERJET_RESULTS_PER_PAGE),
        page: '1',
      });
      const url = `https://www.careerjet.se/jobsearch/api2?${params.toString()}`;
      const data = await fetchJsonUrl(url);
      if (!data || !Array.isArray(data.jobs)) return [];

      return data.jobs.map(item => {
        const title = String(item.title || '').replace(/<[^>]+>/g, '').trim();
        if (!title) return null;
        const company = String(item.company || 'Okänt').trim();
        const location = String(item.locations || 'Sverige').trim();
        const jobUrl = String(item.url || '').trim();
        const description = String(item.description || '').replace(/<[^>]+>/g, '').trim();
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-22) || `cj${Date.now()}${Math.random()}`;
        const textForMatching = `${title} ${company} ${location} ${description}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
        return {
          id: `careerjet:${idSlug}`,
          title,
          company,
          location,
          posted: null,
          url: jobUrl,
          description,
          matchedQueries,
          source: 'Careerjet',
        };
      }).filter(Boolean);
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.CAREERJET_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── ACADEMIC WORK (academicwork.se) ─────────────────────────────────────────

async function fetchAcademicWorkJobs({ queryDefs }) {
  if (!CONFIG.ACADEMICWORK_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.ACADEMICWORK_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://www.academicwork.se/lediga-jobb?q=${term}&location=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      const jobs = [];

      // Try JSON-LD first
      const ldBlocks = extractLdJsonObjects(html);
      const itemList = ldBlocks.find(b => b['@type'] === 'ItemList' || (Array.isArray(b['@graph']) && b['@graph'].some(g => g['@type'] === 'JobPosting')));
      const postings = ldBlocks.filter(b => b['@type'] === 'JobPosting');

      for (const posting of postings) {
        const title = String(posting.title || '').trim();
        if (!title) continue;
        const company = String(posting?.hiringOrganization?.name || 'Academic Work').trim();
        const location = String(posting?.jobLocation?.address?.addressLocality || posting?.jobLocation?.name || 'Stockholm').trim();
        const jobUrl = String(posting.url || posting['@id'] || '').trim();
        const dateRaw = String(posting.datePosted || '').trim();
        const posted = dateRaw ? new Date(dateRaw) : null;
        const description = stripHTML(String(posting.description || '')).slice(0, 400);
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20) || title.replace(/\s/g, '').slice(0, 20);
        const textForMatching = `${title} ${company} ${location} ${description}`;
        const matchedQueries = inferMatchedQueries(textForMatching, queryDefs);
        jobs.push({
          id: `academicwork:${idSlug}`,
          title,
          company,
          location,
          posted: posted && !isNaN(posted.getTime()) ? posted : null,
          url: jobUrl || `https://www.academicwork.se/lediga-jobb?q=${term}`,
          description,
          matchedQueries,
          source: 'Academic Work',
        });
      }

      if (jobs.length > 0) return jobs;

      // HTML fallback
      const cardPat = /<[a-z]+[^>]*class="[^"]*job[^"]*card[^"]*"[^>]*>([\s\S]*?)<\/[a-z]+>/gi;
      let m;
      while ((m = cardPat.exec(html)) !== null) {
        const card = m[1];
        const titleM = card.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
        const title = titleM ? stripHTML(titleM[1]).trim() : '';
        if (!title || title.length < 3) continue;
        const locationM = card.match(/Stockholm|Uppsala|Solna|Sundbyberg/i);
        const location = locationM ? locationM[0] : 'Stockholm';
        const urlM = card.match(/href="(https?:\/\/[^"]*academicwork[^"]+)"/i) || card.match(/href="(\/[^"]*jobb[^"]+)"/i);
        const jobUrl = urlM ? (urlM[1].startsWith('http') ? urlM[1] : `https://www.academicwork.se${urlM[1]}`) : url;
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        jobs.push({
          id: `academicwork:${idSlug}`,
          title,
          company: 'Academic Work',
          location,
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries: inferMatchedQueries(`${title} ${location}`, queryDefs),
          source: 'Academic Work',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.ACADEMICWORK_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── RANDSTAD SWEDEN (randstad.se) ───────────────────────────────────────────

async function fetchRandstadJobs({ queryDefs }) {
  if (!CONFIG.RANDSTAD_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.RANDSTAD_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://www.randstad.se/jobs/?keyword=${term}&location=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      const jobs = [];
      const ldBlocks = extractLdJsonObjects(html);
      const postings = ldBlocks.filter(b => b['@type'] === 'JobPosting');

      for (const posting of postings) {
        const title = String(posting.title || '').trim();
        if (!title) continue;
        const company = String(posting?.hiringOrganization?.name || 'Randstad').trim();
        const location = String(posting?.jobLocation?.address?.addressLocality || 'Stockholm').trim();
        const jobUrl = String(posting.url || posting['@id'] || '').trim();
        const dateRaw = String(posting.datePosted || '').trim();
        const posted = dateRaw ? new Date(dateRaw) : null;
        const description = stripHTML(String(posting.description || '')).slice(0, 400);
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20) || title.replace(/\s/g,'').slice(0,20);
        jobs.push({
          id: `randstad:${idSlug}`,
          title,
          company,
          location,
          posted: posted && !isNaN(posted.getTime()) ? posted : null,
          url: jobUrl || url,
          description,
          matchedQueries: inferMatchedQueries(`${title} ${company} ${location} ${description}`, queryDefs),
          source: 'Randstad',
        });
      }

      if (jobs.length > 0) return jobs;

      // HTML fallback — Randstad uses article or li cards
      const cardPat = /<(?:article|li)[^>]*class="[^"]*(?:job|vacancy)[^"]*"[^>]*>([\s\S]*?)<\/(?:article|li)>/gi;
      let m;
      while ((m = cardPat.exec(html)) !== null) {
        const card = m[1];
        const titleM = card.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
        const title = titleM ? stripHTML(titleM[1]).trim() : '';
        if (!title || title.length < 3) continue;
        const urlM = card.match(/href="(https?:\/\/[^"]*randstad[^"]+)"/i) || card.match(/href="(\/jobs\/[^"]+)"/i);
        const jobUrl = urlM ? (urlM[1].startsWith('http') ? urlM[1] : `https://www.randstad.se${urlM[1]}`) : url;
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        jobs.push({
          id: `randstad:${idSlug}`,
          title,
          company: 'Randstad',
          location: 'Stockholm',
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries: inferMatchedQueries(title, queryDefs),
          source: 'Randstad',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.RANDSTAD_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── POOLIA (poolia.se) ───────────────────────────────────────────────────────

async function fetchPooliaJobs({ queryDefs }) {
  if (!CONFIG.POOLIA_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.POOLIA_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://poolia.se/jobb/?search=${term}&city=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      const jobs = [];
      const ldBlocks = extractLdJsonObjects(html);
      const postings = ldBlocks.filter(b => b['@type'] === 'JobPosting');

      for (const posting of postings) {
        const title = String(posting.title || '').trim();
        if (!title) continue;
        const company = String(posting?.hiringOrganization?.name || 'Poolia').trim();
        const location = String(posting?.jobLocation?.address?.addressLocality || 'Stockholm').trim();
        const jobUrl = String(posting.url || posting['@id'] || '').trim();
        const dateRaw = String(posting.datePosted || '').trim();
        const posted = dateRaw ? new Date(dateRaw) : null;
        const description = stripHTML(String(posting.description || '')).slice(0, 400);
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20) || title.replace(/\s/g,'').slice(0,20);
        jobs.push({
          id: `poolia:${idSlug}`,
          title,
          company,
          location,
          posted: posted && !isNaN(posted.getTime()) ? posted : null,
          url: jobUrl || url,
          description,
          matchedQueries: inferMatchedQueries(`${title} ${company} ${location} ${description}`, queryDefs),
          source: 'Poolia',
        });
      }

      if (jobs.length > 0) return jobs;

      const cardPat = /<(?:article|div)[^>]*class="[^"]*job[^"]*"[^>]*>([\s\S]*?)<\/(?:article|div)>/gi;
      let m;
      while ((m = cardPat.exec(html)) !== null) {
        const card = m[1];
        const titleM = card.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
        const title = titleM ? stripHTML(titleM[1]).trim() : '';
        if (!title || title.length < 3) continue;
        const urlM = card.match(/href="(https?:\/\/[^"]*poolia[^"]+)"/i) || card.match(/href="(\/jobb\/[^"]+)"/i);
        const jobUrl = urlM ? (urlM[1].startsWith('http') ? urlM[1] : `https://poolia.se${urlM[1]}`) : url;
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        jobs.push({
          id: `poolia:${idSlug}`,
          title,
          company: 'Poolia',
          location: 'Stockholm',
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries: inferMatchedQueries(title, queryDefs),
          source: 'Poolia',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.POOLIA_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── BRAVURA (bravura.se) ─────────────────────────────────────────────────────

async function fetchBravuraJobs({ queryDefs }) {
  if (!CONFIG.BRAVURA_ENABLED) return [];

  const limited = (queryDefs || []).slice(0, CONFIG.BRAVURA_MAX_QUERY_TERMS);
  const tasks = limited.map(q => async () => {
    try {
      const term = encodeURIComponent(q.query || q.title || '');
      const url = `https://bravura.se/lediga-jobb/?q=${term}&city=Stockholms+l%C3%A4n`;
      const html = await fetchTextUrl(url);
      if (!html || /captcha|access denied/i.test(html)) return [];

      const jobs = [];
      const ldBlocks = extractLdJsonObjects(html);
      const postings = ldBlocks.filter(b => b['@type'] === 'JobPosting');

      for (const posting of postings) {
        const title = String(posting.title || '').trim();
        if (!title) continue;
        const company = String(posting?.hiringOrganization?.name || 'Bravura').trim();
        const location = String(posting?.jobLocation?.address?.addressLocality || 'Stockholm').trim();
        const jobUrl = String(posting.url || posting['@id'] || '').trim();
        const dateRaw = String(posting.datePosted || '').trim();
        const posted = dateRaw ? new Date(dateRaw) : null;
        const description = stripHTML(String(posting.description || '')).slice(0, 400);
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20) || title.replace(/\s/g,'').slice(0,20);
        jobs.push({
          id: `bravura:${idSlug}`,
          title,
          company,
          location,
          posted: posted && !isNaN(posted.getTime()) ? posted : null,
          url: jobUrl || url,
          description,
          matchedQueries: inferMatchedQueries(`${title} ${company} ${location} ${description}`, queryDefs),
          source: 'Bravura',
        });
      }

      if (jobs.length > 0) return jobs;

      const cardPat = /<(?:article|div)[^>]*class="[^"]*(?:job|position)[^"]*"[^>]*>([\s\S]*?)<\/(?:article|div)>/gi;
      let m;
      while ((m = cardPat.exec(html)) !== null) {
        const card = m[1];
        const titleM = card.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
        const title = titleM ? stripHTML(titleM[1]).trim() : '';
        if (!title || title.length < 3) continue;
        const urlM = card.match(/href="(https?:\/\/[^"]*bravura[^"]+)"/i) || card.match(/href="(\/lediga-jobb\/[^"]+)"/i);
        const jobUrl = urlM ? (urlM[1].startsWith('http') ? urlM[1] : `https://bravura.se${urlM[1]}`) : url;
        const idSlug = jobUrl.replace(/[^a-z0-9]/gi, '').slice(-20);
        jobs.push({
          id: `bravura:${idSlug}`,
          title,
          company: 'Bravura',
          location: 'Stockholm',
          posted: null,
          url: jobUrl,
          description: '',
          matchedQueries: inferMatchedQueries(title, queryDefs),
          source: 'Bravura',
        });
      }
      return jobs;
    } catch {
      return [];
    }
  });

  const results = await pLimit(CONFIG.BRAVURA_CONCURRENCY, tasks);
  const allJobs = results.filter(Array.isArray).flat();
  const seen = new Map();
  for (const job of allJobs) {
    if (!job?.id) continue;
    if (!seen.has(job.id)) seen.set(job.id, job);
    else seen.get(job.id).matchedQueries.push(...(job.matchedQueries || []));
  }
  return [...seen.values()].map(j => ({ ...j, matchedQueries: [...new Set(j.matchedQueries)] }));
}

// ─── CONCURRENCY LIMITER ──────────────────────────────────────────────────────

async function pLimit(concurrency, tasks) {
  const results = new Array(tasks.length);
  let idx = 0;

  async function worker() {
    while (idx < tasks.length) {
      const myIdx = idx++;
      try {
        results[myIdx] = await tasks[myIdx]();
      } catch (err) {
        results[myIdx] = { error: err.message };
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

// ─── SCORING ──────────────────────────────────────────────────────────────────

function scoreJob(job) {
  let s = 0;
  const cvScore = cvMatchScore(job);
  const qScore = qualificationScore(job);

  // Multi-query match
  const uniqueQueryMatches = new Set(job.matchedQueries).size;
  s += (uniqueQueryMatches - 1) * SCORE.MULTI_QUERY_MATCH;

  // Employer match (normalise: lowercase, trim)
  const compLower = job.company.toLowerCase();
  for (const [employer, bonus] of Object.entries(SCORE.EMPLOYERS)) {
    if (compLower.includes(employer)) {
      s += bonus;
      break;
    }
  }

  // Description keywords
  const descLower = (job.title + ' ' + job.description).toLowerCase();
  for (const [kw, bonus] of Object.entries(SCORE.KEYWORDS)) {
    if (descLower.includes(kw.toLowerCase())) s += bonus;
  }

  s += Math.round(cvScore * 40);

  s += Math.round(qScore * 50);

  if (cvScore >= CV_MATCH_THRESHOLD) {
    s += 20;
  }

  if (qScore >= QUALIFY_THRESHOLD) {
    s += 25;
  }

  // Remote / hybrid
  const locLower = job.location.toLowerCase();
  if (locLower.includes('hybrid') || locLower.includes('remote') || locLower.includes('distans')) {
    s += SCORE.REMOTE_OR_HYBRID;
  }

  // Nearby commute (Stockholm/Uppsala/Sollentuna/Vallentuna area)
  if (/stockholm|sollentuna|vallentuna|täby|upplands|sigtuna|arlanda|Uppsala/i.test(job.location)) {
    s += SCORE.VALLENTUNA_NEARBY;
  }

  // Age penalty
  if (job.posted && !Number.isNaN(job.posted.getTime())) {
    const days = (Date.now() - job.posted.getTime()) / 86_400_000;
    s -= Math.floor(days) * CONFIG.AGE_PENALTY_PER_DAY;
  }

  // Already applied
  if (APPLIED_IDS.has(job.id)) s += SCORE.ALREADY_APPLIED;

  if (!Number.isFinite(s)) s = 0;

  return Math.max(s, SCORE.ALREADY_APPLIED); // floor at -999
}

// ─── EXCLUSION CHECK ─────────────────────────────────────────────────────────

function isExcluded(job) {
  const title = String(job.title || '');
  const titleLower = title.toLowerCase();
  if (EXCLUDE_TITLE.some(ex => titleLower.includes(ex.toLowerCase()))) return true;
  if (EXCLUDE_TITLE_REGEX.some((pattern) => pattern.test(title))) return true;
  if (/\bchef\b/i.test(title)) return true;
  if (EXCLUDE_DESC_PATTERN.test(job.description)) return true;
  return false;
}

function passesRelevanceSweep(job, mode = 'strict', captureHits = false, skipExclusions = false) {
  const titleLower = (job.title || '').toLowerCase();
  if (!skipExclusions && SWEEP_EXCLUDE_TITLE.some(ex => titleLower.includes(ex.toLowerCase()))) return false;

  // In wide mode we should keep all fetched in-region postings.
  // (Exclusion + location filters are handled outside this function.)
  if (mode === 'wide') return true;

  if (HIGH_CONFIDENCE_SECURITY_TITLE_PATTERN.test(job.title || '')) return true;

  if (!captureHits) {
    const title = job.title || '';
    const company = job.company || '';
    const publicStrongTitle = /(säkerhetsskydd|personalsäkerhet|personsäkerhet|informationssäkerhet|civil beredskap|utredare inom skydd och säkerhet|säkerhetshandläggare|säkerhetssamordnare|projektledare säkerhet|operativ stabschef|säkerhetsutredare|säkerhetsanalytiker)/i.test(title);
    const publicTrustedEmployer = PUBLIC_HIGH_CONFIDENCE_EMPLOYER_PATTERN.test(company);
    if (!publicStrongTitle && !publicTrustedEmployer) return false;
  }

  if (!captureHits) {
    const cvOk = cvMatchScore(job) >= CV_MATCH_THRESHOLD;
    const qualifyOk = qualificationScore(job) >= QUALIFY_THRESHOLD;
    if (!(cvOk || qualifyOk)) {
      return false;
    }
  }

  const companyLower = (job.company || '').toLowerCase();
  const isTargetEmployer = Object.keys(SCORE.EMPLOYERS).some((employer) =>
    companyLower.includes(employer)
  );

  if (RELEVANT_TITLE_PATTERN.test(job.title || '')) return true;

  const matched = (job.matchedQueries || []).map(q => q.toLowerCase());
  const matchedSafetyKeywords = matched.some((q) =>
    /\b(säkerhet|security|skydd|personsäkerhet|beredskap|kris)/i.test(q)
  );
  const isBingRssSource = collectJobSources(job).some((source) => /bing rss/i.test(String(source || '')));

  if (mode === 'balanced') {
    if (matchedSafetyKeywords) {
      return (
        STRONG_SAFETY_TITLE_PATTERN.test(job.title || '') ||
        /\b(säkerhet|security|risk|beredskap|kris|försvar)\b/i.test(job.title || '') ||
        isTargetEmployer
      );
    }
    return RELEVANT_TITLE_PATTERN.test(job.title || '');
  }

  if (matchedSafetyKeywords) {
    if (isBingRssSource) return true;
    return STRONG_SAFETY_TITLE_PATTERN.test(job.title || '') || isTargetEmployer;
  }

  return false;
}

function getSearchMode(argv) {
  let mode = 'strict';

  const inlineArg = argv.find(a => a.startsWith('--mode='));
  if (inlineArg) {
    mode = inlineArg.split('=')[1]?.trim().toLowerCase() || mode;
  } else {
    const idx = argv.indexOf('--mode');
    if (idx !== -1 && argv[idx + 1]) {
      mode = String(argv[idx + 1]).trim().toLowerCase();
    }
  }

  if (!VALID_SEARCH_MODES.has(mode)) {
    console.warn(`⚠  Unknown mode "${mode}". Using strict.`);
    return 'strict';
  }

  return mode;
}

function getQueryFilter(argv) {
  const inlineArg = argv.find(a => a.startsWith('--query-contains='));
  if (inlineArg) {
    return inlineArg.split('=')[1]?.trim().toLowerCase() || '';
  }

  const idx = argv.indexOf('--query-contains');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim().toLowerCase();
  }

  return '';
}

function getQueryAnyFilters(argv) {
  const inlineArg = argv.find(a => a.startsWith('--query-any='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--query-any');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  return raw
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
}

function parseListArg(argv, inlinePrefix, flagName) {
  const inlineArg = argv.find(a => a.startsWith(inlinePrefix));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.slice(inlinePrefix.length);
  } else {
    const idx = argv.indexOf(flagName);
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  return String(raw || '')
    .split(/[|,]/)
    .map(s => normalizeText(s))
    .filter(Boolean);
}

function getTitleAnyFilters(argv) {
  return parseListArg(argv, '--title-any=', '--title-any');
}

function getEmployerAnyFilters(argv) {
  return parseListArg(argv, '--employer-any=', '--employer-any');
}

function getExcludeTitleFilters(argv) {
  return parseListArg(argv, '--exclude-title-any=', '--exclude-title-any');
}

function getExcludeEmployerFilters(argv) {
  return parseListArg(argv, '--exclude-employer-any=', '--exclude-employer-any');
}

function shouldUsePlatsbankenStyleFilter(argv) {
  return argv.includes('--platsbanken-style-filter');
}

function shouldUseTitleEmployerFilter(argv) {
  if (argv.includes('--no-title-employer-filter')) return false;
  return true;
}

function textContainsAnyNormalized(value, terms) {
  const hay = normalizeText(value);
  if (!hay || !Array.isArray(terms) || !terms.length) return false;
  return terms.some((term) => hay.includes(normalizeText(term)));
}

function passesTitleEmployerQualityFilter(job, {
  titleAny = [],
  employerAny = [],
  excludeTitleAny = [],
  excludeEmployerAny = [],
  platsbankenStyle = false,
} = {}) {
  const title = String(job?.title || '');
  const company = String(job?.company || '');

  if (excludeTitleAny.length && textContainsAnyNormalized(title, excludeTitleAny)) return false;
  if (excludeEmployerAny.length && textContainsAnyNormalized(company, excludeEmployerAny)) return false;

  if (titleAny.length && !textContainsAnyNormalized(title, titleAny)) return false;
  if (employerAny.length && !textContainsAnyNormalized(company, employerAny)) return false;

  if (platsbankenStyle) {
    const titleRelevant =
      textContainsAnyNormalized(title, PLATSBANKEN_STYLE_TITLE_TERMS)
      || HIGH_CONFIDENCE_SECURITY_TITLE_PATTERN.test(title)
      || STRONG_SAFETY_TITLE_PATTERN.test(title);

    const employerRelevant =
      PUBLIC_HIGH_CONFIDENCE_EMPLOYER_PATTERN.test(company)
      || textContainsAnyNormalized(company, EMPLOYER_NAME_TERMS);

    // Make all sources behave like Platsbanken-quality title filtering:
    // require role/title relevance, not employer-only relevance.
    if (!titleRelevant) return false;
    // Keep employer relevance as a positive signal for future tuning/logging.
    void employerRelevant;
    if (TITLE_NOISE_PATTERN.test(title)) return false;
    if (EMPLOYER_NOISE_PATTERN.test(company)) return false;
  }

  return true;
}

function getMaxQueries(argv) {
  const inlineArg = argv.find(a => a.startsWith('--max-queries='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--max-queries');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function getPostedWithinOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--posted-within='));
  const maxDays = Math.max(1, Number(CONFIG.POSTED_WITHIN_MAX_DAYS) || 60);
  const maxSeconds = maxDays * 86_400;
  const clampPostedWithin = (rawValue) => {
    const value = String(rawValue || '').trim();
    if (!value) return '';
    if (value.toLowerCase() === 'null') return 'null';

    const match = value.match(/^r(\d+)$/i);
    if (!match) return value;

    const seconds = Number.parseInt(match[1], 10);
    if (!Number.isFinite(seconds) || seconds <= 0) return '';

    return `r${Math.min(seconds, maxSeconds)}`;
  };

  if (inlineArg) {
    return clampPostedWithin(inlineArg.split('=')[1]);
  }

  const idx = argv.indexOf('--posted-within');
  if (idx !== -1 && argv[idx + 1]) {
    return clampPostedWithin(argv[idx + 1]);
  }

  return '';
}

function getPagesPerQuery(argv) {
  const inlineArg = argv.find(a => a.startsWith('--pages='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--pages');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const normalized = String(raw || '').trim().toLowerCase();
  if (normalized === 'all' || normalized === 'max') {
    return CONFIG.MAX_PAGES_PER_QUERY;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return CONFIG.PAGES_PER_QUERY;
  return Math.min(parsed, CONFIG.MAX_PAGES_PER_QUERY);
}

function getLocationsOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--locations='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--locations');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const parsed = raw.includes('|')
    ? raw.split('|').map(s => s.trim()).filter(Boolean)
    : [raw.trim()].filter(Boolean);

  return parsed.length ? parsed : null;
}

function shouldIncludeRemoteSearch(argv) {
  return argv.includes('--include-remote') || argv.includes('--nationwide');
}

function getMinQualifyOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--min-qualify='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--min-qualify');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const parsed = Number.parseFloat(String(raw).replace(',', '.'));
  if (!Number.isFinite(parsed)) return null;
  return Math.min(Math.max(parsed, 0), 1);
}

function getMinCvOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--min-cv='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--min-cv');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const parsed = Number.parseFloat(String(raw).replace(',', '.'));
  if (!Number.isFinite(parsed)) return null;
  return Math.min(Math.max(parsed, 0), 1);
}

function shouldCaptureHits(argv) {
  return argv.includes('--capture-hits');
}

function shouldSkipLocationFilter(argv) {
  return argv.includes('--skip-location-filter');
}

function shouldSkipExclusions(argv) {
  return argv.includes('--skip-exclusions');
}

function shouldDualSections(argv) {
  return argv.includes('--dual-sections');
}

function shouldSkipAppliedHistory(argv) {
  return argv.includes('--skip-applied-history');
}

function shouldFilterPdfLinks(argv) {
  return argv.includes('--no-pdf-links');
}

function shouldUseGoogleGenericOnly(argv) {
  return argv.includes('--google-generic-only');
}

function shouldUseGoogleLinkedinJobs(argv) {
  return argv.includes('--google-linkedin-jobs');
}

function shouldUseLinkedinMaxVisibilityMode(argv) {
  return argv.includes('--linkedin-max-visibility');
}

function shouldExcludeLinkedinResults(argv) {
  return argv.includes('--exclude-linkedin') || argv.includes('--no-linkedin-results');
}

function shouldUseWebIndividualOnlyMode(argv) {
  return argv.includes('--web-individual-only');
}

function shouldForceGoogleWeb(argv) {
  return argv.includes('--google-on') || argv.includes('--enable-google');
}

function shouldUseBingKeepAllMode(argv) {
  return argv.includes('--bing-keep-all');
}

function shouldUseStrictKeywordMatchFilter(argv) {
  return argv.includes('--strict-keyword-match') || argv.includes('--enforce-keyword-match');
}

function shouldUseTemplateCvOnly(argv) {
  return argv.includes('--cv-template-only') || argv.includes('--template-cv-only');
}

function shouldUsePlatsbankenAll(argv) {
  return argv.includes('--platsbanken-all') || argv.includes('--platsbanken-fetch-all');
}

function shouldUsePlatsbankenOnly(argv) {
  return argv.includes('--platsbanken-only');
}

function getPlatsbankenPagesOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--platsbanken-pages='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--platsbanken-pages');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const parsed = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function getPlatsbankenLimitOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--platsbanken-limit='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--platsbanken-limit');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const parsed = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function getExportFilePath(argv) {
  const inlineArg = argv.find(a => a.startsWith('--export-file='));
  if (inlineArg) {
    const value = inlineArg.split('=')[1]?.trim();
    return value || '';
  }

  const idx = argv.indexOf('--export-file');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim();
  }

  return '';
}

function getExportRawFilePath(argv) {
  const inlineArg = argv.find(a => a.startsWith('--export-raw-file='));
  if (inlineArg) {
    const value = inlineArg.split('=')[1]?.trim();
    return value || '';
  }

  const idx = argv.indexOf('--export-raw-file');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim();
  }

  return '';
}

function shouldUseIndeedBrowserAssisted(argv) {
  return argv.includes('--indeed-browser-assisted') || argv.includes('--indeed-browser');
}

function shouldIncludeDirectIndeedWithBrowserAssisted(argv) {
  if (argv.includes('--indeed-browser-no-direct')) return false;
  return true;
}

function shouldUseIndeedBrowserSnapshot(argv) {
  return argv.includes('--indeed-browser-use-snapshot') || argv.includes('--indeed-browser-allow-snapshot');
}

function shouldCaptureIndeedBrowserSnapshot(argv) {
  return argv.includes('--indeed-browser-capture') || argv.includes('--indeed-capture-snapshot');
}

function shouldCaptureIndeedBrowserSnapshotOnly(argv) {
  return argv.includes('--indeed-browser-capture-only') || argv.includes('--indeed-capture-only');
}

function getIndeedBrowserFilePath(argv) {
  const inlineArg = argv.find(a => a.startsWith('--indeed-browser-file='));
  if (inlineArg) {
    const value = inlineArg.split('=')[1]?.trim();
    return value || '';
  }

  const idx = argv.indexOf('--indeed-browser-file');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim();
  }

  return '';
}

function getIndeedBrowserCaptureFilePath(argv) {
  const inlineArg = argv.find(a => a.startsWith('--indeed-browser-capture-file='));
  if (inlineArg) {
    const value = inlineArg.split('=')[1]?.trim();
    return value || '';
  }

  const idx = argv.indexOf('--indeed-browser-capture-file');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim();
  }

  return '';
}

function getIndeedBrowserCaptureMaxQueries(argv) {
  const inlineArg = argv.find(a => a.startsWith('--indeed-browser-capture-max-queries='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--indeed-browser-capture-max-queries');
    if (idx !== -1 && argv[idx + 1]) raw = String(argv[idx + 1]);
  }

  const parsed = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 12;
  return Math.min(parsed, 200);
}

function getIndeedBrowserCapturePages(argv) {
  const inlineArg = argv.find(a => a.startsWith('--indeed-browser-capture-pages='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--indeed-browser-capture-pages');
    if (idx !== -1 && argv[idx + 1]) raw = String(argv[idx + 1]);
  }

  const parsed = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 2;
  return Math.min(parsed, 10);
}

function shouldUseIndeedBrowserCaptureHeadless(argv) {
  return argv.includes('--indeed-browser-capture-headless');
}

function shouldDisableIndeedBrowserCaptureStealthArgs(argv) {
  return argv.includes('--indeed-browser-capture-no-stealth-args');
}

function getIndeedBrowserCaptureProfileDir(argv) {
  const inlineArg = argv.find(a => a.startsWith('--indeed-browser-capture-profile-dir='));
  if (inlineArg) {
    const value = inlineArg.split('=')[1]?.trim();
    return value || '';
  }

  const idx = argv.indexOf('--indeed-browser-capture-profile-dir');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim();
  }

  return '';
}

function getIndeedBrowserChannel(argv) {
  const inlineArg = argv.find(a => a.startsWith('--indeed-browser-channel='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--indeed-browser-channel');
    if (idx !== -1 && argv[idx + 1]) raw = String(argv[idx + 1]);
  }

  const value = String(raw || '').trim().toLowerCase();
  if (!value) return 'auto';
  if (value === 'edge') return 'msedge';
  if (value === 'auto' || value === 'msedge' || value === 'chrome' || value === 'chromium') {
    return value;
  }
  return 'auto';
}

function isIndeedChallengeHtml(html) {
  return /security check|verify you are a human|additional verification required|access denied|challenge|captcha|robot|cf-chl|ray id|just a moment/i.test(String(html || ''));
}

function buildIndeedDateLabelFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return 'idag';
  if (days === 1) return 'igår';
  return `${days} dagar sedan`;
}

async function waitForEnter(promptText) {
  const readline = require('readline');
  const text = String(promptText || 'Press Enter to continue...');
  await new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`${text}\n`, () => {
      rl.close();
      resolve();
    });
  });
}

function readIndeedSnapshotArrayFromFile(filePath) {
  try {
    const resolved = path.resolve(process.cwd(), filePath);
    if (!fs.existsSync(resolved)) return [];
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeIndeedSnapshotEntry(item) {
  const title = repairMojibakeText(String(item?.title || '').trim());
  const url = normalizeIndeedHref(item?.url || item?.href || '');
  if (!title || !url) return null;

  const company = repairMojibakeText(String(item?.company || 'Okänt').trim()) || 'Okänt';
  const location = repairMojibakeText(String(item?.location || '').trim());
  const dateLabel = repairMojibakeText(String(item?.dateLabel || item?.postedLabel || '').trim());
  const description = repairMojibakeText(String(item?.description || item?.snippet || '').trim());

  return {
    title,
    company,
    location,
    dateLabel,
    url,
    description,
  };
}

function mergeIndeedSnapshotEntries(existingRows, incomingRows) {
  const merged = [];
  const seen = new Set();

  const pushRow = (row) => {
    const normalized = normalizeIndeedSnapshotEntry(row);
    if (!normalized) return;
    const jk = extractJkFromIndeedHref(normalized.url);
    const key = jk || normalizeUrlForId(normalized.url);
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push(normalized);
  };

  for (const row of existingRows || []) pushRow(row);
  for (const row of incomingRows || []) pushRow(row);

  return merged;
}

function writeIndeedSnapshotArrayToFile(filePath, rows) {
  const resolved = path.resolve(process.cwd(), filePath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(resolved, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
}

function getIndeedBrowserProfileDir() {
  return path.resolve(process.cwd(), '.playwright-indeed-profile');
}

const INDEED_CAPTURE_MAX_CHALLENGE_PROMPTS = 3;

async function captureIndeedBrowserSnapshot({
  queryDefs,
  locations,
  outputFilePath,
  maxQueries = 12,
  pagesPerQuery = 2,
  headless = false,
  browserChannel = 'auto',
  disableStealthArgs = false,
  profileDirOverride = '',
}) {
  const playwright = safeRequire('playwright');
  if (!playwright?.chromium) {
    console.warn('  ⚠ Playwright is not installed. Run: npm install playwright');
    return {
      capturedCount: 0,
      mergedCount: 0,
      wroteFile: false,
      missingDependency: true,
      outputFilePath,
    };
  }

  const limitedQueryDefs = (queryDefs || []).slice(0, Math.max(1, maxQueries));
  const locationTerms = [...new Set((locations || []).map(mapLocationForIndeed).filter(Boolean))];
  if (!limitedQueryDefs.length || !locationTerms.length) {
    return {
      capturedCount: 0,
      mergedCount: 0,
      wroteFile: false,
      missingDependency: false,
      outputFilePath,
    };
  }

  const requestedChannel = String(browserChannel || 'auto').trim().toLowerCase();
  const resolvedChannel =
    requestedChannel === 'auto'
      ? (process.platform === 'win32' ? 'msedge' : '')
      : (requestedChannel === 'chromium' ? '' : requestedChannel);

  const stealthArgs = disableStealthArgs
    ? []
    : [
        '--disable-dev-shm-usage',
        '--disable-infobars',
        '--disable-features=IsolateOrigins,site-per-process',
        '--disable-extensions-except=',
        '--lang=sv-SE',
        '--no-first-run',
        '--no-default-browser-check',
      ];

  // Realistic desktop UA — keeps the same major version regardless of bundled Chromium build
  const STEALTH_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

  const defaultProfileDir = getIndeedBrowserProfileDir();
  const requestedProfileDir = String(profileDirOverride || '').trim();
  const profileDirCandidates = requestedProfileDir
    ? [path.resolve(process.cwd(), requestedProfileDir)]
    : [defaultProfileDir, `${defaultProfileDir}-fallback`];

  let context;
  const launchAttempts = [
    {
      label: resolvedChannel
        ? `channel=${resolvedChannel}, stealth=${stealthArgs.length ? 'on' : 'off'}`
        : `bundled Chromium, stealth=${stealthArgs.length ? 'on' : 'off'}`,
      channel: resolvedChannel || undefined,
      args: stealthArgs,
    },
    {
      label: resolvedChannel
        ? `channel=${resolvedChannel}, stealth=off`
        : 'bundled Chromium, stealth=off',
      channel: resolvedChannel || undefined,
      args: [],
    },
    {
      label: 'bundled Chromium fallback, stealth=off',
      channel: undefined,
      args: [],
    },
  ];

  const launchErrors = [];
  let activeProfileDir = profileDirCandidates[0];
  for (const profileDir of profileDirCandidates) {
    activeProfileDir = profileDir;
    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
    }

    for (const attempt of launchAttempts) {
      try {
        context = await playwright.chromium.launchPersistentContext(profileDir, {
          headless,
          channel: attempt.channel,
          locale: 'sv-SE',
          timezoneId: 'Europe/Stockholm',
          viewport: { width: 1440, height: 960 },
          chromiumSandbox: true,
          args: attempt.args,
          userAgent: disableStealthArgs ? undefined : STEALTH_UA,
          extraHTTPHeaders: disableStealthArgs ? {} : {
            'Accept-Language': 'sv-SE,sv;q=0.9,en-US;q=0.8,en;q=0.7',
          },
        });
        console.log(`  • Browser launch strategy: ${attempt.label}`);
        console.log(`  • Browser profile dir: ${profileDir}`);
        break;
      } catch (err) {
        const message = String(err?.message || err || 'unknown launch error');
        launchErrors.push(`${attempt.label} @ ${profileDir} -> ${message}`);
      }
    }

    if (context) break;
  }

  if (!context) {
    console.warn('  ⚠ Failed to launch Playwright browser with all launch strategies.');
    if (launchErrors.length) {
      console.warn(`  ⚠ Launch errors: ${launchErrors.slice(0, 3).join(' | ')}`);
    }
    console.warn('  ⚠ Install browser binaries with: npx playwright install chromium');
    return {
      capturedCount: 0,
      mergedCount: 0,
      wroteFile: false,
      missingDependency: true,
      outputFilePath,
    };
  }

  // Mask navigator.webdriver and add realistic browser fingerprint signals.
  // This runs before every page load and is the primary Cloudflare/hCaptcha countermeasure.
  if (!disableStealthArgs) {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'languages', { get: () => ['sv-SE', 'sv', 'en-US', 'en'] });
      Object.defineProperty(navigator, 'plugins', {
        get: () => {
          const arr = [1, 2, 3, 4, 5];
          arr.item = (i) => arr[i];
          arr.namedItem = () => null;
          arr.refresh = () => {};
          return arr;
        },
      });
      // Expose chrome runtime stub so CF bot checks don't see a naked Chromium
      if (!window.chrome) {
        Object.defineProperty(window, 'chrome', { value: { runtime: {} }, writable: true });
      }
    });
  }

  const existingPages = typeof context.pages === 'function' ? context.pages() : [];
  const page = existingPages.length ? existingPages[0] : await context.newPage();

  // Human-like inter-page pacing: random 1.5–4 s between navigations
  const humanDelay = () => new Promise(r => setTimeout(r, 1500 + Math.floor(Math.random() * 2500)));

  const capturedRows = [];
  const seen = new Set();
  let challengePrompts = 0;
  let sessionClosedEarly = false;
  let challengeAborted = false;

  const isClosedSessionError = (err) => /target page, context or browser has been closed|page closed|context closed|browser has been closed/i.test(String(err?.message || err || ''));

  try {
    console.log('  • Opening interactive browser for Indeed capture...');
    console.log(`  • Using persistent browser profile: ${activeProfileDir}`);

    const indeedHomeUrl = 'https://se.indeed.com/?r=us';
    console.log(`  • Warm-up navigate: ${indeedHomeUrl}`);
    await humanDelay();
    try {
      await page.goto(indeedHomeUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      let warmupHtml = '';
      try {
        warmupHtml = await page.content();
      } catch (err) {
        if (isClosedSessionError(err)) {
          sessionClosedEarly = true;
          console.warn('  ⚠ Capture aborted: browser/page session was closed during Indeed homepage warm-up.');
        } else {
          console.warn(`  ⚠ Failed to read Indeed homepage content: ${String(err?.message || err)}`);
        }
      }

      if (!sessionClosedEarly && isIndeedChallengeHtml(warmupHtml)) {
        challengePrompts += 1;
        await waitForEnter(`Indeed homepage challenge detected (attempt ${challengePrompts}/${INDEED_CAPTURE_MAX_CHALLENGE_PROMPTS}). Solve the CAPTCHA in the opened browser window, then press Enter here to continue.`);
        await new Promise(r => setTimeout(r, 2500));

        try {
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
          warmupHtml = await page.content();
          if (isIndeedChallengeHtml(warmupHtml)) {
            console.warn('  ⚠ Indeed challenge still active on homepage warm-up after reload; continuing directly to jobs URLs (these can still load).');
          }
        } catch (err) {
          if (isClosedSessionError(err)) {
            sessionClosedEarly = true;
            console.warn('  ⚠ Capture aborted: browser/page session was closed during homepage challenge handling.');
          } else {
            console.warn(`  ⚠ Failed to reload Indeed homepage after challenge: ${String(err?.message || err)}`);
            console.warn('  ⚠ Continuing to jobs URLs despite homepage reload failure.');
          }
        }
      }
    } catch (err) {
      if (isClosedSessionError(err)) {
        sessionClosedEarly = true;
        console.warn('  ⚠ Capture aborted: browser/page session was closed during Indeed homepage warm-up navigation.');
      } else {
        console.warn(`  ⚠ Failed to open Indeed homepage warm-up URL: ${String(err?.message || err)}`);
      }
    }

    if (sessionClosedEarly || challengeAborted) {
      console.warn('  ⚠ Skipping query capture stage because homepage warm-up did not complete successfully.');
    }

    for (const q of limitedQueryDefs) {
      const queryText = String(q?.query || q?.title || '').trim();
      if (!queryText) continue;

      for (const locationTerm of locationTerms) {
        if (sessionClosedEarly || challengeAborted) break;
        for (let pageIndex = 0; pageIndex < Math.max(1, pagesPerQuery); pageIndex += 1) {
          if (sessionClosedEarly || challengeAborted) break;
          const start = pageIndex * 10;
          const params = new URLSearchParams({
            q: queryText,
            l: locationTerm,
            sort: 'date',
            start: String(start),
          });
          const url = `https://se.indeed.com/jobs?${params.toString()}`;

          console.log(`  • Capture navigate: ${queryText} | ${locationTerm} | page ${pageIndex + 1}/${Math.max(1, pagesPerQuery)}`);
          await humanDelay();
          try {
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
          } catch (err) {
            if (isClosedSessionError(err)) {
              sessionClosedEarly = true;
              console.warn('  ⚠ Capture aborted: browser/page session was closed during navigation.');
              break;
            }
            console.warn(`  ⚠ Failed to open Indeed page: ${String(err?.message || err)}`);
            continue;
          }

          let html = '';
          try {
            html = await page.content();
          } catch (err) {
            if (isClosedSessionError(err)) {
              sessionClosedEarly = true;
              console.warn('  ⚠ Capture aborted: browser/page session was closed while reading page content.');
              break;
            }
            console.warn(`  ⚠ Failed to read Indeed page content: ${String(err?.message || err)}`);
            continue;
          }
          // Simulate a quick human scroll before parsing — helps with lazy-loaded card rendering
          try {
            await page.evaluate(() => window.scrollBy(0, 300 + Math.floor(Math.random() * 300)));
          } catch {
            /* ignore — page may not support scroll yet */
          }

          if (isIndeedChallengeHtml(html)) {
            challengePrompts += 1;
            if (challengePrompts > INDEED_CAPTURE_MAX_CHALLENGE_PROMPTS) {
              challengeAborted = true;
              console.warn(`  ⚠ Indeed challenge repeated ${challengePrompts} times. Aborting capture to avoid CAPTCHA loop.`);
              break;
            }

            await waitForEnter(`Indeed challenge detected (attempt ${challengePrompts}/${INDEED_CAPTURE_MAX_CHALLENGE_PROMPTS}). Solve the CAPTCHA in the opened browser window, then press Enter here to continue.`);
            // Short settling delay so session cookies are written before the next request
            await new Promise(r => setTimeout(r, 2500));
            try {
              await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
              html = await page.content();
              if (isIndeedChallengeHtml(html)) {
                challengeAborted = true;
                console.warn('  ⚠ Indeed challenge still active after reload; aborting capture for this run to avoid repeated CAPTCHA prompts.');
                break;
              }
            } catch (err) {
              if (isClosedSessionError(err)) {
                sessionClosedEarly = true;
                console.warn('  ⚠ Capture aborted: browser/page session was closed after challenge prompt.');
                break;
              }
              console.warn(`  ⚠ Failed to reload after challenge: ${String(err?.message || err)}`);
              continue;
            }
          }

          const parsed = parseIndeedJobCards(html, q?.title || q?.query || 'indeed-capture');
          if (!parsed.length) continue;

          let addedOnPage = 0;
          for (const job of parsed) {
            const normalizedUrl = normalizeIndeedHref(job?.url || '');
            const jk = extractJkFromIndeedHref(normalizedUrl);
            const key = jk || normalizeUrlForId(normalizedUrl);
            if (!key || seen.has(key)) continue;
            seen.add(key);

            capturedRows.push({
              title: repairMojibakeText(String(job?.title || '').trim()),
              company: repairMojibakeText(String(job?.company || 'Okänt').trim()) || 'Okänt',
              location: repairMojibakeText(String(job?.location || '').trim()),
              dateLabel: buildIndeedDateLabelFromDate(job?.posted),
              url: normalizedUrl,
              description: repairMojibakeText(String(job?.description || '').trim()),
            });
            addedOnPage += 1;
          }

          console.log(`    ↳ captured ${addedOnPage} new rows (page total parsed: ${parsed.length})`);
        }
      }

      if (sessionClosedEarly || challengeAborted) break;
    }
  } finally {
    try {
      await context.close();
    } catch {
      // context already closed
    }
  }

  const existingRows = readIndeedSnapshotArrayFromFile(outputFilePath);
  const mergedRows = mergeIndeedSnapshotEntries(existingRows, capturedRows);
  writeIndeedSnapshotArrayToFile(outputFilePath, mergedRows);

  console.log(`  • Indeed capture complete: ${capturedRows.length} new rows, ${mergedRows.length} total rows in ${outputFilePath}`);
  if (sessionClosedEarly) {
    console.warn('  ⚠ Indeed capture ended early because the browser session was closed. Keep the Playwright window open until capture finishes.');
  }
  if (challengeAborted) {
    console.warn('  ⚠ Indeed capture ended early because anti-bot challenge remained active. Wait a bit, keep a persistent profile, and retry later.');
  }
  if (challengePrompts > 0) {
    console.log(`  • Indeed challenge prompts handled: ${challengePrompts}`);
  }

  return {
    capturedCount: capturedRows.length,
    mergedCount: mergedRows.length,
    wroteFile: true,
    missingDependency: false,
    outputFilePath,
  };
}

function resolveIndeedBrowserSnapshotPaths(filePathArg) {
  const cwd = process.cwd();
  const resolvedPaths = [];
  const seen = new Set();

  const pushPath = (rawPath) => {
    const value = String(rawPath || '').trim();
    if (!value) return;
    const resolved = path.resolve(cwd, value);
    if (!fs.existsSync(resolved)) return;
    if (seen.has(resolved)) return;
    seen.add(resolved);
    resolvedPaths.push(resolved);
  };

  const explicitPaths = String(filePathArg || '')
    .split(/[|,;]/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  for (const explicit of explicitPaths) {
    pushPath(explicit);
  }

  // Also include sibling snapshot files so a run can reuse all keyword scans,
  // not only the single file passed via --indeed-browser-file.
  try {
    const siblingFiles = fs
      .readdirSync(cwd)
      .filter((name) => /^indeed-browser-jobs.*\.json$/i.test(name))
      .sort((a, b) => a.localeCompare(b, 'sv'));

    for (const sibling of siblingFiles) {
      pushPath(sibling);
    }
  } catch {
    // ignore directory listing errors
  }

  return resolvedPaths;
}

function loadIndeedBrowserJobsFromFile(filePathArg, queryDefs = [], activeLocations = []) {
  if (!filePathArg) return [];

  try {
    const snapshotPaths = resolveIndeedBrowserSnapshotPaths(filePathArg);
    if (!snapshotPaths.length) {
      console.warn(`  ⚠ Indeed browser file not found: ${filePathArg}`);
      return [];
    }

    const jobs = [];
    const seen = new Set();
    let loadedFiles = 0;
    let loadedRows = 0;
    let locationFilteredRows = 0;
    let matchedQueryRows = 0;

    for (const resolvedPath of snapshotPaths) {
      let parsed = [];
      try {
        const raw = fs.readFileSync(resolvedPath, 'utf8');
        parsed = JSON.parse(raw);
      } catch (err) {
        console.warn(`  ⚠ Failed to parse Indeed browser file (${path.basename(resolvedPath)}): ${String(err?.message || err)}`);
        continue;
      }

      if (!Array.isArray(parsed)) {
        console.warn(`  ⚠ Indeed browser file has invalid format (expected array): ${path.basename(resolvedPath)}`);
        continue;
      }

      loadedFiles += 1;
      for (const item of parsed) {
        const url = normalizeIndeedHref(item?.url || item?.href || '');
        const title = repairMojibakeText(String(item?.title || '').trim());
        if (!url || !title) continue;
        loadedRows += 1;

        const jk = extractJkFromIndeedHref(url);
        const idSlug = jk || url.replace(/[^a-z0-9]/gi, '').slice(-24);
        const id = `indeed-browser:${idSlug}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const company = repairMojibakeText(String(item?.company || 'Okänt').trim()) || 'Okänt';
        const location = repairMojibakeText(String(item?.location || '').trim());
        if (location && activeLocations.length && !isInSelectedLocations({ location }, activeLocations)) {
          locationFilteredRows += 1;
          continue;
        }

        const dateLabel = repairMojibakeText(String(item?.dateLabel || item?.postedLabel || '').trim());
        const posted = parseIndeedDateLabelToDate(dateLabel);
        const description = repairMojibakeText(String(item?.description || item?.snippet || '').trim());
        const matchedQueries = inferMatchedQueries(`${title} ${company} ${location} ${description}`, queryDefs);
        if (matchedQueries.length > 0) {
          matchedQueryRows += 1;
        }

        jobs.push({
          id,
          title,
          company,
          location,
          posted,
          url,
          description,
          matchedQueries,
          source: 'Indeed (Browser Session)',
        });
      }
    }

    if (loadedFiles > 0) {
      console.log(`  • Indeed snapshot rows loaded: ${loadedRows} from ${loadedFiles} file(s)`);
      if (activeLocations.length > 0) {
        console.log(`  • Indeed candidates after location filter: ${jobs.length} kept, ${locationFilteredRows} removed`);
      } else {
        console.log(`  • Indeed candidates after location filter: ${jobs.length} kept`);
      }
      console.log(`  • Indeed candidates with matchedQueries > 0: ${matchedQueryRows}`);
    }

    if (loadedFiles > 1) {
      console.log(`  • Indeed snapshot merge: ${loadedFiles} files loaded`);
    }

    return jobs;
  } catch (err) {
    console.warn(`  ⚠ Failed to load Indeed browser file (${filePathArg}): ${String(err?.message || err)}`);
    return [];
  }
}

function getSkipResultsFilePath(argv) {
  const inlineArg = argv.find(a => a.startsWith('--skip-results-file='));
  if (inlineArg) {
    const value = inlineArg.split('=')[1]?.trim();
    return value || '';
  }

  const idx = argv.indexOf('--skip-results-file');
  if (idx !== -1 && argv[idx + 1]) {
    return String(argv[idx + 1]).trim();
  }

  return '';
}

function ensureTextFileExists(filePath, initialContent = '') {
  if (!filePath) return;

  try {
    const resolved = path.resolve(process.cwd(), filePath);
    const dir = path.dirname(resolved);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (!fs.existsSync(resolved)) {
      fs.writeFileSync(resolved, String(initialContent), 'utf8');
      console.log(`📄 Created missing file: ${filePath}`);
    }
  } catch {
    // ignore
  }
}

function loadSeenUrlsFromResultsFile(filePath) {
  const urls = new Set();
  if (!filePath) return urls;

  try {
    const resolved = path.resolve(process.cwd(), filePath);
    if (!fs.existsSync(resolved)) return urls;

    const lines = fs.readFileSync(resolved, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      // Raw file format: each job's URL is on its own line starting with https://
      if (/^https?:\/\//i.test(trimmed)) {
        urls.add(trimmed.replace(/[?#].*$/, '')); // strip query/fragment for stable match
      }
    }
  } catch {
    // ignore
  }

  return urls;
}

function getGoogleFailureMode(argv) {
  if (argv.includes('--google-fail-closed')) return 'closed';
  if (argv.includes('--google-fail-open')) return 'open';

  const inlineArg = argv.find(a => a.startsWith('--google-failure='));
  if (inlineArg) {
    const mode = String(inlineArg.split('=')[1] || '').trim().toLowerCase();
    if (mode === 'closed' || mode === 'open') return mode;
  }

  const idx = argv.indexOf('--google-failure');
  if (idx !== -1 && argv[idx + 1]) {
    const mode = String(argv[idx + 1]).trim().toLowerCase();
    if (mode === 'closed' || mode === 'open') return mode;
  }

  return 'open';
}

function getSerpApiEngineOverride(argv) {
  const inlineArg = argv.find(a => a.startsWith('--serpapi-engine='));
  let raw = '';

  if (inlineArg) {
    raw = inlineArg.split('=')[1] || '';
  } else {
    const idx = argv.indexOf('--serpapi-engine');
    if (idx !== -1 && argv[idx + 1]) {
      raw = String(argv[idx + 1]);
    }
  }

  const engine = String(raw).trim().toLowerCase();
  if (engine === 'google' || engine === 'duckduckgo') return engine;
  return '';
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function run() {
  if (shouldUseFastMode(process.argv)) {
    applyFastProfile();
  }

  if (shouldUseGoogleSafeMode(process.argv)) {
    applyGoogleSafeProfile();
  }

  const bingOnlyMode = shouldUseBingOnlyMode(process.argv);

  const dryRun  = process.argv.includes('--dry-run');
  // Always export results to .txt files
  const doExport = true;
  const mode = getSearchMode(process.argv);
  const captureHits = shouldCaptureHits(process.argv);
  const skipLocationFilterCli = shouldSkipLocationFilter(process.argv);
  const skipExclusions = shouldSkipExclusions(process.argv);
  const dualSections = shouldDualSections(process.argv);
  const skipAppliedHistory = shouldSkipAppliedHistory(process.argv);
  const filterPdfLinks = shouldFilterPdfLinks(process.argv);
  const skipResultsFilePath = getSkipResultsFilePath(process.argv);
  ensureTextFileExists(skipResultsFilePath, '');
  const seenResultUrls = loadSeenUrlsFromResultsFile(skipResultsFilePath);
  if (seenResultUrls.size > 0) {
    console.log(`  ⏭ Skipping ${seenResultUrls.size} already-seen URLs from: ${skipResultsFilePath}`);
  }
  const linkedinMaxVisibilityMode = shouldUseLinkedinMaxVisibilityMode(process.argv) || shouldUseGoogleLinkedinJobs(process.argv);
  const excludeLinkedinResults = shouldExcludeLinkedinResults(process.argv);
  const webIndividualOnlyMode = shouldUseWebIndividualOnlyMode(process.argv);
  const bingKeepAllMode = shouldUseBingKeepAllMode(process.argv);
  const strictKeywordMatchMode = shouldUseStrictKeywordMatchFilter(process.argv);
  const googleGenericOnly = shouldUseGoogleGenericOnly(process.argv);
  const googleLinkedinJobs = shouldUseGoogleLinkedinJobs(process.argv) || linkedinMaxVisibilityMode;
  const skipLocationFilter = googleLinkedinJobs ? false : skipLocationFilterCli;
  if (googleLinkedinJobs && skipLocationFilterCli) {
    console.warn('   ⚠ --skip-location-filter ignored in --google-linkedin-jobs mode (Stockholm/Uppsala enforced)');
  }
  const forceGoogleWeb = shouldForceGoogleWeb(process.argv) || linkedinMaxVisibilityMode;
  const templateCvOnly = shouldUseTemplateCvOnly(process.argv);
  const platsbankenOnlyMode = shouldUsePlatsbankenOnly(process.argv);
  const platsbankenAllMode = shouldUsePlatsbankenAll(process.argv) || platsbankenOnlyMode;
  const platsbankenPagesOverride = getPlatsbankenPagesOverride(process.argv);
  const platsbankenLimitOverride = getPlatsbankenLimitOverride(process.argv);
  const googleFailureMode = getGoogleFailureMode(process.argv);
  const serpApiEngineOverride = getSerpApiEngineOverride(process.argv);
  if (serpApiEngineOverride) {
    CONFIG.SERPAPI_ENGINE = serpApiEngineOverride;
  } else if (googleLinkedinJobs) {
    CONFIG.SERPAPI_ENGINE = 'google';
  } else if (linkedinMaxVisibilityMode && !String(process.env.SERPAPI_ENGINE || '').trim()) {
    CONFIG.SERPAPI_ENGINE = 'google';
  }
  const exportFilePath = getExportFilePath(process.argv) || './job-search-results.txt';
  const exportRawFilePath = getExportRawFilePath(process.argv) || './job-search-results-unfiltered.txt';
  const indeedBrowserAssisted = shouldUseIndeedBrowserAssisted(process.argv);
  const indeedBrowserIncludeDirect = shouldIncludeDirectIndeedWithBrowserAssisted(process.argv);
  const indeedBrowserUseSnapshot = shouldUseIndeedBrowserSnapshot(process.argv);
  const indeedBrowserFilePath = getIndeedBrowserFilePath(process.argv) || './indeed-browser-jobs.json';
  const indeedBrowserCapture = shouldCaptureIndeedBrowserSnapshot(process.argv);
  const indeedBrowserCaptureOnly = shouldCaptureIndeedBrowserSnapshotOnly(process.argv);
  const indeedBrowserCaptureMaxQueries = getIndeedBrowserCaptureMaxQueries(process.argv);
  const indeedBrowserCapturePages = getIndeedBrowserCapturePages(process.argv);
  const indeedBrowserCaptureHeadless = shouldUseIndeedBrowserCaptureHeadless(process.argv);
  const indeedBrowserCaptureDisableStealthArgs = shouldDisableIndeedBrowserCaptureStealthArgs(process.argv);
  const indeedBrowserCaptureProfileDir = getIndeedBrowserCaptureProfileDir(process.argv);
  const indeedBrowserChannel = getIndeedBrowserChannel(process.argv);
  const indeedBrowserCaptureFilePath = getIndeedBrowserCaptureFilePath(process.argv) || indeedBrowserFilePath;
  const queryFilter = getQueryFilter(process.argv);
  const queryAnyFilters = getQueryAnyFilters(process.argv);
  const titleAnyFilters = getTitleAnyFilters(process.argv);
  const employerAnyFilters = getEmployerAnyFilters(process.argv);
  const excludeTitleAnyFilters = getExcludeTitleFilters(process.argv);
  const excludeEmployerAnyFilters = getExcludeEmployerFilters(process.argv);
  const useTitleEmployerFilter = shouldUseTitleEmployerFilter(process.argv);
  const usePlatsbankenStyleFilter = shouldUsePlatsbankenStyleFilter(process.argv) || useTitleEmployerFilter;
  const postedWithinOverride = getPostedWithinOverride(process.argv);
  const postedWithin = postedWithinOverride || CONFIG.POSTED_WITHIN;
  const pagesPerQuery = getPagesPerQuery(process.argv);
  const locationsOverride = getLocationsOverride(process.argv);
  const includeRemoteSearch = shouldIncludeRemoteSearch(process.argv);
  const minQualify = getMinQualifyOverride(process.argv) ?? QUALIFY_THRESHOLD;
  const minCv = getMinCvOverride(process.argv) ?? CV_MIN_FILTER_THRESHOLD;
  // Default = Stockholm/Uppsala only. Add nationwide only when explicitly requested.
  const activeLocations = locationsOverride
    ? locationsOverride
    : includeRemoteSearch
      ? [...new Set([...SEARCH_LOCATIONS, ...REMOTE_LOCATIONS])]
      : [...SEARCH_LOCATIONS];
  const strictBingOnlyMode = bingOnlyMode;
  const useJobbsafari = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.JOBBSAFARI_ENABLED && !process.argv.includes('--no-jobbsafari');
  const useIndeed = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.INDEED_ENABLED && !process.argv.includes('--no-indeed');
  const useChefsjobb = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.CHEFSJOBB_ENABLED && !process.argv.includes('--no-chefsjobb');
  const usePlatsbanken = !strictBingOnlyMode && CONFIG.PLATSBANKEN_ENABLED && !process.argv.includes('--no-platsbanken');
  const useMonster = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.MONSTER_ENABLED && !process.argv.includes('--no-monster');
  const useKarriar = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.KARRIAR_ENABLED && !process.argv.includes('--no-karriar');
  const useJobbet = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.JOBBET_ENABLED && !process.argv.includes('--no-jobbet');
  const useGoogleWeb = !strictBingOnlyMode && !platsbankenOnlyMode && (CONFIG.GOOGLE_WEB_ENABLED || forceGoogleWeb) && !process.argv.includes('--no-google') && !bingOnlyMode;
  const useBingRss = !platsbankenOnlyMode && (CONFIG.BING_RSS_ENABLED || bingOnlyMode) && !process.argv.includes('--no-bing');
  const useAdzuna = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.ADZUNA_ENABLED && !process.argv.includes('--no-adzuna');
  const useStepStone = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.STEPSTONE_ENABLED && !process.argv.includes('--no-stepstone');
  const useJobbaStatligt = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.JOBBASTATLIGT_ENABLED && !process.argv.includes('--no-jobbastatligt');
  const useCareerjet = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.CAREERJET_ENABLED && !process.argv.includes('--no-careerjet');
  const useAcademicWork = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.ACADEMICWORK_ENABLED && !process.argv.includes('--no-academicwork');
  const useRandstad = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.RANDSTAD_ENABLED && !process.argv.includes('--no-randstad');
  const usePoolia = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.POOLIA_ENABLED && !process.argv.includes('--no-poolia');
  const useBravura = !strictBingOnlyMode && !platsbankenOnlyMode && CONFIG.BRAVURA_ENABLED && !process.argv.includes('--no-bravura');
  const maxQueries = getMaxQueries(process.argv);
  const externalData = await loadExternalProfileData({ templateOnly: templateCvOnly });

  ACTIVE_APPLIED_ENTRY_EXCLUSIONS = [...new Set([
    ...APPLIED_ENTRY_EXCLUSIONS,
    ...externalData.appliedEntries,
  ])];
  ACTIVE_DYNAMIC_CV_TERMS = externalData.cvTerms;
  ACTIVE_DYNAMIC_ROLE_TERMS = externalData.roleTerms;
  ACTIVE_DYNAMIC_QUALIFICATION_TERMS = externalData.qualificationTerms;
  ACTIVE_CV_SOURCE_FILES = externalData.cvSourceFiles || [];

  const dynamicRoleQueries = ACTIVE_DYNAMIC_ROLE_TERMS.map(term => ({
    title: term,
    query: term,
  }));

  const queryUniverse = dedupeRoleQueries([
    ...ROLE_QUERIES,
    ...dynamicRoleQueries,
  ]);

  const exactQueryFilterDef = queryFilter
    ? {
        title: queryFilter,
        query: queryFilter,
      }
    : null;

  const hasExactQueryFilterMatch = exactQueryFilterDef
    ? queryUniverse.some((q) => normalizeText(q?.query || q?.title || '') === normalizeText(queryFilter))
    : false;

  const filteredQueriesRaw = queryAnyFilters.length
    ? queryUniverse.filter((q) => {
        const text = `${q.title || ''} ${q.query || ''}`.toLowerCase();
        return queryAnyFilters.some(token => text.includes(token));
      })
    : queryFilter
      ? dedupeRoleQueries([
          ...(!hasExactQueryFilterMatch && exactQueryFilterDef ? [exactQueryFilterDef] : []),
          ...queryUniverse.filter(q => `${q.title || ''} ${q.query || ''}`.toLowerCase().includes(queryFilter)),
        ])
      : queryUniverse;
  const filteredQueries = maxQueries ? filteredQueriesRaw.slice(0, maxQueries) : filteredQueriesRaw;
  const guestFilteredQueries = !queryFilter && !queryAnyFilters.length
    ? (googleLinkedinJobs
      ? filteredQueries
      : filteredQueries.filter((q) => isPublicFocusedQuery(`${q.title || ''} ${q.query || ''}`)))
    : filteredQueries;


  console.log('\n🔍 Multi-Source Job Search — Calandra Leslie');
  console.log(`   ${guestFilteredQueries.length} queries × ${activeLocations.length} län · concurrency ${CONFIG.CONCURRENCY}`);
  console.log(`   external inputs: workbook=${externalData.stats.workbookLoaded ? 'yes' : 'no'}, jobs-list=${externalData.stats.jobsListLoaded ? 'yes' : 'no'}, security-pdf=${externalData.stats.securityPdfLoaded ? 'yes' : 'no'}, cv-files=${externalData.stats.cvFilesLoaded}`);
  if (externalData.stats.templateOnly) {
    console.log(`   template-cv-only: on (${externalData.stats.templatePdfLoaded ? 'Template.pdf loaded' : 'Template.pdf not found'})`);
  }
  console.log(`   external extracted: applied=${externalData.stats.appliedEntries}, role-terms=${Math.min(externalData.stats.roleTerms, MAX_DYNAMIC_ROLE_TERMS)}, cv-terms=${Math.min(externalData.stats.cvTerms, MAX_DYNAMIC_CV_TERMS)}, qualify-terms=${Math.min(externalData.stats.qualificationTerms, MAX_DYNAMIC_CV_TERMS)}`);
  if (!queryFilter && !queryAnyFilters.length) {
    console.log('   mode: security-focused queries');
  }
  if (queryFilter) {
    console.log(`   query filter: ${queryFilter}`);
  }
  if (queryAnyFilters.length) {
    console.log(`   query any: ${queryAnyFilters.join(', ')}`);
  }
  if (maxQueries) {
    console.log(`   max queries: ${maxQueries}`);
  }
  if (locationsOverride) {
    console.log(`   locations: ${activeLocations.join(' | ')}`);
  } else if (includeRemoteSearch) {
    console.log('   locations: Stockholm/Uppsala + nationwide');
  } else {
    console.log('   locations: Stockholm/Uppsala only');
  }
  console.log(`   posted within: ${postedWithin}`);
  console.log(`   pages/query: ${pagesPerQuery}`);
  console.log(`   thresholds: qualify>=${(minQualify * 100).toFixed(0)}%, cv>=${(minCv * 100).toFixed(1)}%`);
  console.log(`   speed profile: ${ACTIVE_SPEED_PROFILE}`);
  if (GOOGLE_SAFE_MODE_ENABLED) {
    console.log('   google-safe: on (lower request pressure, fewer Google queries)');
  }
  if (useGoogleWeb) {
    console.log(`   google-failure-mode: ${googleFailureMode}`);
    console.log(`   serpapi-engine: ${String(CONFIG.SERPAPI_ENGINE || 'duckduckgo')}`);

    const serpApiKeyPreview = getSerpApiKeyFromEnv();
    const hasValidSerpApiKey = Boolean(
      serpApiKeyPreview &&
      !/YOUR_.*_HERE/i.test(serpApiKeyPreview) &&
      !/^(NO_API_KEY|NONE|N\/A)$/i.test(serpApiKeyPreview)
    );

    if (!hasValidSerpApiKey) {
      console.warn('   ⚠ SERPAPI_KEY / VALUE_SERP_KEY is missing/placeholder. Results-first SerpAPI mode is disabled until you set a real key in .env');
    }
  }
  if (googleLinkedinJobs) {
    console.log('   google-linkedin-jobs: on (Google discovery of linkedin.com/jobs links only)');
  }
  if (linkedinMaxVisibilityMode) {
    console.log('   linkedin-max-visibility: on (keep undated LinkedIn hits in raw export, enforce date cap in final results)');
  }
  if (excludeLinkedinResults) {
    console.log('   exclude-linkedin: on (dropping linkedin.com links from final + raw exports)');
  }
  if (webIndividualOnlyMode) {
    console.log('   web-individual-only: on (dropping generic web listing/search pages from Google/Bing results)');
  }
  if (bingKeepAllMode) {
    console.log('   bing-keep-all: on (preserve Bing RSS candidates through strict filters)');
  }
  if (strictKeywordMatchMode) {
    console.log('   strict-keyword-match: on (require explicit keyword-term match)');
  }
  if (forceGoogleWeb && !CONFIG.GOOGLE_WEB_ENABLED) {
    console.log('   google-on: on (Google source forced for this run)');
  }
  if (platsbankenOnlyMode) {
    console.log('   platsbanken-only: on (all other sources disabled)');
  }
  if (platsbankenAllMode) {
    console.log('   platsbanken-all: on (keyword restrictions disabled for Platsbanken queries)');
  }
  if (platsbankenPagesOverride) {
    console.log(`   platsbanken-pages: ${platsbankenPagesOverride}`);
  }
  if (platsbankenLimitOverride) {
    console.log(`   platsbanken-limit: ${platsbankenLimitOverride} (API max 100)`);
  }
  if (captureHits) {
    console.log('   capture-hits: on (CV gate relaxed)');
  }
  if (skipLocationFilter) {
    console.log('   location filter: skipped');
  }
  if (skipExclusions) {
    console.log('   exclusions: skipped (--skip-exclusions)');
  }
  if (useTitleEmployerFilter) {
    console.log(`   title/employer-filter: on${usePlatsbankenStyleFilter ? ' (platsbanken-style)' : ''}`);
    if (titleAnyFilters.length) console.log(`   title-any: ${titleAnyFilters.join(', ')}`);
    if (employerAnyFilters.length) console.log(`   employer-any: ${employerAnyFilters.join(', ')}`);
    if (excludeTitleAnyFilters.length) console.log(`   exclude-title-any: ${excludeTitleAnyFilters.join(', ')}`);
    if (excludeEmployerAnyFilters.length) console.log(`   exclude-employer-any: ${excludeEmployerAnyFilters.join(', ')}`);
  }
  if (dualSections) {
    console.log('   output: strict + near-match sections');
  }
  // Add new source flags for custom fetchers
  const useLedigaJobb = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-ledigajobb');
  const useJooble = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-jooble');
  const useVakanser = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-vakanser');
  const useTeamtailor = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-teamtailor');
  const useKommunal = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-kommunal');
  const useFMV = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-fmv');
  const useSakerhetsvarlden = !strictBingOnlyMode && !platsbankenOnlyMode && !process.argv.includes('--no-sakerhetsvarlden');
  // Municipality direct sweep — Stockholm & Uppsala län kommuner + region + länsstyrelse
  // Default OFF to avoid repeated 404/timeout noise; enable explicitly with --municipality
  const useMunicipality = !strictBingOnlyMode && !platsbankenOnlyMode && process.argv.includes('--municipality') && !process.argv.includes('--no-municipality');

  const activeSources = [
  ...(useIndeed ? ['Indeed'] : []),
  ...(useJobbsafari ? ['Jobbsafari'] : []),
  ...(useChefsjobb ? ['Chefsjobb'] : []),
  ...(usePlatsbanken ? ['Platsbanken'] : []),
  ...(useMonster ? ['Monster'] : []),
  ...(useKarriar ? ['Karriar'] : []),
  ...(useJobbet ? ['Jobbet'] : []),
  ...(useStepStone ? ['StepStone'] : []),
  ...(useJobbaStatligt ? ['Jobba statligt'] : []),
  ...(useCareerjet ? ['Careerjet'] : []),
  ...(useAcademicWork ? ['Academic Work'] : []),
  ...(useRandstad ? ['Randstad'] : []),
  ...(usePoolia ? ['Poolia'] : []),
  ...(useBravura ? ['Bravura'] : []),
  ...(useBingRss ? ['Bing RSS'] : []),
  ...(useGoogleWeb ? ['Google Web'] : []),
  ...(useAdzuna ? ['Adzuna'] : []),
  ...(useLedigaJobb ? ['LedigaJobb'] : []),
  ...(useJooble ? ['Jooble'] : []),
  ...(useVakanser ? ['Vakanser'] : []),
  ...(useTeamtailor ? ['Teamtailor'] : []),
  ...(useKommunal ? ['Kommunal'] : []),
  ...(useFMV ? ['FMV'] : []),
  ...(useSakerhetsvarlden ? ['Säkerhetsvarlden'] : []),
  ...(useMunicipality ? [`Kommuner SE (${MUNICIPALITY_TARGETS.length} sites)`] : []),
  ];
  console.log(`   source: ${activeSources.join(' + ')}`);
  if (strictBingOnlyMode) {
    console.log('   bing-only: strict source isolation enabled (all non-Bing sources disabled)');
  }
  if (indeedBrowserAssisted && useIndeed) {
    console.log(`   indeed-browser-assisted: on (direct=${indeedBrowserIncludeDirect ? 'on' : 'off'}, snapshot=${indeedBrowserUseSnapshot ? 'on' : 'off'})`);
    if (indeedBrowserUseSnapshot) {
      console.log(`   indeed-browser-file: ${indeedBrowserFilePath}`);
    }
  }
  if (indeedBrowserCapture) {
    console.log(`   indeed-browser-capture: on (file=${indeedBrowserCaptureFilePath}, max-queries=${indeedBrowserCaptureMaxQueries}, pages=${indeedBrowserCapturePages}, headless=${indeedBrowserCaptureHeadless ? 'on' : 'off'}, channel=${indeedBrowserChannel}, stealthArgs=${indeedBrowserCaptureDisableStealthArgs ? 'off' : 'on'}${indeedBrowserCaptureProfileDir ? `, profileDir=${indeedBrowserCaptureProfileDir}` : ''})`);
    if (indeedBrowserCaptureOnly) {
      console.log('   indeed-browser-capture-only: on (capture and exit)');
    }
  }
  if (shouldUseBingOpenWebNoGovMode(process.argv)) {
    console.log('   bing-open-web-no-gov: on (blocking kommun/government + aggregator domains from Bing links)');
  }
  console.log(`   mode: ${mode}\n`);

  if (dryRun) {
    console.log('── DRY RUN: queries that would be sent ──');
    let i = 1;
    for (const q of guestFilteredQueries) {
      for (const area of activeLocations) {
        for (let page = 0; page < pagesPerQuery; page++) {
          const levelsLabel = Array.isArray(q.levels) && q.levels.length ? q.levels.join(',') : 'alla';
          const queryLabel = q.query && q.query !== q.title ? ` → "${q.query}"` : '';
          const start = page * CONFIG.COUNT;
          console.log(`  ${i++}. "${q.title}"${queryLabel} | ${area} | page ${page + 1}/${pagesPerQuery} (start ${start}) | levels ${levelsLabel}`);
        }
      }
    }
    console.log('');
    return;
  }

  if (indeedBrowserCapture) {
    console.log('  ↗ Indeed browser capture mode...');
    const captureResult = await captureIndeedBrowserSnapshot({
      queryDefs: guestFilteredQueries,
      locations: activeLocations,
      outputFilePath: indeedBrowserCaptureFilePath,
      maxQueries: indeedBrowserCaptureMaxQueries,
      pagesPerQuery: indeedBrowserCapturePages,
      headless: indeedBrowserCaptureHeadless,
      browserChannel: indeedBrowserChannel,
      disableStealthArgs: indeedBrowserCaptureDisableStealthArgs,
      profileDirOverride: indeedBrowserCaptureProfileDir,
    });

    if (captureResult?.missingDependency) {
      throw new Error('Playwright is required for --indeed-browser-capture. Install with: npm install playwright');
    }

    if (indeedBrowserCaptureOnly) {
      console.log(`\n✅ Indeed snapshot capture saved to ${indeedBrowserCaptureFilePath}. Exiting (--indeed-browser-capture-only).`);
      return;
    }
  }

  // ── Stage 1: Fetch from all sources including LinkedIn public job pages ──
  const batchResults = [];

  let indeedJobs = [];
  if (useIndeed) {
    console.log('  ↗ Indeed search scan...');
    if (indeedBrowserAssisted) {
      let browserIndeedJobs = [];
      if (indeedBrowserUseSnapshot) {
        browserIndeedJobs = loadIndeedBrowserJobsFromFile(
          indeedBrowserFilePath,
          guestFilteredQueries,
          activeLocations
        );
      }

      let directIndeedJobs = [];
      if (indeedBrowserIncludeDirect) {
        directIndeedJobs = await fetchIndeedJobs({
          queryDefs: guestFilteredQueries,
          locations: activeLocations,
          postedWithin,
          logPrefix: 'Indeed direct fetch (browser-assisted)',
        });
      } else if (!browserIndeedJobs.length) {
        console.warn('  ⚠ Direct Indeed fetch disabled and no snapshot jobs loaded.');
      }

      if (browserIndeedJobs.length) {
        console.log(`  • Loaded ${browserIndeedJobs.length} Indeed candidates from browser session file`);
      } else if (indeedBrowserUseSnapshot) {
        console.warn('  ⚠ No browser-session Indeed jobs found in snapshot file');
      }
      if (directIndeedJobs.length) {
        console.log(`  • Direct Indeed fetched ${directIndeedJobs.length} additional candidates`);
      }

      indeedJobs = [...browserIndeedJobs, ...directIndeedJobs];
    } else {
      indeedJobs = await fetchIndeedJobs({
        queryDefs: guestFilteredQueries,
        locations: activeLocations,
        postedWithin,
        logPrefix: 'Indeed direct fetch',
      });
    }
    console.log(`  ✓ Indeed fetched: ${indeedJobs.length} candidates`);
  }

  let jobbsafariJobs = [];
  if (useJobbsafari) {
    console.log('  ↗ Jobbsafari sitemap scan...');
    jobbsafariJobs = await fetchJobbsafariJobs({
      queryDefs: guestFilteredQueries,
      locations: activeLocations,
    });
    console.log(`  ✓ Jobbsafari fetched: ${jobbsafariJobs.length} candidates`);
  }

  let chefsjobbJobs = [];
  if (useChefsjobb) {
    console.log('  ↗ Chefsjobb title sweep...');
    chefsjobbJobs = await fetchChefsjobbJobs({
      queryDefs: guestFilteredQueries,
    });
    console.log(`  ✓ Chefsjobb fetched: ${chefsjobbJobs.length} candidates`);
  }

  let platsbankenJobs = [];
  if (usePlatsbanken) {
    console.log('  ↗ Platsbanken API sweep...');
    platsbankenJobs = await fetchPlatsbankenJobs({
      queryDefs: guestFilteredQueries,
      postedWithin,
      locations: activeLocations,
      fetchAll: platsbankenAllMode,
      pagesPerQueryOverride: platsbankenPagesOverride,
      limitOverride: platsbankenLimitOverride,
    });
    console.log(`  ✓ Platsbanken fetched: ${platsbankenJobs.length} candidates`);
    if (platsbankenJobs.length > 0) {
      console.log('    Sample Platsbanken jobs:');
      platsbankenJobs.slice(0, 5).forEach(j => {
        console.log(`      - ${j.title} | ${j.company} | ${j.location} | ${j.posted}`);
      });
    } else {
      console.log('    No jobs returned from Platsbanken.');
    }
  }

  let monsterJobs = [];
  if (useMonster) {
    console.log('  ↗ Monster.se search scan...');
    monsterJobs = await fetchMonsterJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Monster fetched: ${monsterJobs.length} candidates`);
  }

  let karriarJobs = [];
  if (useKarriar) {
    console.log('  ↗ Karriar.se search scan...');
    karriarJobs = await fetchKarriarJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Karriar fetched: ${karriarJobs.length} candidates`);
  }

  let jobbetJobs = [];
  if (useJobbet) {
    console.log('  ↗ Jobbet.se search scan...');
    jobbetJobs = await fetchJobbetJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Jobbet fetched: ${jobbetJobs.length} candidates`);
  }

  let stepStoneJobs = [];
  if (useStepStone) {
    console.log('  ↗ StepStone search scan...');
    stepStoneJobs = await fetchStepStoneJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ StepStone fetched: ${stepStoneJobs.length} candidates`);
  }

  let jobbaStatligtJobs = [];
  if (useJobbaStatligt) {
    console.log('  ↗ Jobba statligt sweep...');
    jobbaStatligtJobs = await fetchJobbaStatligtJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Jobba statligt fetched: ${jobbaStatligtJobs.length} candidates`);
  }

  let careerjetJobs = [];
  if (useCareerjet) {
    console.log('  ↗ Careerjet API scan...');
    careerjetJobs = await fetchCareerjetJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Careerjet fetched: ${careerjetJobs.length} candidates`);
  }

  let academicWorkJobs = [];
  if (useAcademicWork) {
    console.log('  ↗ Academic Work search scan...');
    academicWorkJobs = await fetchAcademicWorkJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Academic Work fetched: ${academicWorkJobs.length} candidates`);
  }

  let randstadJobs = [];
  if (useRandstad) {
    console.log('  ↗ Randstad search scan...');
    randstadJobs = await fetchRandstadJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Randstad fetched: ${randstadJobs.length} candidates`);
  }

  let pooliaJobs = [];
  if (usePoolia) {
    console.log('  ↗ Poolia search scan...');
    pooliaJobs = await fetchPooliaJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Poolia fetched: ${pooliaJobs.length} candidates`);
  }

  let bravuraJobs = [];
  if (useBravura) {
    console.log('  ↗ Bravura search scan...');
    bravuraJobs = await fetchBravuraJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Bravura fetched: ${bravuraJobs.length} candidates`);
  }

  let ledigaJobbJobs = [];
  if (useLedigaJobb) {
    console.log('  ↗ LedigaJobb search scan...');
    ledigaJobbJobs = await fetchLedigaJobbJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ LedigaJobb fetched: ${ledigaJobbJobs.length} candidates`);
  }

  let joobleJobs = [];
  if (useJooble) {
    console.log('  ↗ Jooble search scan...');
    joobleJobs = await fetchJoobleJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Jooble fetched: ${joobleJobs.length} candidates`);
  }

  let vakanserJobs = [];
  if (useVakanser) {
    console.log('  ↗ Vakanser search scan...');
    vakanserJobs = await fetchVakanserJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Vakanser fetched: ${vakanserJobs.length} candidates`);
  }

  let teamtailorJobs = [];
  if (useTeamtailor) {
    console.log('  ↗ Teamtailor (Centio) sweep...');
    teamtailorJobs = await fetchTeamtailorJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Teamtailor fetched: ${teamtailorJobs.length} candidates`);
  }

  let kommunalJobs = [];
  if (useKommunal) {
    console.log('  ↗ Kommunal.se sweep...');
    kommunalJobs = await fetchKommunalJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Kommunal fetched: ${kommunalJobs.length} candidates`);
  }

  let fmvJobs = [];
  if (useFMV) {
    console.log('  ↗ FMV.se sweep...');
    fmvJobs = await fetchFMVJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ FMV fetched: ${fmvJobs.length} candidates`);
  }

  let sakerhetsvarldenJobs = [];
  if (useSakerhetsvarlden) {
    console.log('  ↗ Säkerhetsvarlden.se sweep...');
    sakerhetsvarldenJobs = await fetchSakerhetsvarldenJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Säkerhetsvarlden fetched: ${sakerhetsvarldenJobs.length} candidates`);
  }

  let googleWebJobs = [];
  if (useGoogleWeb) {
    console.log('  ↗ Google web/company-career scan...');
    googleWebJobs = await fetchGoogleWebJobs({
      queryDefs: guestFilteredQueries,
      filterPdfLinks,
      genericOnly: googleGenericOnly,
      linkedinJobsOnly: googleLinkedinJobs,
    });
    console.log(`  ✓ Google Web fetched: ${googleWebJobs.length} candidates`);

    if (GOOGLE_WEB_DISABLED_FOR_RUN && googleFailureMode === 'closed') {
      throw new Error(`Google Web disabled during run (${GOOGLE_WEB_DISABLE_REASON || 'blocked by upstream'})`);
    }
  }

  let bingRssJobs = [];
  if (useBingRss) {
    console.log('  ↗ Bing RSS scan...');
    bingRssJobs = await fetchBingRssJobs({
      queryDefs: guestFilteredQueries,
    });
    console.log(`  ✓ Bing RSS fetched: ${bingRssJobs.length} candidates`);
  }

  if (googleLinkedinJobs) {
    const linkedinDirectOnly = shouldUseLinkedinDirectOnlyMode(process.argv);
    const beforeGoogleWeb = googleWebJobs.length;
    const beforeBing = bingRssJobs.length;
    googleWebJobs = googleWebJobs.filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || ''));
    bingRssJobs = bingRssJobs.filter((job) => linkedinDirectOnly ? isLinkedInDirectJobUrl(job?.url || '') : isLinkedInJobUrl(job?.url || ''));

    const allowLinkedinHost = (url) => {
      try {
        const host = String(new URL(String(url || '')).hostname || '').toLowerCase();
        return host === 'linkedin.com' || host.endsWith('.linkedin.com');
      } catch {
        return false;
      }
    };

    googleWebJobs = googleWebJobs.filter((job) => allowLinkedinHost(job?.url || ''));
    bingRssJobs = bingRssJobs.filter((job) => allowLinkedinHost(job?.url || ''));

    if (!linkedinDirectOnly) {
      googleWebJobs = preferLinkedInIndividualJobs(googleWebJobs);
      bingRssJobs = preferLinkedInIndividualJobs(bingRssJobs);
    }

    console.log(`  • LinkedIn URL filter (${linkedinDirectOnly ? 'direct /jobs/view only' : 'all /jobs URLs'}): Google ${beforeGoogleWeb}→${googleWebJobs.length}, Bing ${beforeBing}→${bingRssJobs.length}`);
  }

  let adzunaJobs = [];
  if (useAdzuna) {
    console.log('  ↗ Adzuna API scan...');
    adzunaJobs = await fetchAdzunaJobs({
      queryDefs: guestFilteredQueries,
      locations: activeLocations,
      postedWithin,
    });
    console.log(`  ✓ Adzuna fetched: ${adzunaJobs.length} candidates`);
  }

  let linkedinPublicJobs = [];
  const useLinkedinPublicSource = !platsbankenOnlyMode
    && !strictBingOnlyMode
    && !process.argv.includes('--no-linkedin')
    && (process.argv.includes('--linkedin-public') || process.argv.includes('--with-linkedin'));
  if (useLinkedinPublicSource) {
    console.log('  ↗ LinkedIn public job search...');
    linkedinPublicJobs = await fetchLinkedInPublicJobs({
      queryDefs: guestFilteredQueries,
    });
    console.log(`  ✓ LinkedIn fetched: ${linkedinPublicJobs.length} candidates`);
  }

  let municipalityJobs = [];
  if (useMunicipality) {
    console.log(`  ↗ Municipality sweep — ${MUNICIPALITY_TARGETS.length} Stockholm/Uppsala kommuner + region + länsstyrelse...`);
    municipalityJobs = await fetchMunicipalityJobs({ queryDefs: guestFilteredQueries });
    console.log(`  ✓ Municipality sweep fetched: ${municipalityJobs.length} security-relevant candidates`);
  }

  if (useGoogleWeb && GOOGLE_WEB_DISABLED_FOR_RUN && googleFailureMode === 'open') {
    console.warn(`  ⚠ Google Web was disabled for this run (${GOOGLE_WEB_DISABLE_REASON || 'blocked by upstream'}). Continuing with other sources.`);
  }

  // ── Stage 3: Deduplicate ──
  const mergedBatchResults = [...batchResults];
  if (indeedJobs.length) {
    mergedBatchResults.push(indeedJobs);
  }
  if (jobbsafariJobs.length) {
    mergedBatchResults.push(jobbsafariJobs);
  }
  if (chefsjobbJobs.length) {
    mergedBatchResults.push(chefsjobbJobs);
  }
  if (platsbankenJobs.length) {
    mergedBatchResults.push(platsbankenJobs);
  }
  if (monsterJobs.length) {
    mergedBatchResults.push(monsterJobs);
  }
  if (karriarJobs.length) {
    mergedBatchResults.push(karriarJobs);
  }
  if (jobbetJobs.length) {
    mergedBatchResults.push(jobbetJobs);
  }
  if (stepStoneJobs.length) {
    mergedBatchResults.push(stepStoneJobs);
  }
  if (jobbaStatligtJobs.length) {
    mergedBatchResults.push(jobbaStatligtJobs);
  }
  if (careerjetJobs.length) {
    mergedBatchResults.push(careerjetJobs);
  }
  if (academicWorkJobs.length) {
    mergedBatchResults.push(academicWorkJobs);
  }
  if (randstadJobs.length) {
    mergedBatchResults.push(randstadJobs);
  }
  if (pooliaJobs.length) {
    mergedBatchResults.push(pooliaJobs);
  }
  if (bravuraJobs.length) {
    mergedBatchResults.push(bravuraJobs);
  }
  if (ledigaJobbJobs.length) {
    mergedBatchResults.push(ledigaJobbJobs);
  }
  if (joobleJobs.length) {
    mergedBatchResults.push(joobleJobs);
  }
  if (vakanserJobs.length) {
    mergedBatchResults.push(vakanserJobs);
  }
  if (teamtailorJobs.length) {
    mergedBatchResults.push(teamtailorJobs);
  }
  if (kommunalJobs.length) {
    mergedBatchResults.push(kommunalJobs);
  }
  if (fmvJobs.length) {
    mergedBatchResults.push(fmvJobs);
  }
  if (sakerhetsvarldenJobs.length) {
    mergedBatchResults.push(sakerhetsvarldenJobs);
  }
  if (googleWebJobs.length) {
    mergedBatchResults.push(googleWebJobs);
  }
  if (bingRssJobs.length) {
    mergedBatchResults.push(bingRssJobs);
  }
  if (adzunaJobs.length) {
    mergedBatchResults.push(adzunaJobs);
  }
  if (linkedinPublicJobs.length) {
    mergedBatchResults.push(linkedinPublicJobs);
  }
  if (municipalityJobs.length) {
    mergedBatchResults.push(municipalityJobs);
  }

  let allCandidatesPreDedupe = mergedBatchResults
    .filter((batch) => !batch?.error && Array.isArray(batch))
    .flatMap((batch) => batch);

  if (excludeLinkedinResults) {
    // Only exclude non-job LinkedIn URLs; job pages are now fetched directly
    const before = allCandidatesPreDedupe.length;
    allCandidatesPreDedupe = allCandidatesPreDedupe.filter((job) => {
      const url = job?.url || '';
      return !isLinkedInUrl(url) || isLinkedInJobUrl(url);
    });
    console.log(`  LinkedIn URL exclusion (non-job pages removed): ${before}→${allCandidatesPreDedupe.length}`);
  }
  if (webIndividualOnlyMode) {
    const before = allCandidatesPreDedupe.length;
    allCandidatesPreDedupe = allCandidatesPreDedupe.filter((job) => !shouldDropGenericWebListing(job, webIndividualOnlyMode));
    console.log(`  Web individual-only filter (raw pool): ${before}→${allCandidatesPreDedupe.length}`);
  }
  console.log(`  Total fetched candidates (all sweeps, pre-dedupe): ${allCandidatesPreDedupe.length}`);

  const seen = new Map();
  for (const batch of mergedBatchResults) {
    if (batch?.error) continue;
    for (const job of batch) {
      if (!seen.has(job.id)) {
        seen.set(job.id, {
          ...job,
          matchedQueries: Array.isArray(job?.matchedQueries) ? [...job.matchedQueries] : [],
          sources: collectJobSources(job),
        });
      } else {
        const existing = seen.get(job.id);
        existing.matchedQueries.push(...(Array.isArray(job?.matchedQueries) ? job.matchedQueries : []));
        existing.sources = [...new Set([...collectJobSources(existing), ...collectJobSources(job)])];
      }
    }
  }
  let deduped = [...seen.values()];
  if (excludeLinkedinResults) {
    const before = deduped.length;
    deduped = deduped.filter((job) => {
      const url = job?.url || '';
      return !isLinkedInUrl(url) || isLinkedInJobUrl(url);
    });
    console.log(`  LinkedIn URL exclusion (deduped pool): ${before}→${deduped.length}`);
  }
  if (webIndividualOnlyMode) {
    const before = deduped.length;
    deduped = deduped.filter((job) => !shouldDropGenericWebListing(job, webIndividualOnlyMode));
    console.log(`  Web individual-only filter (deduped pool): ${before}→${deduped.length}`);
  }
  if (seenResultUrls.size > 0) {
    const beforeSkip = deduped.length;
    deduped = deduped.filter(j => {
      const normalUrl = (j.url || '').replace(/[?#].*$/, '');
      return !seenResultUrls.has(normalUrl);
    });
    console.log(`\n  Skipped ${beforeSkip - deduped.length} already-seen results from previous run`);
  }
  console.log(`\n  Deduplicated: ${deduped.length} unique postings`);

  const isBingRssJob = (job) => collectJobSources(job).some((source) => /bing rss/i.test(String(source || '')));

  const windowedRawCandidates = allCandidatesPreDedupe.filter((job) => {
    if (bingKeepAllMode && isBingRssJob(job)) return true;
    return shouldKeepUndatedLinkedinBypass(job, postedWithin, linkedinMaxVisibilityMode);
  });
  if (postedWithinToDays(postedWithin) != null) {
    console.log(`  Raw candidates within posted window: ${windowedRawCandidates.length}`);
    const beforeWindow = deduped.length;
    deduped = deduped.filter((job) => {
      if (bingKeepAllMode && isBingRssJob(job)) return true;
      return shouldKeepUndatedLinkedinBypass(job, postedWithin, linkedinMaxVisibilityMode);
    });
    console.log(`  After posted-within filter: ${deduped.length} postings (${beforeWindow - deduped.length} removed)`);
  }

  // ── Stage 4a: Filter PDF-link jobs ──
  const noPdfDeduped = filterPdfLinks
    ? deduped.filter(j => !/\.pdf(\?.*)?$/i.test(j.url || ''))
    : deduped;
  if (filterPdfLinks) {
    console.log(`  After PDF-link filter: ${noPdfDeduped.length} postings`);
  }

  // ── Stage 4: Inclusion + exclusion filters ──
  // Enforce Stockholm/Uppsala-only filtering for final output.
  const inRegion = noPdfDeduped.filter((j) => {
    if (bingKeepAllMode && isBingRssJob(j)) return true;
    if (isInSelectedLocations(j, activeLocations)) return true;

    if (!googleLinkedinJobs || !isLinkedInJobUrl(j?.url || '')) {
      return false;
    }

    const combinedText = normalizeText(`${j?.title || ''} ${j?.description || ''} ${j?.location || ''} ${j?.url || ''}`);
    const hasTargetCountySignal = /\b(stockholm|uppsala|stockholms\s*lan|uppsala\s*lan)\b/i.test(combinedText);
    const hasForeignSignal = /\b(berlin|germany|deutschland|france|frankrike|espan?a|spain|uk|united\s*kingdom|london|paris|madrid|italy|poland|netherlands|norway|denmark|finland)\b/i.test(combinedText);

    return hasTargetCountySignal && !hasForeignSignal;
  });
  if (skipLocationFilter) {
    console.warn(`  ⚠ --skip-location-filter ignored to enforce Stockholm/Uppsala-only output (${inRegion.length} postings).`);
  } else {
    console.log(`  In Stockholm/Uppsala län area: ${inRegion.length} postings`);
  }

  const titleEmployerFiltered = useTitleEmployerFilter
    ? inRegion.filter((j) =>
        (bingKeepAllMode && isBingRssJob(j))
        || passesTitleEmployerQualityFilter(j, {
          titleAny: titleAnyFilters,
          employerAny: employerAnyFilters,
          excludeTitleAny: excludeTitleAnyFilters,
          excludeEmployerAny: excludeEmployerAnyFilters,
          platsbankenStyle: usePlatsbankenStyleFilter,
        })
      )
    : inRegion;
  if (useTitleEmployerFilter) {
    console.log(`  After title/employer quality filter: ${titleEmployerFiltered.length} postings`);
  }

  const strictKeywordFiltered = strictKeywordMatchMode
    ? titleEmployerFiltered
      .filter((j) => (bingKeepAllMode && isBingRssJob(j)) || matchesStrictKeywordTerms(j))
    : titleEmployerFiltered;
  if (strictKeywordMatchMode) {
    console.log(`  After strict keyword match filter: ${strictKeywordFiltered.length} postings`);
  }

  const nonExcluded = skipExclusions
    ? strictKeywordFiltered
    : strictKeywordFiltered.filter(j => (bingKeepAllMode && isBingRssJob(j)) || !isExcluded(j));
  if (skipExclusions) {
    console.log(`  Exclusion lists skipped: ${nonExcluded.length} postings`);
  } else {
    console.log(`  After exclusions: ${nonExcluded.length} postings`);
  }

  const filtered = nonExcluded;
  console.log(`  After relevance sweep: ${filtered.length} postings\n`);

  // ── Stage 5: Exclude already-applied from workbook + score ──
  const nonApplied = skipAppliedHistory
    ? filtered
    : filtered.filter(j => (bingKeepAllMode && isBingRssJob(j)) || !isAlreadyApplied(j));
  if (!skipAppliedHistory) {
    console.log(`  After applied-file exclusion: ${nonApplied.length} postings\n`);
  } else {
    console.log(`  Applied history skipped: ${nonApplied.length} postings\n`);
  }

  const qualificationQualified = nonApplied.filter(j => (bingKeepAllMode && isBingRssJob(j)) || hasMinimumQualificationScore(j, minQualify));
  console.log(`  After qualification filter (>= ${(minQualify * 100).toFixed(0)}%): ${qualificationQualified.length} postings`);

  const cvQualified = qualificationQualified.filter(j => (bingKeepAllMode && isBingRssJob(j)) || hasMinimumCvScore(j, minCv));
  console.log(`  After CV filter (>= ${(minCv * 100).toFixed(1)}%): ${cvQualified.length} postings\n`);

  for (const job of cvQualified) job.score = scoreJob(job);

  // ── Stage 6: Sort ──
  const all = [...cvQualified].sort((a,b) => b.score - a.score);

  const strictQualified = nonExcluded
    .filter(j => (bingKeepAllMode && isBingRssJob(j)) || passesRelevanceSweep(j, mode, false, skipExclusions))
    .filter(j => (bingKeepAllMode && isBingRssJob(j)) || hasMinimumQualificationScore(j, minQualify))
    .filter(j => (bingKeepAllMode && isBingRssJob(j)) || hasMinimumCvScore(j, minCv));
  const strictQualifiedNonApplied = skipAppliedHistory
    ? strictQualified
    : strictQualified.filter(j => (bingKeepAllMode && isBingRssJob(j)) || !isAlreadyApplied(j));
  for (const job of strictQualifiedNonApplied) {
    if (!Number.isFinite(job.score)) job.score = scoreJob(job);
  }

  const strictIdSet = new Set(strictQualifiedNonApplied.map(j => j.id));
  const nearMatchCandidates = nonExcluded
    .filter(j => !strictIdSet.has(j.id))
    .filter(j => (bingKeepAllMode && isBingRssJob(j)) || (skipAppliedHistory ? true : !isAlreadyApplied(j)))
    .filter(j => (bingKeepAllMode && isBingRssJob(j)) || hasMinimumQualificationScore(j, minQualify))
    .filter(j => (bingKeepAllMode && isBingRssJob(j)) || hasMinimumCvScore(j, minCv))
    .filter(j => {
      if (bingKeepAllMode && isBingRssJob(j)) return true;
      const title = j.title || '';
      const queryText = (j.matchedQueries || []).join(' ');
      const hasSecurityEvidence =
        SECURITY_SCAN_PATTERN.test(title) ||
        SECURITY_SCAN_PATTERN.test(queryText) ||
        SECURITY_SCAN_PATTERN.test(j.company || '') ||
        PUBLIC_HIGH_CONFIDENCE_EMPLOYER_PATTERN.test(j.company || '');

      const genericHandlaggareWithoutSecurity =
        /\bhandläggare\b/i.test(title) && !SECURITY_SCAN_PATTERN.test(title);

      if (!hasSecurityEvidence) return false;
      if (genericHandlaggareWithoutSecurity) return false;

      return (
        HIGH_CONFIDENCE_SECURITY_TITLE_PATTERN.test(title) ||
        RELEVANT_TITLE_PATTERN.test(title) ||
        STRONG_SAFETY_TITLE_PATTERN.test(title) ||
        cvMatchScore(j) >= 0.35
      );
    });

  for (const job of nearMatchCandidates) {
    job.score = scoreJob(job);
  }

  const nearMatchSorted = [...nearMatchCandidates].sort((a, b) => b.score - a.score);

  // ── Output ──
  const lines = dualSections
    ? formatOutputDualSections(strictQualifiedNonApplied, nearMatchSorted, {
        mode,
        postedWithin,
        pagesPerQuery,
        captureHits,
        minQualify,
      })
    : formatOutput(all);
  const rawLines = formatRawOutput(windowedRawCandidates);
  console.log(lines);

  if (doExport) {
    const filteredPath = exportFilePath;
    const unfilteredPath = exportRawFilePath;
    const indeedSourcePattern = /indeed/i;
    const finalIndeedExported = all.filter((job) => collectJobSources(job).some((source) => indeedSourcePattern.test(String(source || ''))));
    const finalIndeedRawExported = windowedRawCandidates.filter((job) => collectJobSources(job).some((source) => indeedSourcePattern.test(String(source || ''))));
    require('fs').writeFileSync(filteredPath, `\uFEFF${lines}`, 'utf8');
    require('fs').writeFileSync(unfilteredPath, `\uFEFF${rawLines}`, 'utf8');
    console.log(`  • Indeed final exported: ${finalIndeedExported.length} filtered / ${finalIndeedRawExported.length} raw`);
    console.log(`\n📄 Exported to ${filteredPath}`);
    console.log(`📄 Exported raw candidates to ${unfilteredPath}`);
  }
}

function formatOutput(jobs) {
  const sep = '-'.repeat(72);
  const lines = [
    sep,
    `JOB SEARCH RESULTS  ${new Date().toLocaleDateString('sv-SE')}`,
    `${jobs.filter(j => !isAlreadyApplied(j)).length} new / ${jobs.filter(j => isAlreadyApplied(j)).length} applied`,
    sep,
  ];

  for (const job of jobs) {
    const status    = isAlreadyApplied(job) ? '[APPLIED]' : '[NEW]';
    const locationLabel = String(job?.location || '').trim() || 'okänd plats';
    const postedLabel = dayLabel(job?.posted);
    const sourceLabel = formatJobSourceLabel(job);
    const urlLabel = String(job?.url || '').trim() || '-';

    lines.push('');
    lines.push(`${status}  ${job.title} — ${job.company}`);
    lines.push(`     Källa: ${sourceLabel}`);
    lines.push(`     Plats: ${locationLabel} · Publicerad: ${postedLabel}`);
    lines.push(`     Länk: ${urlLabel}`);
  }

  lines.push('');
  lines.push(sep);
  return lines.join('\n');
}

function formatRawOutput(jobs) {
  const sep = '-'.repeat(72);
  const rows = Array.isArray(jobs) ? jobs : [];

  const lines = [
    sep,
    `RAW JOB SEARCH CANDIDATES  ${new Date().toLocaleDateString('sv-SE')}`,
    `${rows.length} total candidates (pre-filter)`,
    sep,
  ];

  const sorted = [...rows].sort((a, b) => {
    const aTime = a?.posted && !Number.isNaN(new Date(a.posted).getTime()) ? new Date(a.posted).getTime() : 0;
    const bTime = b?.posted && !Number.isNaN(new Date(b.posted).getTime()) ? new Date(b.posted).getTime() : 0;
    return bTime - aTime;
  });

  for (const job of sorted) {
    const status = isAlreadyApplied(job) ? '[APPLIED]' : '[NEW]';
    const locationLabel = String(job?.location || '').trim() || 'okänd plats';
    const postedLabel = dayLabel(job?.posted);
    const sourceLabel = formatJobSourceLabel(job);
    const urlLabel = String(job?.url || '').trim() || '-';

    lines.push('');
    lines.push(`${status}  ${(job.title || 'Okänd tjänst')} — ${(job.company || 'Okänt')}`);
    lines.push(`     Källa: ${sourceLabel}`);
    lines.push(`     Plats: ${locationLabel} · Publicerad: ${postedLabel}`);
    lines.push(`     Länk: ${urlLabel}`);
  }

  lines.push('');
  lines.push(sep);
  return lines.join('\n');
}

function formatOutputDualSections(strictJobs, nearJobs, meta = {}) {
  const sep = '-'.repeat(72);
  const qualifyPct = Number.isFinite(meta.minQualify) ? meta.minQualify : QUALIFY_THRESHOLD;
  const qualifyPctLabel = `${(qualifyPct * 100).toFixed(0)}%+`;
  const lines = [
    sep,
    `JOB SEARCH RESULTS  ${new Date().toLocaleDateString('sv-SE')}`,
    `Strict qualified (${qualifyPctLabel}): ${strictJobs.length} / Near-match title hits: ${nearJobs.length}`,
    `Mode: ${meta.mode || 'strict'} / Posted within: ${meta.postedWithin || CONFIG.POSTED_WITHIN} / Pages: ${meta.pagesPerQuery || CONFIG.PAGES_PER_QUERY}`,
    sep,
    '',
    `SECTION A — STRICT QUALIFIED (${qualifyPctLabel})`,
    sep,
  ];

  if (!strictJobs.length) {
    lines.push('(No strict-qualified jobs found)');
  } else {
    for (const job of strictJobs) {
      const locationLabel = String(job?.location || '').trim() || 'okänd plats';
      const postedLabel = dayLabel(job?.posted);
      const sourceLabel = formatJobSourceLabel(job);
      const urlLabel = String(job?.url || '').trim() || '-';

      lines.push('');
      lines.push(`[QUALIFIED]  ${job.title} — ${job.company}`);
      lines.push(`     Källa: ${sourceLabel}`);
      lines.push(`     Plats: ${locationLabel} · Publicerad: ${postedLabel}`);
      lines.push(`     Länk: ${urlLabel}`);
    }
  }

  lines.push('');
  lines.push('SECTION B — NEAR-MATCH TITLE HITS (MANUAL REVIEW)');
  lines.push(sep);

  if (!nearJobs.length) {
    lines.push('(No near-match title hits found)');
  } else {
    for (const job of nearJobs) {
      const locationLabel = String(job?.location || '').trim() || 'okänd plats';
      const postedLabel = dayLabel(job?.posted);
      const sourceLabel = formatJobSourceLabel(job);
      const urlLabel = String(job?.url || '').trim() || '-';

      lines.push('');
      lines.push(`[NEAR-MATCH]  ${job.title} — ${job.company}`);
      lines.push(`     Källa: ${sourceLabel}`);
      lines.push(`     Plats: ${locationLabel} · Publicerad: ${postedLabel}`);
      lines.push(`     Länk: ${urlLabel}`);
    }
  }

  lines.push('');
  lines.push(sep);
  return lines.join('\n');
}

function dayLabel(date) {
  if (!date || Number.isNaN(date.getTime())) return 'okänt datum';
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days === 0) return 'idag';
  if (days === 1) return 'igår';
  return `${days} dagar sedan`;
}

function buildCvMatchLabel() {
  if (!ACTIVE_CV_SOURCE_FILES.length) return '';

  const preferredFiles = ACTIVE_CV_SOURCE_FILES.filter((file) =>
    /security\.pdf|calandra\.leslie\s+sve\.pdf/i.test(file)
  );
  const chosenFiles = (preferredFiles.length ? preferredFiles : ACTIVE_CV_SOURCE_FILES).slice(0, 2);
  const remainder = ACTIVE_CV_SOURCE_FILES.length - chosenFiles.length;
  const suffix = remainder > 0 ? ` + ${remainder} till` : '';

  return ` (${chosenFiles.join(' + ')}${suffix})`;
}

function collectJobSources(job) {
  const sources = [];
  if (Array.isArray(job?.sources)) {
    for (const source of job.sources) {
      const normalized = String(source || '').trim();
      if (normalized) sources.push(normalized);
    }
  }

  const primary = String(job?.source || '').trim();
  if (primary) sources.push(primary);

  return [...new Set(sources)];
}

function formatJobSourceLabel(job) {
  const sources = collectJobSources(job);
  return sources.length ? sources.join(', ') : 'Okänd källa';
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function randomInt(min, max) {
  const lo = Math.max(0, Number(min) || 0);
  const hi = Math.max(lo, Number(max) || lo);
  return lo === hi
    ? lo
    : Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function exponentialBackoffMs(attempt) {
  const base = Math.max(250, Number(CONFIG.RETRY_BASE_MS) || 2000);
  const exp = Math.max(0, Number(attempt) || 0);
  const raw = base * (2 ** exp);
  const capped = Math.min(raw, 30_000);
  const jitter = randomInt(100, 900);
  return capped + jitter;
}

run().catch(err => {
  console.error('\n❌ Fatal error:', err.message);
  process.exit(1);
});