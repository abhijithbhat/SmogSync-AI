import { createApiApp } from '../server/app';

/**
 * Vercel Serverless Function catch-all handler for /api/*.
 * Delegates to the exact same Express application used in standalone Node deployments.
 */
const apiApp = createApiApp();

export default apiApp;
