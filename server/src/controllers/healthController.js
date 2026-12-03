const healthService = require("../services/healthService");

async function checkHealth(req, res) {
  res.json(await healthService.getHealth());
}

module.exports = { checkHealth };
