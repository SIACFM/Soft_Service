const { z } = require("zod");
const { id } = require("./commonValidator");
const { isStrongPassword, PASSWORD_RULE_MESSAGE } = require("../utils/passwordUtils");

const name = z.string({ error: "Name is required" }).trim().min(1, "Name is required").max(100);

const email = z
  .string({ error: "Email is required" })
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .pipe(z.email("Enter a valid email").max(254));

const phone = z
  .string()
  .trim()
  .max(30)
  .transform((value) => value || null)
  .nullable();

const password = z
  .string({ error: "A password is required." })
  .refine(isStrongPassword, PASSWORD_RULE_MESSAGE);

const projectIds = z.array(id).max(500);
const permissionCodes = z.array(z.string().max(60)).max(50);

// Role is always "user" (the single Admin is created by the seed). Pages and actions
// are not part of this form: a new user gets the defaults, the Access page edits them.
const createUserSchema = z.object({
  name,
  email,
  phone: phone.optional(),
  password,
  isActive: z.boolean().default(true),
  projectIds: projectIds.default([]),
});

const updateUserSchema = z
  .object({
    name: name.optional(),
    email: email.optional(),
    phone: phone.optional(),
    password: password.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");

const assignProjectsSchema = z.object({ projectIds });
const assignPermissionsSchema = z.object({ permissions: permissionCodes });

module.exports = {
  createUserSchema,
  updateUserSchema,
  assignProjectsSchema,
  assignPermissionsSchema,
};
