const { prisma } = require("../config/db");

// The catalogue the Access page draws its checkboxes from (page.* and action.*).
async function listPermissions(req, res) {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ kind: "desc" }, { code: "asc" }], // "page" before "action"
    select: { code: true, kind: true, label: true },
  });
  res.json(permissions);
}

module.exports = { listPermissions };
