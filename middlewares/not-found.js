function notFound(req, res, next) {
  const err = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  err.name = 'NotFound';
  err.status = 404;
  next(err);
}

module.exports = notFound;
