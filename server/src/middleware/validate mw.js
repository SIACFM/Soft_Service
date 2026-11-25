const { httpError } = require("../utils/httpError");

// validate(schema)            → checks req.body
// validate(schema, "params")  → checks req.params   (also "query")
// On success the cleaned data is in req.valid.<source>; use that, not req.body,
// so a handler can never see a field the schema didn't allow.

function validate(schema, source = "body") {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      }));
      const first = details[0];
      const message = first.field ? `${first.field}: ${first.message}` : first.message;
      return next(httpError(400, message, details));
    }
    req.valid = { ...req.valid, [source]: result.data };
    next();
  };
}

module.exports = { validate };
