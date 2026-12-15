const branchService = require("../services/branchService");

async function listBranches(req, res) {
  res.json(await branchService.listBranches(req.user, req.valid?.params?.projectId));
}
async function getBranch(req, res) { res.json(await branchService.getBranch(req.user, req.valid.params.id)); }
async function createBranch(req, res) {
  res.status(201).json(await branchService.createBranch(req.user, req.valid.params.projectId, req.valid.body));
}
async function updateBranch(req, res) {
  res.json(await branchService.updateBranch(req.user, req.valid.params.id, req.valid.body));
}
async function deleteBranch(req, res) {
  await branchService.deleteBranch(req.user, req.valid.params.id);
  res.status(204).end();
}
module.exports = { listBranches, getBranch, createBranch, updateBranch, deleteBranch };
