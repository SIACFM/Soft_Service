const express = require('express');

const auditController = require('../controllers/auditController');
const { authenticate, requirePermission, requireProjectAccess } = require('../middleware/authenticationMiddleware');
const auditUpload = require('../middleware/auditUploadMiddleware');
const { PERMISSION_CODES } = require('../constants/permissions');

const router = express.Router();

const canSubmit = [authenticate, requirePermission(PERMISSION_CODES.SUBMIT_AUDIT)];
const canViewHistory = [authenticate, requirePermission(PERMISSION_CODES.HISTORY_PAGE)];

router.post("/projects/:projectId/branches/:branchId/audits", canSubmit, requireProjectAccess ,auditUpload, auditController.submitAudit);
router.get('/auditHistory', canViewHistory, requireProjectAccess , auditController.listAudits);
router.get('/audits/:auditId', canViewHistory, requireProjectAccess ,auditController.getAudit);
router.get('/auditHistory/:auditId/images/:imageId', canViewHistory,requireProjectAccess, auditController.getAuditImage);

module.exports = router;