const cacheRouter = require('express').Router();
const { clearCache } = require('../utils/cache');

// Called by the data pipeline after each update run (cron scripts and
// entrypoint init) so the cache reflects the freshly updated database.
// Protected by a shared token: nginx proxies /api/ publicly in production.
cacheRouter.post('/clear', (request, response) => {
  const configuredToken = process.env.CACHE_INVALIDATION_TOKEN;
  if (!configuredToken) {
    return response.status(503).json({ error: 'Cache invalidation not configured' });
  }
  if (request.get('x-cache-token') !== configuredToken) {
    return response.status(401).json({ error: 'Invalid token' });
  }

  response.json({ cleared: clearCache() });
});

module.exports = cacheRouter;
