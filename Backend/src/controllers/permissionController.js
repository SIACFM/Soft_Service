const permissionService = require("../services/permissionService");

async function listPermissions(req, res) {
  res.json(await permissionService.listPermissions());
}

async function getPermissionMatrix(req, res) {
  res.json(await permissionService.getPermissionMatrix());
}


module.exports = { listPermissions, getPermissionMatrix };