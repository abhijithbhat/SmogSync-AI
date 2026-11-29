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
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(503).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    logStructured('info', 'server_started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      aiConfigured: Boolean(config.geminiApiKey),
      aiModel: config.geminiModel,
      corsMode: config.allowedOrigins.length > 0 ? 'explicit_allowlist' : 'same_origin_default',
      explicitAllowedOriginCount: config.allowedOrigins.length,
    });
  });
}

startServer().catch((err) => {
  logStructured('error', 'server_boot_failed', {
    message: err instanceof Error ? err.message : 'Unknown error',
  });
  process.exit(1);
});
