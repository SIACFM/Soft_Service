const projectService = require("../services/projectService");

async function listProjects(req, res) {
  const listingProjects = await projectService.listProjects(req.user);
  res.json(listingProjects);
}

async function getProject(req, res) {
  const gettingproject = await projectService.getProject(req.user, req.valid.params.id);
  res.json(gettingproject);
}

async function createProject(req, res) {
  const creatingproject = await projectService.createProject(req.user, req.valid.body);
  res.status(201).json(creatingproject);
}

async function updateProject(req, res) {
  const updatingproject = await projectService.updateProject(req.user, req.valid.params.id, req.valid.body);
  res.json(updatingproject);
}

async function deleteProject(req, res) {
  await projectService.deleteProject(req.user, req.valid.params.id);
  res.status(204).end();
}

module.exports = { listProjects, getProject, createProject, updateProject, deleteProject };
