// DATA SCOPE: which projects may this user see?
// Admin -> all of them.     
// Normal user -> only the ones assigned to him (project_users).


const { prisma } = require("../config/db");
const { httpError } = require("./httpError");

const isAdmin = (user) => user.role === "admin";


const projectScope = (user) =>
  isAdmin(user) ? { deletedAt: null } : { deletedAt: null, users: { some: { userId: user.id } } };


const projectIdScope = (user) => ({ project: projectScope(user) });


async function assertProjectAccess(user, projectId) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(user) },
    select: { id: true },
  });
  if (!project) throw httpError(404, "Project not found", undefined, "PROJECT_NOT_FOUND");
}

module.exports = { isAdmin, projectScope, projectIdScope, assertProjectAccess };