const auditService = require('../services/auditService');

async function submitAudit(req, res) {
  const { audit, isNew } = await auditService.submitAudit({
    user: req.user,
    projectId: Number(req.params.projectId),
    branchId: Number(req.params.branchId),
    rawPayload: req.body?.payload,
    files: req.files ?? [],
  });
  res.status(isNew ? 201 : 200).json(audit);
}

async function listAudits(req, res) {
  const audits = await auditService.listAudits(req.user, req.query);
  res.json(audits);
}

async function getAudit(req, res) {
  const audit = await auditService.getAudit(req.user, Number(req.params.auditId));
  res.json(audit);
}

async function getAuditImage(req, res) {
  const image = await auditService.getImage(
    req.user,
    Number(req.params.auditId),
    Number(req.params.imageId),
  );

  res.type(image.mimeType);
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(image.absolutePath);
}

module.exports = { submitAudit, listAudits, getAudit, getAuditImage };