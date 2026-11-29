import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/app.js';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/api/index', 'http://localhost');
  const paths = url.searchParams.getAll('__smogsync_path');
  url.searchParams.delete('__smogsync_path');

  // Vercel can pass the rewrite destination as req.url. In that case recover
  // the captured API path and leave all public query parameters for Express.
  if (url.pathname === '/api/index' && paths.length === 1 && /^[a-z-]+(?:\/[a-z-]+)*$/.test(paths[0])) {
    url.pathname = `/api/${paths[0]}`;
  }
  req.url = url.pathname + url.search;
  app(req, res);
}
