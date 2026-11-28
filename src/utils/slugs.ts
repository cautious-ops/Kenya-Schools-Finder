export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’‘']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getSchoolPath(knecCode: string, schoolName: string, county?: string): string {
  const combined = county ? `${schoolName} ${county}` : schoolName;
  const slug = slugify(combined) || 'senior-school';
  return `/school/${encodeURIComponent(knecCode.trim())}/${slug}`;
}

export function getCountyPath(county: string): string {
  return `/county/${slugify(county) || 'kenya'}`;
}
