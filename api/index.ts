import fs from 'node:fs';
import path from 'node:path';
import { createApiApp, getMergedSchools } from '../server/apiApp.ts';
import { injectSeoIntoHtml } from '../server/seo.ts';

const app = createApiApp();

app.get('*', async (req, res) => {
  const indexCandidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ];
  const indexFile = indexCandidates.find((p) => fs.existsSync(p));
  if (!indexFile) {
    res.status(404).send('App build output not found.');
    return;
  }

  const template = fs.readFileSync(indexFile, 'utf8');
  const { schools } = await getMergedSchools();
  const html = injectSeoIntoHtml(template, req, schools);
  if (req.path === '/embed') {
    res.setHeader('Content-Security-Policy', 'frame-ancestors *');
  }
  res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
});

export default app;
