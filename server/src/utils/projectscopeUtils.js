const { ROLES } = require("../constants/roles");

const isAdmin = (user) => user.role === ROLES.ADMIN;

const projectScope = (user) =>
  isAdmin(user) ? 
{ deletedAt: null } : { deletedAt: null, users: { some: { userId: user.id } } };

module.exports = { isAdmin, projectScope };
