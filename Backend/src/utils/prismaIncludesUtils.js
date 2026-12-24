// Shapes of the relations loaded together with a user / a project.

const PERMISSION_CODES = require ("../constants/permissions")

const USER_INCLUDE = {
  projects: { include: { project: { select: { id: true, name: true, deleted_at: true } } } },
  permissions: { select: { PERMISSION_CODES: true } },
};
const PROJECT_INCLUDE = { services: { include: { service: true } } };
module.exports = { USER_INCLUDE, PROJECT_INCLUDE };