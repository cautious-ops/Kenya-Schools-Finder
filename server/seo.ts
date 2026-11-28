import type { Request } from 'express';
import type { SchoolRecord } from '../src/types.ts';
import { getCountyPath, getSchoolPath, slugify } from '../src/utils/slugs.ts';

interface PageSeoMeta {
  title: string;
  description: string;
  canonicalPath: string;
  ogType: 'website' | 'article';
  ogImage?: string;
  jsonLd: Record<string, unknown>[];
  ssrFallbackHtml: string;
}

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
    '',
    `Sitemap: ${origin}/sitemap.xml`,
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
    { path: '/directory', priority: '0.9', freq: 'daily' },
    { path: '/updates', priority: '0.7', freq: 'weekly' },
    { path: '/developer', priority: '0.7', freq: 'weekly' },
    { path: '/embed-code', priority: '0.75', freq: 'weekly' },
    { path: '/sitemap', priority: '0.6', freq: 'weekly' },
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
    { path: '/directory', priority: '0.9', freq: 'daily' },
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
  pathname: string,
  origin: string,
  schools: SchoolRecord[],
): PageSeoMeta {
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';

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
      const canonicalPath = getSchoolPath(school.knecCode, school.schoolName, school.county);
      const canonicalUrl = `${origin}${canonicalPath}`;
      const countyUrl = `${origin}${getCountyPath(school.county)}`;
      const peers = schools
        .filter((p) => p.county === school.county && p.knecCode !== school.knecCode)
        .slice(0, 8);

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

      return {
        title: `${prettyName} (Exam Code ${school.knecCode}) – ${prettyCounty} County`,
        description: `${prettyName} is a ${genderLabel.toLowerCase()} ${boardingLabel.toLowerCase()} ${clusterName} senior school in ${prettySub} Sub County, ${prettyCounty} County, Kenya. Exam registration code: ${school.knecCode}.`,
        canonicalPath,
        ogType: 'article',
        ogImage: '/assets/aistudio/6e6d2e3a-4602-4cd3-81cb-4d37a82508dc_e581d560.png',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'HighSchool',
            name: prettyName,
            identifier: school.knecCode,
            url: canonicalUrl,
            image: `${origin}/assets/aistudio/6e6d2e3a-4602-4cd3-81cb-4d37a82508dc_e581d560.png`,
            description: `${prettyName} is a ${clusterName} ${genderLabel.toLowerCase()} ${boardingLabel.toLowerCase()} Senior School in ${prettySub}, ${prettyCounty} County, Kenya (Exam Code: ${school.knecCode}).`,
            address: {
              '@type': 'PostalAddress',
              addressLocality: prettySub,
              addressRegion: `${prettyCounty} County`,
              addressCountry: 'KE',
            },
            additionalProperty: [
              { '@type': 'PropertyValue', name: 'KNEC Exam Code', value: school.knecCode },
              { '@type': 'PropertyValue', name: 'School ID', value: school.uic },
              { '@type': 'PropertyValue', name: 'Placement Tier', value: clusterName },
              { '@type': 'PropertyValue', name: 'Boarding Setup', value: boardingLabel },
              { '@type': 'PropertyValue', name: 'Students', value: genderLabel },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: origin },
              { '@type': 'ListItem', position: 2, name: `${prettyCounty} County`, item: countyUrl },
              { '@type': 'ListItem', position: 3, name: prettyName, item: canonicalUrl },
            ],
          },
        ],
        ssrFallbackHtml: `
          <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
            <nav><a href="/">Home</a> / <a href="${escapeHtml(getCountyPath(school.county))}">${escapeHtml(
          prettyCounty,
        )} County</a> / <span>${escapeHtml(prettyName)}</span></nav>
            <h1>${escapeHtml(prettyName)} (Exam Code: ${escapeHtml(school.knecCode)})</h1>
            <p>${escapeHtml(prettyName)} is a ${escapeHtml(genderLabel.toLowerCase())} ${escapeHtml(
          boardingLabel.toLowerCase(),
        )} ${escapeHtml(clusterName)} senior secondary school located in ${escapeHtml(
          prettySub,
        )} Sub County, ${escapeHtml(prettyCounty)} County (${escapeHtml(titleCase(school.region))} Region), Kenya.</p>
            <ul>
              <li>Exam Code: ${escapeHtml(school.knecCode)}</li>
              <li>School ID: ${escapeHtml(school.uic)}</li>
              <li>Placement Tier: ${escapeHtml(clusterName)}</li>
              <li>Boarding Setup: ${escapeHtml(boardingLabel)}</li>
              <li>Student Group: ${escapeHtml(genderLabel)}</li>
            </ul>
            <h2>Other Senior Schools in ${escapeHtml(prettyCounty)} County</h2>
            <ul>${peers
              .map(
                (p) =>
                  `<li><a href="${escapeHtml(
                    getSchoolPath(p.knecCode, p.schoolName, p.county),
                  )}">${escapeHtml(titleCase(p.schoolName))} (Exam Code ${escapeHtml(p.knecCode)})</a></li>`,
              )
              .join('')}</ul>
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
        title: `${prettyCounty} County Senior Schools (${countySchools.length}) – Exam Codes & Guide`,
        description: `Browse all ${countySchools.length} Senior Schools in ${prettyCounty} County, Kenya with exam codes, sub-county areas, boarding setups, and placement tiers.`,
        canonicalPath,
        ogType: 'website',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `${prettyCounty} County Senior Schools Directory`,
            url: `${origin}${canonicalPath}`,
            numberOfItems: countySchools.length,
          },
        ],
        ssrFallbackHtml: `
          <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
            <nav><a href="/">Home</a> / <a href="/directory">Directory</a> / <span>${escapeHtml(
          prettyCounty,
        )} County</span></nav>
            <h1>${escapeHtml(prettyCounty)} County Senior Schools (${countySchools.length})</h1>
            <ul>${countySchools
              .slice(0, 100)
              .map(
                (s) =>
                  `<li><a href="${escapeHtml(
                    getSchoolPath(s.knecCode, s.schoolName, s.county),
                  )}">${escapeHtml(titleCase(s.schoolName))} — Exam Code ${escapeHtml(s.knecCode)}</a></li>`,
              )
              .join('')}</ul>
          </main>
        `,
      };
    }
  }

  // 3. Static / App Routes
  if (cleanPath === '/directory') {
    return {
      title: 'Find Senior Schools in Kenya by County & Exam Code',
      description:
        'Search and filter all 9,569 Kenyan Senior Schools by name, exam code, county, sub-county, boarding setup, and student group.',
      canonicalPath: '/directory',
      ogType: 'website',
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Kenya Senior Schools Directory</h1></main>',
    };
  }

  if (cleanPath === '/updates') {
    return {
      title: 'Suggest a School Update – Kenya Senior Schools Directory',
      description:
        'Submit verified updates for Kenyan Senior School names, exam codes, boarding setups, and placement tiers.',
      canonicalPath: '/updates',
      ogType: 'website',
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Suggest a School Record Update</h1></main>',
    };
  }

  if (cleanPath === '/developer') {
    return {
      title: 'Developer API & Keys – Kenya Senior Schools Directory',
      description:
        'Sign in to manage rate-limited API keys and connect Kenyan Senior School records to external tools.',
      canonicalPath: '/developer',
      ogType: 'website',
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
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Embed Kenya Senior Schools Widget on WordPress & HTML Sites</h1></main>',
    };
  }

  if (cleanPath === '/embed') {
    return {
      title: 'Kenya Schools Finder — Embedded Search Widget',
      description: 'Embedded Kenya Senior Schools search widget by county and KNEC exam code.',
      canonicalPath: '/embed',
      ogType: 'website',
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
      jsonLd: [],
      ssrFallbackHtml: '<main><h1>Super Admin Console</h1></main>',
    };
  }

  if (cleanPath === '/sitemap') {
    const counties = Array.from(new Set(schools.map((s) => s.county))).sort();
    return {
      title: 'Site Index & Complete School Sitemap – Kenya Senior Schools',
      description: `Complete sitemap covering all 47 Kenyan counties and all ${schools.length.toLocaleString()} individual Senior School pages.`,
      canonicalPath: '/sitemap',
      ogType: 'website',
      jsonLd: [],
      ssrFallbackHtml: `
        <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
          <h1>Kenya Senior Schools Sitemap (${schools.length.toLocaleString()} Schools)</h1>
          <p>XML Sitemaps: <a href="/sitemap.xml">/sitemap.xml</a> | <a href="/sitemap-schools.xml">/sitemap-schools.xml</a></p>
          <h2>All 47 Counties</h2>
          <ul>${counties
            .map(
              (c) =>
                `<li><a href="${escapeHtml(getCountyPath(c))}">${escapeHtml(titleCase(c))} County</a></li>`,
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

  // Homepage '/'
  return {
    title: 'Kenya Senior Schools Directory – KNEC Codes & Profiles',
    description:
      'Search 9,569 Senior Schools across Kenya by name, KNEC code, or county. Dedicated school pages, real-time record sync, and developer API.',
    canonicalPath: '/',
    ogType: 'website',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Kenya Senior Schools Directory',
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
        name: 'Kenya Senior Schools Directory',
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'All',
        description:
          'Indexable directory of 9,569 Kenyan Senior Schools with KNEC codes, 47 county pages, real-time updates, and developer REST API.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'KES',
        },
      },
    ],
    ssrFallbackHtml: `
      <main style="max-width:960px;margin:0 auto;padding:24px;font-family:sans-serif">
        <h1>Kenya Senior Schools Directory</h1>
        <p>Explore 9,569 Senior Schools across 47 Kenyan counties with verified KNEC codes and dedicated school profiles.</p>
        <nav>
          <a href="/directory">Directory</a> | <a href="/sitemap">Sitemap</a> | <a href="/updates">Report Update</a> | <a href="/developer">Developer API</a> | <a href="/terms">Usage Terms</a> | <a href="/privacy">Privacy Policy</a>
        </nav>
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

  const seoHeadTags = [
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="Kenya Senior Schools Directory" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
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
