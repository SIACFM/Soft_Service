const { fromFile } = require('file-type');
const { createAuditDTO } = require('../dtos/createAuditDto');
const { HttpError } = require("../utils/httpErrorUtils");
const MAX_IMAGES_PER_QUESTION = 3;
const IMAGE_FIELD = /^q_(\d+)$/;

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'payload must be valid JSON');
  }
}

function toIssues(zodError) {
  return zodError.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

function parsePayload(rawPayload) {
  const result = createAuditDTO.safeParse(parseJson(rawPayload));
  if (!result.success) throw new HttpError(422, 'Invalid audit data', toIssues(result.error));
  return result.data;
}

// The DTO guarantees the shape and the rating rules. Here we compare with the live form.
function indexAnswers(answers, questions) {
  const byId = new Map(answers.map((a) => [a.question_id, { is_na: a.is_na, rating: a.rating, comment: a.comment }]));

  const matchesForm = byId.size === questions.length && questions.every((q) => byId.has(q.id));
  if (!matchesForm) {
    throw new HttpError(409, 'Answers do not match the current form. Answer every question.');
  }

  return byId;
}

async function checkImages(files, answers) {
  const counts = new Map();

  for (const file of files) {
    const questionId = Number(IMAGE_FIELD.exec(file.fieldname)?.[1]);
    if (!answers.has(questionId)) {
      throw new HttpError(400, `Unexpected file field: ${file.fieldname}`);
    }

    counts.set(questionId, (counts.get(questionId) ?? 0) + 1);
    if (counts.get(questionId) > MAX_IMAGES_PER_QUESTION) {
      throw new HttpError(422, `Maximum ${MAX_IMAGES_PER_QUESTION} images per question`);
    }

    const type = await fromFile(file.path);
    if (!type?.mime.startsWith('image/')) {
      throw new HttpError(422, `${file.originalname} is not a supported image`);
    }

    // Keep what the file really is, not what the client claimed.
    Object.assign(file, { questionId, detectedMime: type.mime, extension: type.ext });
  }
}

async function validateAudit(payload, components, files) {
  const questions = components.flatMap((component) => component.questions);
  const answers = indexAnswers(payload.answers, questions);

  await checkImages(files, answers);

  return answers;
}

module.exports = { parsePayload, validateAudit };