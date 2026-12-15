const { httpError } = require("../utils/httpErrorUtils");

const branchNotFoundError = () => httpError(404, "Branch not found", undefined, "BRANCH_NOT_FOUND");
const projectNotFoundError = () => httpError(404, "Project not found", undefined, "PROJECT_NOT_FOUND");
const governmentNotFoundError = () => httpError(400, "Government not found", undefined, "GOVERNMENT_NOT_FOUND");
const districtNotFoundError = () => httpError(400, "District does not belong to the selected government", undefined, "DISTRICT_NOT_FOUND");
const serviceNotFoundError = () => httpError(400, "One or more services were not found", undefined, "SERVICE_NOT_FOUND");

module.exports = { branchNotFoundError, projectNotFoundError, governmentNotFoundError, districtNotFoundError, serviceNotFoundError };
