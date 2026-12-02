const { z } = require("zod");

const email = z
  .string({ error: "Email is required" })
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email").max(254));

const password = z
  .string({ error: "Password is required" })
  .min(1, "Password is required")
  .max(200);

const loginSchema = z.object({ email, password });

module.exports = { loginSchema };
