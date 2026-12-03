// DATA SCOPE: which projects may this user see?
// Admin       -> all of them.
// Normal user -> only the ones assigned to him (project_users).
const { ROLES } = require("../constants/roles");

const isAdmin = (user) => user.role === ROLES.ADMIN;

const projectScope = (user) =>
  isAdmin(user) ? { deletedAt: null } : { deletedAt: null, users: { some: { userId: user.id } } };

module.exports = { isAdmin, projectScope };
