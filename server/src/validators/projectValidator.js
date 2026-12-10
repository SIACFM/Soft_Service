const { z } = require("zod");

const TARGET_SCORE_MESSAGE = "Target must be between 0 and 100";

const name = z
  .string({ error: "Project name is required" })
  .trim()
  .min(1, "Project name is required")
  .max(100);

const type = z
  .string({ error: "Project type is required" })
  .trim()
  .min(1, "Project type is required")
  .max(50);

const location = z
  .string({ error: "Project location is required" })
  .trim()
  .max(120)
  .transform((value) => value || null)
  .nullable();

// Set per project by the Admin. Stored as Numeric(5,2), so round to 2 decimals.
const targetScore = z
  .number({ error: "Target must be a number between 0 and 100" })
  .min(0, TARGET_SCORE_MESSAGE)
  .max(100, TARGET_SCORE_MESSAGE)
  .transform((value) => Math.round(value * 100) / 100);

// The service is not sent by the client: the server attaches Housekeeping.
const createProjectSchema = z.object({
  name,
  type,
  location: location.optional(),
  targetScore,
});

const updateProjectSchema = z
  .object({
    name: name.optional(),
    type: type.optional(),
    location: location.optional(),
    targetScore: targetScore.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");

module.exports = { createProjectSchema, updateProjectSchema };