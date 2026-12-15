const permissionService = require("../services/permissionService");

async function listPermissions(req, res) {
  res.json(await permissionService.listPermissions());
}

module.exports = { listPermissions };
