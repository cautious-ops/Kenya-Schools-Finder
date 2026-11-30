import type { Request } from 'express';
import type { SchoolRecord } from '../src/types.ts';
import { getCountyPath, getSchoolPath, slugify } from '../src/utils/slugs.ts';

interface PageSeoMeta {
  title: string;
  description: string;
  canonicalPath: string;
  ogType: 'website' | 'article';
  ogImage?: string;
  noIndex?: boolean;
  keywords?: string;
  jsonLd: Record<string, unknown>[];
  ssrFallbackHtml: string;
}

const PROMO_IMAGE_PATH = '/assets/aistudio/Kenya_Schools_Finder_Promotional_Ad_f850153a.png';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str: string): string {
  return escapeHtml(str);
}

export function getOrigin(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL.startsWith('http')) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto =
    (typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : '') ||
    req.protocol ||
    'https';
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '') ||
    req.get('host') ||
    'localhost:3000';
  return `${proto}://${host}`;
}

function titleCase(str: string): string {
  return str
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function buildRobotsTxt(origin: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/v1/',
    'Disallow: /api/dev/',
    'Disallow: /api/admin/',
    'Disallow: /admin',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    `Sitemap: ${origin}/sitemaps/index.xml`,
    `Sitemap: ${origin}/sitemap-schools.xml`,
  ].join('\n');
}

export function buildSitemapIndexXml(origin: string, totalSchools: number): string {
  const shardSize = 2000;
  const shardCount = Math.max(1, Math.ceil(totalSchools / shardSize));
  const lastmod = new Date().toISOString().split('T')[0];

  const items: string[] = [
    `<sitemap><loc>${escapeXml(`${origin}/sitemaps/core.xml`)}</loc><lastmod>${lastmod}</lastmod></sitemap>`,
    `<sitemap><loc>${escapeXml(`${origin}/sitemaps/counties.xml`)}</loc><lastmod>${lastmod}</lastmod></sitemap>`,
  ];

  for (let i = 1; i <= shardCount; i++) {
    items.push(
      `<sitemap><loc>${escapeXml(`${origin}/sitemaps/schools-${i}.xml`)}</loc><lastmod>${lastmod}</lastmod></sitemap>`,
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join(
    '\n',
  )}\n</sitemapindex>`;
}

export function buildCoreSitemapXml(origin: string): string {
  const lastmod = new Date().toISOString().split('T')[0];
  const pages = [
    { path: '/', priority: '1.0', freq: 'daily' },
    { path: '/directory', priority: '0.95', freq: 'daily' },
    { path: '/updates', priority: '0.7', freq: 'weekly' },
    { path: '/developer', priority: '0.7', freq: 'weekly' },
    { path: '/embed-code', priority: '0.75', freq: 'weekly' },
    { path: '/sitemap', priority: '0.7', freq: 'weekly' },
    { path: '/terms', priority: '0.4', freq: 'monthly' },
    { path: '/privacy', priority: '0.4', freq: 'monthly' },
  ];

  const urls = pages
    .map(
      (p) =>
        `<url><loc>${escapeXml(`${origin}${p.path}`)}</loc><lastmod>${lastmod}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.priority}</priority></url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}

