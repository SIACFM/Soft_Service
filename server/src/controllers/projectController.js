const projectService = require("../services/projectService");

async function listProjects(req, res) {
  res.json(await projectService.listProjects(req.user));
}

async function getProject(req, res) {
  res.json(await projectService.getProject(req.user, req.valid.params.id));
}

async function createProject(req, res) {
  const project = await projectService.createProject(req.user, req.valid.body);
  res.status(201).json(project);
}

async function updateProject(req, res) {
  res.json(await projectService.updateProject(req.user, req.valid.params.id, req.valid.body));
}

async function deleteProject(req, res) {
  await projectService.deleteProject(req.user, req.valid.params.id);
  res.status(204).end();
}

module.exports = { listProjects, getProject, createProject, updateProject, deleteProject };
