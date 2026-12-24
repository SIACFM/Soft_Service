const { z } = require("zod");

const MIN_RATING = 0;
const MAX_RATING = 3;
const MAX_COMMENT_LENGTH = 1000;

const hasRatingMatchingNaFlag = ({ is_na, rating }) =>
  is_na ? rating === null : rating !== null;

const isBelowFullRating = (rating) =>
  rating !== null && rating >= MIN_RATING && rating < MAX_RATING;

// Ratings 0, 1 and 2 must be explained. N/A and a full rating need no comment.
const hasRequiredComment = ({ is_na, rating, comment }) =>
  is_na || !isBelowFullRating(rating) || comment !== "";

const answerDTO = z
  .object({
    question_id: z.number().int().positive(),
    is_na: z.boolean().default(false),
    rating: z.number().int().min(MIN_RATING).max(MAX_RATING).nullable().default(null),
    comment: z
      .string()
      .trim()
      .max(MAX_COMMENT_LENGTH)
      .nullish()
      .transform((comment) => comment ?? ""),
  })
  .refine(hasRatingMatchingNaFlag, {
    message: "Rating is required unless the question is N/A, and must be empty when it is N/A",
    path: ["rating"],
  })
  .refine(hasRequiredComment, {
    message: "A comment is required for ratings 0, 1 or 2",
    path: ["comment"],
  });

module.exports = { answerDTO };