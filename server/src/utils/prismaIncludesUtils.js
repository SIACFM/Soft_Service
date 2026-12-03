// Shapes of the relations loaded together with a user / a project.

const USER_INCLUDE = {
  projects: { include: { project: { select: { id: true, name: true, deletedAt: true } } } },
  permissions: { select: { permissionCode: true } },
};

const PROJECT_INCLUDE = { services: { include: { service: true } } };

module.exports = { USER_INCLUDE, PROJECT_INCLUDE };
