// In-memory cache for GET endpoints whose response is identical for all
// users between data pipeline runs (the data is refreshed daily by cron).
// The pipeline invalidates the cache after each update via
// POST /api/cache/clear (see data_management/scripts/invalidate_cache.py).
//
// Speech search (/api/speeches) is excluded: queries are arbitrary and
// user-specific, so cache keys would be unbounded with a near-zero hit
// rate. Per-person and paginated endpoints are cached — the entry cap
// below bounds memory even if clients request arbitrary page numbers.

const MAX_ENTRIES = 500;

// key (full URL incl. query string) -> { status, body }
const store = new Map();

const isCacheable = (request) =>
  request.method === 'GET' &&
  request.path.startsWith('/api/') &&
  !request.path.startsWith('/api/speeches') &&
  !request.path.startsWith('/api/cache');

const cacheMiddleware = (request, response, next) => {
  if (!isCacheable(request)) {
    return next();
  }

  const key = request.originalUrl;
  const hit = store.get(key);
  if (hit) {
    response.set('X-Cache', 'HIT');
    return response.status(hit.status).json(hit.body);
  }

  response.set('X-Cache', 'MISS');
  const originalJson = response.json.bind(response);
  response.json = (body) => {
    // Only successful JSON responses are cached; errors must stay live
    if (response.statusCode < 400) {
      if (store.size >= MAX_ENTRIES) {
        // Evict the oldest entry (Map preserves insertion order)
        store.delete(store.keys().next().value);
      }
      store.set(key, { status: response.statusCode, body });
    }
    return originalJson(body);
  };
  next();
};

const clearCache = () => {
  const cleared = store.size;
  store.clear();
  return cleared;
};

module.exports = { cacheMiddleware, clearCache };
