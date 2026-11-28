const logger = require('./logger')

// Data is refreshed daily by cron, so a short shared cache is safe and
// keeps repeated requests (pagination, revisits) off the database.
const API_CACHE_MAX_AGE_SECONDS = 300

const requestLogger = (request, response, next) => {
    logger.info(request.method, ': ', request.path)
    next()
  }

// Marks successful GET responses as cacheable; error responses are left
// uncached. Express already sends weak ETags, so revalidation is cheap.
const apiCacheControl = (request, response, next) => {
  if (request.method !== 'GET') {
    return next()
  }

  const originalJson = response.json.bind(response)
  response.json = (body) => {
    if (response.statusCode < 400) {
      response.set('Cache-Control', `public, max-age=${API_CACHE_MAX_AGE_SECONDS}`)
    }
    return originalJson(body)
  }
  next()
}

const unknownEndPoint = (request, response) => {
    response.status(404).send({error : 'unknown endpoint'})
}

const errorHandler = (error, request, response, next) => {
  console.error("Error:", error);

  response.status(500).json({
    error: error.message,
    detail: error.detail || null,
    hint: error.hint || null
  });
};


module.exports = {
    requestLogger,
    apiCacheControl,
    unknownEndPoint,
    errorHandler
}