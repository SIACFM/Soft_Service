const { prisma } = require("../config/database");
const { parsePayload, validateAudit } = require('../validators/auditValidator');
const { scoreAudit, round2 } = require('../utils/auditScoring');
const storage = require('../utils/auditStorage');
const { HttpError } = require("../utils/httpErrorUtils");
const { ROLES } = require("../constants/roles");
const {nextAuditNumber} = require("../utils/auditNumberUtils")

const PAGE_SIZE = 20;
const AUDIT_SUMMARY = {
  id: true,
  audit_no: true,
  audit_score: true,
  submitted_at: true,
  service: { select: { id: true, code: true, name_en: true, name_ar: true } },
  branch: { select: { id: true, site_name: true } },
  project: { select: { id: true, name: true } },
  auditor: { select: { id: true, name: true } },
};

const visibleAudits = (user) => ({
  project: {
    deleted_at: null,
    ...(user.role === ROLES.ADMIN
      ? {}
      : { users: { some: { user_id: user.id } } }),
  },
});

function toOptionalId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

async function isServiceEnabledForBranch(branchId, serviceId) {
  const link = await prisma.branch_Service.findUnique({
    where: { branch_id_service_id: { branch_id: branchId, service_id: serviceId } },
    select: { branch_id: true },
  });
  return link !== null;
}

function getServiceComponents(serviceId) {
  return prisma.serviceComponent.findMany({
    where: { service_id: serviceId },
    orderBy: { sort_order: 'asc' },
    select: {
      id: true,
      name_en: true,
      name_ar: true,
      weight: true,
      questions: {
        where: { isActive: true },
        orderBy: { sort_order: 'asc' },
        select: { id: true, code: true, text_en: true, text_ar: true, weight: true },
      },
    },
  });
}

function toComponentScoreRow(score) {
  const { component } = score;
  return {
    component_id: component.id,
    component_name_en: component.name_en,
    component_name_ar: component.name_ar,
    original_weight: component.weight,
    adjusted_weight: round2(score.adjustedWeight),
    earned_points: score.earnedPoints,
    max_points: score.maxPoints,
    score_percentage: score.percentage === null ? null : round2(score.percentage),
  };
}

function toAnswerRows(componentScores, answers) {
  return componentScores.flatMap(({ component }) =>
    component.questions.map((question) => {
      const { is_na, rating, comment } = answers.get(question.id);
      return {
        question_id: question.id,
        component_id: component.id,
        question_code: question.code,
        question_text_en: question.text_en,
        question_text_ar: question.text_ar,
        weight: question.weight,
        rating,
        is_na,
        comment: comment || null,
      };
    }),
  );
}

async function saveImages(tx, auditId, images) {
  if (images.size === 0  || ![...images.values()].some((questionImages) => questionImages.length > 0) ) return;
  const answers = await tx.auditAnswer.findMany({
    where: { audit_id: auditId, question_id: { in: [...images.keys()] } },
    select: { id: true, question_id: true },
  });
  const rows = answers.flatMap(({ id, question_id }) =>
    images.get(question_id).map((image,index) => ({ 
     answer_id: id,
    position: index + 1,
    storage_key: image.storage_key,
    original_name: image.original_name,
    mime_type: image.mime_type,
    size_bytes: image.size_bytes, 
  })),
  );
  await tx.answerImage.createMany({ data: rows });
}

function saveAudit({ user, branch, payload, answers, result, images }) {
  return prisma.$transaction(async (tx) => {
    const audit = await tx.audit.create({
      data: {
        audit_no: await nextAuditNumber(tx, branch.project.name),
        service_id: payload.service_id,
        auditor_id: user.id,
        branch_id: branch.id,
        project_id: branch.project_id,
        audit_score: result.total,
        component_scores: { createMany: { data: result.components.map(toComponentScoreRow) } },
        answers: { createMany: { data: toAnswerRows(result.components, answers) } },
      },
      select: AUDIT_SUMMARY,
    });
    await saveImages(tx, audit.id, images);
    await tx.activityLog.create({
      data: {
        user_id: user.id,
        username: user.name,
        action: 'SUBMIT_AUDIT',
        entity_type: 'audit',
        entity_ref: audit.audit_no,
      },
    });
    return audit;
  });
}

async function createAudit({ user, branch, payload, files }) {
  if (!(await isServiceEnabledForBranch(branch.id, payload.service_id))) {
    throw new HttpError(422, 'This service is not enabled for the branch');
  }
  const components = await getServiceComponents(payload.service_id);
  const answers = await validateAudit(payload, components, files);
  const result = scoreAudit(components, answers);
  const folder = await storage.createAuditFolder(branch.project_id);
  try {
    const images = await storage.moveImages(files, folder);
    return await saveAudit({ user, branch, payload, answers, result, images });
  } catch (error) {
    await storage.removeFolder(folder);
    throw error;
  }
}
// ----------------------------- cases ( submit, list, getbyid, img ) ----------------------------------
async function submitAudit({user, projectId, branchId, rawPayload, files = [],}) {
  try {
    if (!Number.isSafeInteger(projectId) || projectId < 1 ||!Number.isSafeInteger(branchId) || branchId < 1) {
      throw new HttpError(400, "Invalid project or branch");
    }
    const payload = parsePayload(rawPayload);
    if ( payload.project_id !== projectId || payload.branch_id !== branchId ) {
      throw new HttpError(400, "Project or branch does not match the request");
    }
    const branch = await prisma.branch.findFirst({
      where: {
        id: branchId,
        project_id: projectId,
        project: { deleted_at: null },
      },
      select: { 
        id: true, 
        project_id: true, 
        project: { select: { name: true } }, 
      },
    });

    if (!branch) {
      throw new HttpError(404, "Branch not found in this project");
    }
    const audit = await createAudit({ user, branch, payload, files });
    return { audit, isNew: true };
  } finally {
    await storage.removeTempFiles(files);
  }
}

function listAudits(user, { branchId, serviceId, page }) {
  const pageNumber = toOptionalId(page) ?? 1;
  return prisma.audit.findMany({
    where: {
      ...visibleAudits(user),
      branch_id: toOptionalId(branchId),
      service_id: toOptionalId(serviceId),
    },
    orderBy: { submitted_at: 'desc' },
    skip: (pageNumber - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: AUDIT_SUMMARY,
  });
}

async function getAudit(user, auditId) {
  if (!Number.isInteger(auditId)) throw new HttpError(404, 'Audit not found');
  const audit = await prisma.audit.findFirst({
    where: { id: auditId, ...visibleAudits(user) },
    select: {
      ...AUDIT_SUMMARY,
      component_scores: { orderBy: { component: { sort_order: 'asc' } } },
      answers: {
        orderBy: { id: 'asc' },
        include: {
          images: { orderBy: { position: 'asc' }, select: { id: true, position: true, original_name: true } },
        },
      },
    },
  });
  if (!audit) throw new HttpError(404, 'Audit not found');
  return audit;
}

async function getImage(user, auditId, imageId) {
  if (!Number.isInteger(auditId) || !Number.isInteger(imageId)) {
    throw new HttpError(404, 'Image not found');
  }
  const image = await prisma.answerImage.findFirst({
    where: { id: imageId, answer: { audit_id: auditId, audit: visibleAudits(user) } },
  });
  if (!image) throw new HttpError(404, 'Image not found');
  return { mimeType: image.mime_type, absolutePath: storage.toAbsolutePath(image.storage_key) };
}

module.exports = { submitAudit, listAudits, getAudit, getImage };