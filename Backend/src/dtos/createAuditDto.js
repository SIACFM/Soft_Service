const { z } = require("zod");
const { answerDTO } = require("./submitAuditDto");

const MAX_ANSWERS = 500;

const hasUniqueQuestions = (answers) => {
  const questionIds = answers.map((answer) => answer.question_id);
  return new Set(questionIds).size === questionIds.length;
};

const hasRatedAnswer = (answers) => answers.some((answer) => !answer.is_na);

const createAuditDTO = z.object({
  project_id: z.number().int().positive(),  
  branch_id: z.number().int().positive(),
  service_id: z.number().int().positive(),
  answers: z
    .array(answerDTO)
    .min(1, "An audit needs at least one answer")
    .refine(hasUniqueQuestions, {
      message: "Each question can only be answered once per audit",
    })
    .refine(hasRatedAnswer, {
      message: "An audit where every question is N/A cannot be submitted",
    }),
});

module.exports = { createAuditDTO };