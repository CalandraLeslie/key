const fs = require('fs');

const files = fs.readdirSync('.').filter((f) => /^indeed-browser-jobs.*\.json$/i.test(f));
const all = [];

for (const f of files) {
  try {
    const arr = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (Array.isArray(arr)) {
      for (const row of arr) {
        all.push({ ...row, __sourceFile: f });
      }
    }
  } catch {
    // ignore bad json files
  }
}

const byKey = new Map();
const byUrl = new Map();

function getJk(url = '') {
  const m = String(url).match(/[?&]jk=([a-zA-Z0-9]+)/);
  return m ? m[1].toLowerCase() : '';
}

for (const row of all) {
  const url = String(row?.url || '').trim();
  const jk = getJk(url);
  const fallback = `fallback:${String(row?.title || '')}|${String(row?.company || '')}|${String(row?.location || '')}`;
  const key = jk || (url ? `url:${url}` : fallback);

  if (!byKey.has(key)) {
    byKey.set(key, {
      ...row,
      _dedupeKey: key,
      _jk: jk,
      _url: url,
      _sources: [row.__sourceFile].filter(Boolean),
    });
  } else {
    const ex = byKey.get(key);
    ex._sources = [...new Set([...(ex._sources || []), row.__sourceFile].filter(Boolean))];
    if (!ex.description && row.description) ex.description = row.description;
    if (!ex.posted && row.posted) ex.posted = row.posted;
    if (!ex.location && row.location) ex.location = row.location;
    if (!ex.company && row.company) ex.company = row.company;
    if (!ex.title && row.title) ex.title = row.title;
    if (!ex.url && url) ex.url = url;
  }

  if (url) byUrl.set(url, row);
}

const deduped = [...byKey.values()].map((r) => {
  const c = { ...r };
  delete c.__sourceFile;
  return c;
});

deduped.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'sv'));

fs.writeFileSync('indeed-snapshots-merged-deduped.json', JSON.stringify(deduped, null, 2));

const lines = [];
lines.push(`Merged snapshot files: ${files.length}`);
lines.push(`Total rows across files: ${all.length}`);
lines.push(`Unique annons by URL: ${byUrl.size}`);
lines.push(`Unique annons (deduped key, pref jk): ${deduped.length}`);
lines.push('');

for (let i = 0; i < deduped.length; i += 1) {
  const r = deduped[i];
  lines.push(`${i + 1}. ${String(r.title || 'Untitled').trim()} — ${String(r.company || 'Okänt företag').trim()}`);
  lines.push(`   Plats: ${String(r.location || 'Okänd plats').trim()}`);
  lines.push(`   JK: ${r._jk || '-'}`);
  lines.push(`   URL: ${String(r.url || '').trim() || '-'}`);
  lines.push(`   Källfiler: ${(r._sources || []).join(', ') || '-'}`);
  lines.push('');
}

fs.writeFileSync('indeed-snapshots-merged-deduped.txt', lines.join('\n'));

console.log(JSON.stringify({
  snapshotFiles: files,
  totalRows: all.length,
  uniqueByUrl: byUrl.size,
  uniqueDeduped: deduped.length,
  jsonOut: 'indeed-snapshots-merged-deduped.json',
  txtOut: 'indeed-snapshots-merged-deduped.txt',
}, null, 2));
