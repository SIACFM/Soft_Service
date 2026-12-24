const { authenticateAccessToken } = require("../services/authenticationService");
const { canAccessProject } = require('../services/projectService');
const {PERMISSION_CODES} = require ("../constants/permissions")
const {
  authenticationRequiredError,
  adminRequiredError,
  permissionDeniedError,
} = require("../errors/accessControlErrors");
const { ROLES } = require("../constants/roles");
const {HttpError} = require('../utils/httpErrorUtils');
const {userHasPermission} = require ("../services/permissionService")

// Extracts the token from "Authorization: Bearer <jwt>". Returns undefined if the header is not valid.
function readBearerToken(req) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  return scheme === "Bearer" && token ? token : undefined;
}

async function authenticate(req, res, next) {
  const token = readBearerToken(req);
  if (!token) throw authenticationRequiredError();
  req.user = await authenticateAccessToken(token);
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== ROLES.ADMIN) throw adminRequiredError();
  next();
}

const KNOWN_CODES = new Set(Object.values(PERMISSION_CODES));

function requirePermission(permissionCode) {
  if (!KNOWN_CODES.has(permissionCode)) {
    throw new Error(`Unknown permission code: ${permissionCode}`);
  }

  return async function checkPermission(req, res, next) {
    if (!(await userHasPermission(req.user.id, permissionCode))) {
      throw new HttpError(403, 'You do not have permission to do this');
    }

    next();
  };
}

function parseProjectId(value) {
  const projectId = Number(value);
  if (!Number.isInteger(projectId) || projectId < 1) {
    throw new HttpError(404, 'Project not found');
  }
  return projectId;
}

async function requireProjectAccess(req, res, next) {
  const projectId = parseProjectId(req.params.projectId);
  if (!(await canAccessProject(req.user, projectId))) {
    throw new HttpError(404, 'Project not found');
  }

  next();
}

module.exports = { authenticate, requireAdmin, requirePermission, requireProjectAccess };
