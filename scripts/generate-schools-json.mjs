import fs from 'node:fs';
import path from 'node:path';

const CSV_PATH = path.resolve('public/assets/aistudio/schools_all_entries_4af2eff0.csv');
const OUT_DIR = path.resolve('data');
const OUT_PATH = path.join(OUT_DIR, 'schools.json');

function parseCsvLine(line) {
  const row = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  row.push(current.trim());
  return row;
}

const COUNTY_FIXES = {
  ELGEYO: { county: 'ELGEYO MARAKWET', subStrip: /^MARAKW\s*E/i },
  HOMA: { county: 'HOMA BAY', subStrip: /^BAY\s+/i },
  TAITA: { county: 'TAITA TAVETA', subStrip: /^TAVETA\s+/i },
  TANA: { county: 'TANA RIVER', subStrip: /^RIVER\s+/i },
  THARAKA: { county: 'THARAKA NITHI', subStrip: /^NITHI\s+/i },
  TRANS: { county: 'TRANS NZOIA', subStrip: /^NZOIA\s+/i },
  UASIN: { county: 'UASIN GISHU', subStrip: /^GISHU\s+/i },
  WEST: { county: 'WEST POKOT', subStrip: /^POKOT\s+/i },
};

function normalizeCountyAndSubCounty(rawCounty, rawSubCounty) {
  const upperCounty = rawCounty.replace(/[’‘]/g, "'").trim().toUpperCase();
  let county = upperCounty;
  let subCounty = rawSubCounty.replace(/[’‘]/g, "'").trim().toUpperCase();

  if (COUNTY_FIXES[upperCounty]) {
    const fix = COUNTY_FIXES[upperCounty];
    county = fix.county;
    subCounty = subCounty.replace(fix.subStrip, '').trim();
  }

  return { county, subCounty };
}

function normalizeSchoolType(val) {
  const u = val.trim().toUpperCase();
  if (u === 'INTERGRATED' || u === 'INTEGRATED') return 'INTEGRATED';
  if (u === 'SNE') return 'SNE';
  return 'REGULAR';
}

function normalizeAccommodation(val) {
  const u = val.trim().toUpperCase();
  if (u === 'BAORDING' || u === 'BOARDING') return 'BOARDING';
  if (u === 'HYBRID') return 'HYBRID';
  return 'DAY';
}

function normalizeGender(val) {
  const u = val.trim().toUpperCase();
  if (u === 'BOYS') return 'BOYS';
  if (u === 'GIRLS') return 'GIRLS';
  return 'MIXED';
}

const raw = fs.readFileSync(CSV_PATH, 'utf8').replace(/^\uFEFF/, '');
const lines = raw.split(/\r?\n/).filter(Boolean);

const schools = [];
for (let i = 1; i < lines.length; i++) {
  const cols = parseCsvLine(lines[i]);
  if (cols.length < 13) continue;

  const serialNo = Number.parseInt(cols[0], 10) || i;
  const region = cols[1].trim().toUpperCase();
  const { county, subCounty } = normalizeCountyAndSubCounty(cols[2], cols[3]);
  const uic = cols[4].trim().toUpperCase();
  const knecCode = cols[5].trim();
  const schoolName = cols[6].replace(/\s+/g, ' ').trim();
  const cluster = cols[7].trim().toUpperCase();
  const schoolCategory = cols[8].trim().toUpperCase();
  const schoolType = normalizeSchoolType(cols[9]);
  const disabilityType = (cols[10] || 'NONE').trim().toUpperCase();
  const accommodationType = normalizeAccommodation(cols[11]);
  const gender = normalizeGender(cols[12]);

  schools.push({
    serialNo,
    region,
    county,
    subCounty,
    uic,
    knecCode,
    schoolName,
    cluster,
    schoolCategory,
    schoolType,
    disabilityType,
    accommodationType,
    gender,
  });
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(schools));
const counties = new Set(schools.map((s) => s.county));
console.log(`Generated ${schools.length} school records across ${counties.size} counties -> ${OUT_PATH}`);
