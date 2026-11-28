const { fetchFirst } = require('./dbUtils');

// Resolves the government to show data for: the one named by the
// ?government= query parameter, or the current government by default.
// Throws an error with status 404 for an unknown government slug.
const resolveGovernment = async (slug) => {
  if (slug) {
    const government = await fetchFirst(
      'SELECT id, slug, name, start_date, end_date, is_current FROM governments WHERE slug = $1',
      [slug]
    );
    if (!government) {
      const error = new Error(`Unknown government: ${slug}`);
      error.status = 404;
      throw error;
    }
    return government;
  }

  return fetchFirst(
    'SELECT id, slug, name, start_date, end_date, is_current FROM governments WHERE is_current = TRUE'
  );
};

module.exports = { resolveGovernment };
