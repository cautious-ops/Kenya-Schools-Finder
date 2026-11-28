import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApiApp, getMergedSchools } from './server/apiApp.ts';
import { injectSeoIntoHtml } from './server/seo.ts';

async function startServer() {
  const app = createApiApp();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/sitemaps/') ||
        req.path === '/sitemap.xml' ||
        req.path === '/robots.txt' ||
        req.path === '/embed.js' ||
        req.path === '/ads.txt'
      ) {
        next();
        return;
      }

      try {
        const template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const { schools } = await getMergedSchools();
        const html = injectSeoIntoHtml(transformed, req, schools);
        if (req.path === '/embed') {
          res.setHeader('Content-Security-Policy', 'frame-ancestors *');
        }
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1d',
        index: false,
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      }),
    );
    app.get('*', async (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(404).send('Build output not found. Run npm run build.');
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
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kenya Senior Schools Directory server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