export function buildCountiesSitemapXml(origin: string, schools: SchoolRecord[]): string {
  const lastmod = new Date().toISOString().split('T')[0];
  const counties = Array.from(new Set(schools.map((s) => s.county))).sort();
  const urls = counties
    .map((county) => {
      const loc = `${origin}${getCountyPath(county)}`;
      return `<url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}

export function buildAllSchoolsSitemapXml(origin: string, schools: SchoolRecord[]): string {
  const defaultDate = new Date().toISOString().split('T')[0];

  const urls = schools
    .map((s) => {
      const loc = `${origin}${getSchoolPath(s.knecCode, s.schoolName, s.county)}`;
      const lastmod = s.updatedAt ? s.updatedAt.split('T')[0] : defaultDate;
      return `<url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}

export function buildCompleteSitemapXml(origin: string, schools: SchoolRecord[]): string {
  const defaultDate = new Date().toISOString().split('T')[0];
  const pages = [
    { path: '/', priority: '1.0', freq: 'daily' },
    { path: '/directory', priority: '0.95', freq: 'daily' },
    { path: '/updates', priority: '0.7', freq: 'weekly' },
    { path: '/developer', priority: '0.7', freq: 'weekly' },
    { path: '/embed-code', priority: '0.75', freq: 'weekly' },
    { path: '/sitemap', priority: '0.7', freq: 'weekly' },
    { path: '/terms', priority: '0.4', freq: 'monthly' },
    { path: '/privacy', priority: '0.4', freq: 'monthly' },
  ];

  const coreUrls = pages.map(
    (p) =>
      `<url><loc>${escapeXml(`${origin}${p.path}`)}</loc><lastmod>${defaultDate}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.priority}</priority></url>`,
  );

  const counties = Array.from(new Set(schools.map((s) => s.county))).sort();
  const countyUrls = counties.map((county) => {
    const loc = `${origin}${getCountyPath(county)}`;
    return `<url><loc>${escapeXml(loc)}</loc><lastmod>${defaultDate}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>`;
  });

  const schoolUrls = schools.map((s) => {
    const loc = `${origin}${getSchoolPath(s.knecCode, s.schoolName, s.county)}`;
    const lastmod = s.updatedAt ? s.updatedAt.split('T')[0] : defaultDate;
    return `<url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    ...coreUrls,
    ...countyUrls,
    ...schoolUrls,
  ].join('\n')}\n</urlset>`;
}

export function buildSchoolsSitemapShardXml(
  origin: string,
  schools: SchoolRecord[],
  shardIndex: number,
  shardSize = 2000,
): string | null {
  const start = (shardIndex - 1) * shardSize;
  if (shardIndex < 1 || start >= schools.length) return null;
  const slice = schools.slice(start, start + shardSize);
  const defaultDate = new Date().toISOString().split('T')[0];

  const urls = slice
    .map((s) => {
      const loc = `${origin}${getSchoolPath(s.knecCode, s.schoolName, s.county)}`;
      const lastmod = s.updatedAt ? s.updatedAt.split('T')[0] : defaultDate;
      return `<url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}

function resolvePageMeta(
  rawUrl: string,
  origin: string,
  schools: SchoolRecord[],
): PageSeoMeta {
  const [rawPath, rawSearch = ''] = rawUrl.split('?');
  const cleanPath = rawPath.replace(/\/+$/, '') || '/';
  const queryParams = new URLSearchParams(rawSearch);

  // 1. Individual Indexable School Detail Page: /school/:knecCode(/:slug)
  const schoolMatch = cleanPath.match(/^\/school\/([^/]+)(?:\/([^/]+))?$/i);
  if (schoolMatch) {
    const knecParam = decodeURIComponent(schoolMatch[1]).trim().toUpperCase();
    const paddedKnec = /^\d{4,7}$/.test(knecParam) ? knecParam.padStart(8, '0') : knecParam;
    const school = schools.find(
      (s) => s.knecCode.toUpperCase() === knecParam || s.knecCode.toUpperCase() === paddedKnec,
    );

    if (school) {
      const prettyName = titleCase(school.schoolName);
      const prettyCounty = titleCase(school.county);
      const prettySub = titleCase(school.subCounty);
      const prettyRegion = titleCase(school.region);
      const unpaddedKnec = school.knecCode.replace(/^0+/, '');
      const canonicalPath = getSchoolPath(school.knecCode, school.schoolName, school.county);
      const canonicalUrl = `${origin}${canonicalPath}`;
      const countyUrl = `${origin}${getCountyPath(school.county)}`;
      const peers = schools
        .filter((p) => p.county === school.county && p.knecCode !== school.knecCode)
        .sort((a, b) => {
          const aSame = a.subCounty === school.subCounty ? 0 : 1;
          const bSame = b.subCounty === school.subCounty ? 0 : 1;
          return aSame - bSame || a.schoolName.localeCompare(b.schoolName);
        })
        .slice(0, 12);

      const clusterName =
        school.cluster === 'C1'
          ? 'National / Top-Tier'
          : school.cluster === 'C2'
            ? 'Extra-County'
            : school.cluster === 'C3'
              ? 'County'
              : 'Sub-County Community';
      const boardingLabel =
        school.accommodationType === 'BOARDING'
          ? 'Full Boarding'
          : school.accommodationType === 'HYBRID'
            ? 'Day & Boarding'
            : 'Day School';
      const genderLabel =
        school.gender === 'BOYS'
          ? 'Boys Only'
          : school.gender === 'GIRLS'
            ? 'Girls Only'
            : 'Mixed (Boys & Girls)';

      const alternateNames = [`${prettyName} (KNEC Code ${school.knecCode})`, `KNEC Code ${school.knecCode}`];
      if (unpaddedKnec && unpaddedKnec !== school.knecCode) {
        alternateNames.push(`KNEC Code ${unpaddedKnec}`);
      }

      const keywordsList = [
        prettyName,
        `${prettyName} KNEC code`,
        `KNEC code ${school.knecCode}`,
        school.knecCode,
        ...(unpaddedKnec && unpaddedKnec !== school.knecCode ? [unpaddedKnec, `KNEC code ${unpaddedKnec}`] : []),
        `${prettyName} ${prettyCounty}`,
        `${prettyCounty} senior schools`,
        `${prettySub} schools`,
        school.uic,
      ];

      return {
        title: `${prettyName} – KNEC Code ${school.knecCode} | ${prettyCounty} County`,
        description: `${prettyName} (KNEC Code ${school.knecCode}) is a ${genderLabel.toLowerCase()} ${boardingLabel.toLowerCase()} ${clusterName} Senior School in ${prettySub}, ${prettyCounty} County, Kenya. Verified KNEC code, School ID ${school.uic}, and profile.`,
        canonicalPath,
        ogType: 'article',
        ogImage: PROMO_IMAGE_PATH,
        keywords: keywordsList.join(', '),
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'HighSchool',
            name: prettyName,
            alternateName: alternateNames,
            identifier: [
              { '@type': 'PropertyValue', propertyID: 'KNEC Code', value: school.knecCode },
              { '@type': 'PropertyValue', propertyID: 'Ministry School ID (UIC)', value: school.uic },
            ],
            url: canonicalUrl,
            image: `${origin}${PROMO_IMAGE_PATH}`,
            description: `${prettyName} is a ${clusterName} ${genderLabel.toLowerCase()} ${boardingLabel.toLowerCase()} Senior School in ${prettySub}, ${prettyCounty} County, Kenya with official KNEC Code ${school.knecCode}.`,
            address: {
              '@type': 'PostalAddress',
              addressLocality: prettySub,
              addressRegion: `${prettyCounty} County`,
              addressCountry: 'KE',
            },
            areaServed: {
              '@type': 'AdministrativeArea',
              name: `${prettyCounty} County, Kenya`,
            },
            additionalProperty: [
              { '@type': 'PropertyValue', name: 'KNEC Code', value: school.knecCode },
              { '@type': 'PropertyValue', name: 'School ID (UIC)', value: school.uic },
              { '@type': 'PropertyValue', name: 'Placement Tier', value: clusterName },
              { '@type': 'PropertyValue', name: 'Boarding Setup', value: boardingLabel },
              { '@type': 'PropertyValue', name: 'Admission Group', value: genderLabel },
              { '@type': 'PropertyValue', name: 'Sub-County', value: prettySub },
              { '@type': 'PropertyValue', name: 'County', value: prettyCounty },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: origin },
              { '@type': 'ListItem', position: 2, name: `${prettyCounty} County`, item: countyUrl },
              { '@type': 'ListItem', position: 3, name: `${prettyName} (KNEC Code ${school.knecCode})`, item: canonicalUrl },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: `What is the KNEC code for ${prettyName}?`,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: `The official KNEC code for ${prettyName} in ${prettySub} Sub County, ${prettyCounty} County is ${school.knecCode} (issued by the Kenya National Examinations Council, with Ministry School ID ${school.uic}).`,
                },
              },
              {
                '@type': 'Question',
                name: `What is KNEC code ${school.knecCode} and how is it used?`,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: `A KNEC code is the unique centre identifier assigned by the Kenya National Examinations Council (KNEC). Parents, learners, and school administrators use KNEC code ${school.knecCode} for Senior School placement selection, candidate registration and exam results checking, student transfers, and official Ministry of Education verification for ${prettyName}.`,
                },
              },
              {
                '@type': 'Question',
                name: `Is ${prettyName} a boarding or day Senior School?`,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: `${prettyName} is a ${genderLabel.toLowerCase()}, ${boardingLabel.toLowerCase()} Senior School classified under the ${clusterName} (${school.cluster}) placement tier in ${prettyCounty} County.`,
                },
              },
            ],
          },
        ],
        ssrFallbackHtml: `
          <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
            <nav><a href="/">Home</a> / <a href="${escapeHtml(getCountyPath(school.county))}">${escapeHtml(
          prettyCounty,
        )} County</a> / <span>${escapeHtml(prettyName)}</span></nav>
            <article>
              <h1>${escapeHtml(prettyName)} — KNEC Code ${escapeHtml(school.knecCode)}</h1>
              <p>${escapeHtml(prettyName)} is a ${escapeHtml(genderLabel.toLowerCase())} ${escapeHtml(
          boardingLabel.toLowerCase(),
        )} ${escapeHtml(clusterName)} senior secondary school located in ${escapeHtml(
          prettySub,
        )} Sub County, ${escapeHtml(prettyCounty)} County (${escapeHtml(prettyRegion)} Region), Kenya.</p>
              <dl>
                <dt>KNEC Code</dt><dd>${escapeHtml(school.knecCode)}${
          unpaddedKnec && unpaddedKnec !== school.knecCode
            ? ` (also searched without leading zero as ${escapeHtml(unpaddedKnec)})`
            : ''
        }</dd>
                <dt>Ministry School ID (UIC)</dt><dd>${escapeHtml(school.uic)}</dd>
                <dt>Placement Tier</dt><dd>${escapeHtml(clusterName)} (${escapeHtml(school.cluster)})</dd>
                <dt>Boarding Setup</dt><dd>${escapeHtml(boardingLabel)}</dd>
                <dt>Student Group</dt><dd>${escapeHtml(genderLabel)}</dd>
              </dl>
              <h2>What Is ${escapeHtml(prettyName)}'s KNEC Code &amp; How Is It Used?</h2>
              <p>KNEC code <strong>${escapeHtml(
                school.knecCode,
              )}</strong> is the official centre number assigned by the Kenya National Examinations Council (KNEC) to ${escapeHtml(
          prettyName,
        )}. Families, students, and educators use this KNEC code for Senior School placement selection, candidate registration and KNEC results checking, student transfers, and official Ministry of Education verification alongside School ID ${escapeHtml(
          school.uic,
        )}.</p>
              <h2>Other Senior Schools in ${escapeHtml(prettyCounty)} County</h2>
              <ul>${peers
                .map(
                  (p) =>
                    `<li><a href="${escapeHtml(
                      getSchoolPath(p.knecCode, p.schoolName, p.county),
                    )}">${escapeHtml(titleCase(p.schoolName))} — KNEC Code ${escapeHtml(p.knecCode)}</a></li>`,
                )
                .join('')}</ul>
            </article>
          </main>
        `,
      };
    }
  }

  // 2. County Indexable Landing Page: /county/:slug
  const countyMatch = cleanPath.match(/^\/county\/([^/]+)$/i);
  if (countyMatch) {
    const targetSlug = slugify(decodeURIComponent(countyMatch[1]));
    const countySchools = schools.filter((s) => slugify(s.county) === targetSlug);
    if (countySchools.length > 0) {
      const countyName = countySchools[0].county;
      const prettyCounty = titleCase(countyName);
      const canonicalPath = getCountyPath(countyName);
      return {
        title: `${prettyCounty} County Senior Schools (${countySchools.length}) – KNEC Codes & Guide`,
        description: `Browse all ${countySchools.length} Senior Schools in ${prettyCounty} County, Kenya with official KNEC codes, sub-county areas, boarding setups, and placement tiers.`,
        canonicalPath,
        ogType: 'website',
        ogImage: PROMO_IMAGE_PATH,
        keywords: `${prettyCounty} County senior schools, ${prettyCounty} KNEC codes, Kenya senior schools ${prettyCounty}`,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `${prettyCounty} County Senior Schools Directory & KNEC Codes`,
            url: `${origin}${canonicalPath}`,
            numberOfItems: countySchools.length,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: origin },
              { '@type': 'ListItem', position: 2, name: 'Directory', item: `${origin}/directory` },
              { '@type': 'ListItem', position: 3, name: `${prettyCounty} County`, item: `${origin}${canonicalPath}` },
            ],
          },
        ],
        ssrFallbackHtml: `
          <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
            <nav><a href="/">Home</a> / <a href="/directory">Directory</a> / <span>${escapeHtml(
          prettyCounty,
        )} County</span></nav>
            <h1>${escapeHtml(prettyCounty)} County Senior Schools (${countySchools.length}) — KNEC Codes &amp; Guide</h1>
            <p>Complete list of all ${countySchools.length} Senior Schools in ${escapeHtml(
          prettyCounty,
        )} County with official KNEC codes, sub-counties, boarding setups, and placement tiers.</p>
            <ul>${countySchools
              .map(
                (s) =>
                  `<li><a href="${escapeHtml(
                    getSchoolPath(s.knecCode, s.schoolName, s.county),
                  )}">${escapeHtml(titleCase(s.schoolName))} — KNEC Code ${escapeHtml(s.knecCode)} (${escapeHtml(
                    titleCase(s.subCounty),
                  )})</a></li>`,
              )
              .join('')}</ul>
          </main>
        `,
      };
    }
  }

  // 3. Static / App Routes
  if (cleanPath === '/directory') {
    const qParam = (queryParams.get('q') || '').trim();
    const countyParam = (queryParams.get('county') || '').trim();
    const contextualTitle = qParam
      ? `Search "${qParam}" – Kenyan Senior Schools & KNEC Codes`
      : countyParam
        ? `${titleCase(countyParam)} Senior Schools – KNEC Code Directory`
        : 'Find Senior Schools in Kenya by Name, KNEC Code & County';
    return {
      title: contextualTitle,
      description:
        'Search all 9,569 Kenyan Senior Schools by school name, KNEC code, county, sub-county, boarding setup, and placement tier.',
      canonicalPath: '/directory',
      ogType: 'website',
      ogImage: PROMO_IMAGE_PATH,
      keywords:
        'Kenya senior schools directory, KNEC code lookup, search Kenya secondary schools by KNEC code, 47 counties schools Kenya',
      jsonLd: [],
      ssrFallbackHtml:
        '<main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif"><h1>Kenya Senior Schools Directory & KNEC Code Search</h1><p>Look up any Kenyan Senior School by name, KNEC code, or county.</p></main>',
    };
  }

  if (cleanPath === '/updates') {
    return {
      title: 'Suggest a School Update – Kenya Senior Schools Directory',
      description:
        'Submit verified updates for Kenyan Senior School names, KNEC codes, boarding setups, and placement tiers.',
      canonicalPath: '/updates',
      ogType: 'website',
      ogImage: PROMO_IMAGE_PATH,
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Suggest a School Record Update</h1></main>',
    };
  }

  if (cleanPath === '/developer') {
    return {
      title: 'Developer API & Keys – Kenya Senior Schools Directory',
      description:
        'Sign in to manage rate-limited API keys and connect Kenyan Senior School KNEC code records to external tools.',
      canonicalPath: '/developer',
      ogType: 'website',
      ogImage: PROMO_IMAGE_PATH,
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Kenya Senior Schools Developer API</h1></main>',
    };
  }

  if (cleanPath === '/embed-code') {
    return {
      title: 'Embed School Search Widget on WordPress & HTML Sites – Kenya Schools Finder',
      description:
        'Generate copy-paste iframe, HTML + JS, or WordPress shortcode snippets to embed the Kenya Senior Schools Finder on your website.',
      canonicalPath: '/embed-code',
      ogType: 'website',
      ogImage: PROMO_IMAGE_PATH,
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Embed Kenya Senior Schools Widget on WordPress & HTML Sites</h1></main>',
    };
  }

  if (cleanPath === '/embed') {
    return {
      title: 'Kenya Schools Finder — Embedded Search Widget',
      description: 'Embedded Kenya Senior Schools search widget by county and KNEC code.',
      canonicalPath: '/embed',
      ogType: 'website',
      noIndex: true,
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Kenya Senior Schools Widget</h1></main>',
    };
  }

  if (cleanPath === '/admin') {
    return {
      title: 'Super Admin Console – Kenya Senior Schools Directory',
      description: 'Super Administrator portal for managing registered users and developer API keys.',
      canonicalPath: '/admin',
      ogType: 'website',
      noIndex: true,
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Super Admin Console</h1></main>',
    };
  }

  if (cleanPath === '/sitemap') {
    const counties = Array.from(new Set(schools.map((s) => s.county))).sort();
    return {
      title: 'Site Index & Complete School Sitemap – Kenya Senior Schools',
      description: `Complete sitemap covering all 47 Kenyan counties and all ${schools.length.toLocaleString()} individual Senior School pages with KNEC codes.`,
      canonicalPath: '/sitemap',
      ogType: 'website',
      ogImage: PROMO_IMAGE_PATH,
      jsonLd: [],
      ssrFallbackHtml: `
        <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
          <h1>Kenya Senior Schools Sitemap (${schools.length.toLocaleString()} Schools)</h1>
          <p>XML Sitemaps: <a href="/sitemap.xml">/sitemap.xml</a> | <a href="/sitemaps/index.xml">/sitemaps/index.xml</a> | <a href="/sitemap-schools.xml">/sitemap-schools.xml</a></p>
          <h2>All 47 Counties</h2>
          <ul>${counties
            .map(
              (c) =>
                `<li><a href="${escapeHtml(getCountyPath(c))}">${escapeHtml(titleCase(c))} County Senior Schools &amp; KNEC Codes</a></li>`,
            )
            .join('')}</ul>
        </main>
      `,
    };
  }

  if (cleanPath === '/terms') {
    return {
      title: 'Usage Terms – Kenya Senior Schools Directory',
      description:
        'Usage terms, school record disclaimers, and fair-use guidelines for the Kenya Senior Schools Directory.',
      canonicalPath: '/terms',
      ogType: 'website',
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Usage Terms</h1></main>',
    };
  }

  if (cleanPath === '/privacy') {
    return {
      title: 'Privacy Policy – Kenya Senior Schools Directory',
      description:
        'How we protect contributor emails, sign-in accounts, API keys, and browser preferences.',
      canonicalPath: '/privacy',
      ogType: 'website',
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Privacy Policy</h1></main>',
    };
  }

  const counties = Array.from(new Set(schools.map((s) => s.county))).sort();

  // Homepage '/'
  return {
    title: 'Kenya Schools Finder – Senior Schools & KNEC Codes Directory',
    description:
      'Search 9,569 Senior Schools in Kenya by school name, KNEC code, or county. Learn what a KNEC code is, how it is used, and view all 47 county guides.',
    canonicalPath: '/',
    ogType: 'website',
    ogImage: PROMO_IMAGE_PATH,
    keywords:
      'Kenya schools finder, KNEC code, what is a KNEC code, Kenya senior schools list, search school by KNEC code, 47 counties senior schools Kenya',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Kenya Schools Finder – Senior Schools Directory',
        url: origin,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/directory?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Kenya Schools Finder',
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'All',
        description:
          'Indexable directory of 9,569 Kenyan Senior Schools with official KNEC codes, 47 county pages, permanent verified record updates, and developer REST API.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'KES',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'What is a KNEC code in Kenya?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'A KNEC code is the unique 8- or 9-digit centre identification number assigned by the Kenya National Examinations Council (KNEC) to every registered school and examination centre in Kenya, with leading zeros preserved (for example, 01100004).',
            },
          },
          {
            '@type': 'Question',
            name: 'How is a KNEC code used for Senior Schools?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'The KNEC code is used during Senior School placement selection, national assessment and KCSE candidate registration, checking KNEC results, processing official student transfers, and verifying school identity in Ministry of Education records.',
            },
          },
          {
            '@type': 'Question',
            name: 'How do I look up a school by KNEC code or name?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Enter the school name, KNEC code (with or without leading zeros), or county in the Kenya Schools Finder search bar to view the school profile, boarding setup, placement tier, and Ministry School ID (UIC).',
            },
          },
        ],
      },
    ],
    ssrFallbackHtml: `
      <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
        <h1>Kenya Senior Schools Finder — Official KNEC Codes &amp; Profiles</h1>
        <p>Search all ${schools.length.toLocaleString()} Senior Schools across 47 Kenyan counties by school name, KNEC code, or county.</p>
        <section>
          <h2>What Is a KNEC Code &amp; How Is It Used?</h2>
          <p>A KNEC code is the unique 8- or 9-digit centre number assigned by the Kenya National Examinations Council (KNEC) to every registered Senior School in Kenya. It is used for Senior School placement selection, candidate registration and exam results checking, student transfers, and Ministry of Education verification.</p>
        </section>
        <nav>
          <a href="/directory">Search Directory</a> | <a href="/sitemap">Complete Sitemap</a> | <a href="/updates">Report Update</a> | <a href="/embed-code">Embed Widget</a> | <a href="/developer">Developer API</a>
        </nav>
        <h2>Browse All 47 Counties</h2>
        <ul>${counties
          .map(
            (c) =>
              `<li><a href="${escapeHtml(getCountyPath(c))}">${escapeHtml(titleCase(c))} County Senior Schools</a></li>`,
          )
          .join('')}</ul>
      </main>
    `,
  };
}

export function injectSeoIntoHtml(
  templateHtml: string,
  req: Request,
  schools: SchoolRecord[],
): string {
  const origin = getOrigin(req);
  const meta = resolvePageMeta(req.originalUrl || req.path || '/', origin, schools);
  const canonicalUrl = `${origin}${meta.canonicalPath}`;
  const robotsDirective = meta.noIndex
    ? 'noindex, nofollow'
    : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

  const seoHeadTags = [
    `<meta name="robots" content="${robotsDirective}" />`,
    ...(meta.keywords ? [`<meta name="keywords" content="${escapeHtml(meta.keywords)}" />`] : []),
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="Kenya Schools Finder" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    ...(meta.ogImage
      ? [`<meta name="twitter:image" content="${escapeHtml(`${origin}${meta.ogImage}`)}" />`]
      : []),
    ...meta.jsonLd.map(
      (obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`,
    ),
  ].join('\n    ');

  let html = templateHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:type"[\s\S]*?\/>/i,
    `<meta property="og:type" content="${meta.ogType}" />`,
  );
  if (meta.ogImage) {
    html = html.replace(
      /<meta\s+property="og:image"[\s\S]*?\/>/i,
      `<meta property="og:image" content="${escapeHtml(`${origin}${meta.ogImage}`)}" />`,
    );
  }
  html = html.replace('</head>', `    ${seoHeadTags}\n  </head>`);
  html = html.replace(
    '<div id="root"></div>',
    `<div id="root">${meta.ssrFallbackHtml}</div>`,
  );

  return html;
}
