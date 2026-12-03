const { httpError } = require("../utils/httpErrorUtils");

const userNotFoundError = () => httpError(404, "User not found");

const emailTakenError = () => httpError(409, "Email already exists.", undefined, "EMAIL_TAKEN");

const projectsNotFoundError = () =>
  httpError(400, "One or more projects do not exist.", undefined, "PROJECT_NOT_FOUND");

// The Admin account is protected: it cannot be deactivated, deleted or have its access changed.
const adminCannotBeDeactivatedError = () => httpError(400, "The Admin account cannot be deactivated.");
const adminCannotBeDeletedError = () => httpError(400, "The Admin account cannot be deleted.");
const adminHasAllProjectsError = () => httpError(400, "The Admin account has access to every project.");
const adminHasAllPermissionsError = () => httpError(400, "The Admin account has access to every permission.");

module.exports = {
  userNotFoundError,
  emailTakenError,
  projectsNotFoundError,
  adminCannotBeDeactivatedError,
  adminCannotBeDeletedError,
  adminHasAllProjectsError,
  adminHasAllPermissionsError,
};
