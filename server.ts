import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiApp } from './server/app';
import { loadServerConfig } from './server/config/env';
import { logStructured } from './server/middleware/security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const config = loadServerConfig();
  const app = createApiApp({ config });

  if (config.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexPath)) throw Error('BUILD_MISSING');
    const appPaths = new Set(['/', '/dashboard', '/household', '/routine', '/community', '/indoor', '/impact', '/assistant', '/about']);
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      const pathname = req.path.replace(/\/$/, '') || '/';
      if (!appPaths.has(pathname)) return next();
      res.sendFile(indexPath);
    });
  }

  const server = app.listen(config.port, config.host, () => {
    logStructured('info', 'server_started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      externalAiProcessing: config.externalAiProcessing,
      corsMode: config.allowedOrigins.length > 0 ? 'explicit_allowlist' : 'same_origin_default',
      explicitAllowedOriginCount: config.allowedOrigins.length,
    });
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    logStructured('error', 'server_listen_failed', { code: err.code ?? 'LISTEN_FAILED' });
    process.exitCode = 1;
  });
}

startServer().catch(() => {
  logStructured('error', 'server_boot_failed', {
    code: 'BOOT_FAILED',
  });
  process.exit(1);
});
