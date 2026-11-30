// Error handler middlewares

// 404 not found errors handler 
function notFound(req, res) {
  res.status(404).json({ error: "Not found" });
}

// Type errors handler
function errorHandler(err, req, res, next) {
  
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body is not valid JSON" });
  }

  if (err.status && err.status < 500) {
    return res.status(err.status).json({
      error: err.message,
      ...(err.errorCode && { code: err.errorCode }),
      ...(err.details && { details: err.details }),
    });
  }

  // Database error handler
  const pgCode = err.code || err.cause?.originalCode || err.cause?.code;

  if (err.code === "P2002" || pgCode === "23505") {
    return res.status(409).json({ error: "already exists" });
  }

  if (err.code === "P2025") {
    return res.status(404).json({ error: "not found" });
  }

  if (err.code === "P2003" || pgCode === "23503") {
    return res.status(409).json({ error: "referenced by other data" });
  }

  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
}

module.exports = { notFound, errorHandler };
