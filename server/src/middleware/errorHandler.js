function notFound(req, res) {
  res.status(404).json({ error: "Not found" });
}

// Express 5 forwards errors from async handlers here automatically.
function errorHandler(err, req, res, next) {
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
}

module.exports = { notFound, errorHandler };