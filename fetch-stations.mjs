// Downloads every fuel station in each African country from OpenStreetMap (Overpass API)
// and writes one compact file per country: stations/<CC>.json
// Run: node fetch-stations.mjs            (all countries)
//      node fetch-stations.mjs MA DZ TN   (only these)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';

const ALL = ['AO','BF','BI','BJ','BW','CD','CF','CG','CI','CM','CV','DJ','DZ','EG','EH','ER','ET','GA','GH','GM','GN','GQ','GW',
  'KE','KM','LR','LS','LY','MA','MG','ML','MR','MU','MW','MZ','NA','NE','NG','RW','SC','SD','SL','SN','SO','SS','ST','SZ','TD',
  'TG','TN','TZ','UG','ZA','ZM','ZW'];
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function compact(e) {
  const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
  if (lat == null || lng == null) return null;
  const t = e.tags || {};
  const row = { i: e.type[0] + e.id, a: +lat.toFixed(6), o: +lng.toFixed(6) };
  const b = t.brand || t.operator; if (b) row.b = b;
  if (t.name && t.name !== b) row.n = t.name;
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  if (street) row.s = street;
  const city = t['addr:city'] || t['addr:place']; if (city) row.c = city;
  return row;
}

async function fetchCountry(cc) {
  const q = `[out:json][timeout:300];area["ISO3166-1"="${cc}"][admin_level=2]->.a;(node["amenity"="fuel"](area.a);way["amenity"="fuel"](area.a););out center tags;`;
  for (const url of SERVERS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'FuelFinder-data/1.0 (weekly station list; GitHub Actions)' },
          body: 'data=' + encodeURIComponent(q),
          signal: AbortSignal.timeout(330000),
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const d = await r.json();
        return (d.elements || []).map(compact).filter(Boolean);
      } catch (e) {
        console.warn(`  ${cc}: ${url} attempt ${attempt} failed: ${e.message}`);
        await sleep(15000);
      }
    }
  }
  return null;
}

const list = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
mkdirSync('stations', { recursive: true });
const summary = {};
for (const cc of list) {
  const rows = await fetchCountry(cc);
  const file = `stations/${cc}.json`;
  if (rows && rows.length) {
    writeFileSync(file, JSON.stringify(rows));
    summary[cc] = rows.length;
    console.log(`${cc}: ${rows.length} stations`);
  } else {
    // keep last week's file if this run failed
    summary[cc] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).length : 0;
    console.log(`${cc}: no new data (kept ${summary[cc]} from before)`);
  }
  await sleep(8000);   // be gentle with the free Overpass servers
}
writeFileSync('stations/index.json', JSON.stringify({ updated: new Date().toISOString().slice(0, 10), counts: summary }));
