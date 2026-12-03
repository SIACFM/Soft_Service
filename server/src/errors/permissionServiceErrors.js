const { httpError } = require("../utils/httpErrorUtils");

const permissionNotFoundError = () =>
  httpError(400, "One or more permission codes do not exist.", undefined, "PERMISSION_NOT_FOUND");

module.exports = { permissionNotFoundError };
