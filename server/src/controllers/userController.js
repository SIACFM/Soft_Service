const userService = require("../services/userService");

async function listUsers(req, res) {
  res.json(await userService.listUsers());
}

async function getUserById(req, res) {

  res.json(await userService.getUserById(req.valid.params.id));
}

async function createUser(req, res) {
  const { name, email, password, role , phone} = req.valid.body;
  const user = await userService.createUser(req.user, { name, email, password, role , phone});
  res.status(201).json(user);
}

async function updateUser(req, res) {
  const { name, email, password, role , phone} = req.valid.body;
  res.json(await userService.updateUser(req.user, req.valid.params.id, { name, email, password, role , phone}));
}

async function deleteUser(req, res) {
  await userService.deleteUser(req.user, req.valid.params.id);
  res.status(204).end();
}

async function unlockUser(req, res) {
  res.json(await userService.unlockUser(req.user, req.valid.params.id));
}

async function assignProjects(req, res) {
  const { projectIds } = req.valid.body;
  res.json(await userService.assignProjects(req.user, req.valid.params.id, projectIds));
}

async function assignPermissions(req, res) {
  const { permissions } = req.valid.body;
  res.json(await userService.assignPermissions(req.user, req.valid.params.id, permissions));
}

module.exports = {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  unlockUser,
  assignProjects,
  assignPermissions,
};