const { httpError } = require("../utils/httpErrorUtils");

const projectNotFoundError = () => httpError(404, "Project not found", undefined, "PROJECT_NOT_FOUND");

// 409 Conflict: the name is used by another project (soft-deleted projects do not count).
const projectNameTakenError = () =>
  httpError(409, "A project with this name already exists.", undefined, "PROJECT_NAME_TAKEN");

// Not an HttpError on purpose: this is a server setup problem (500), not a client mistake.
const housekeepingServiceMissingError = () =>
  new Error("The housekeeping service is missing. Run: npm run db:seed");

module.exports = { projectNotFoundError, projectNameTakenError, housekeepingServiceMissingError };
