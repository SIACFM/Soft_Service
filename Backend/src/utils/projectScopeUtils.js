const { ROLES } = require("../constants/roles");

const isAdmin = (user) => user.role === ROLES.ADMIN;

const projectScope = (user) => ({
  deleted_at: null,
  ...(isAdmin(user)
    ? {}
    : { users: { some: { user_id: user.id } } }),
});

module.exports = { isAdmin, projectScope };