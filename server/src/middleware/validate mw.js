const { httpError } = require("../utils/httpError");

// validate(schema)            → checks req.body
// validate(schema, "params")  → checks req.params   (also "query")
// On success the cleaned data is in req.valid.<source>; use that, not req.body,
// so a handler can never see a field the schema didn't allow.
//
// The error `message` is the first problem, written for a human (the schemas carry
// their own wording). `details` lists every problem with its field name so the form
// can highlight the right input.

function validate(schema, source = "body") {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      }));
      return next(httpError(400, details[0].message, details, "VALIDATION_ERROR"));
    }
    req.valid = { ...req.valid, [source]: result.data };
    next();
  };
}

module.exports = { validate };
