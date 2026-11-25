const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../config/db");
const { jwtExpiresIn, maxFailedAttempts } = require("../config/config");
const { validate } = require("../middleware/validate mw");
const { generateAccessToken } = require("../utils/tokens");
const { verifyPassword } = require("../utils/password");
const { httpError } = require("../utils/httpError");
const { serializeUser, USER_INCLUDE } = require("../utils/serializers");

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email").max(254)),
  password: z.string().min(1, "Password is required").max(72),
});

router.post("/login", validate(loginSchema), async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
    include: USER_INCLUDE,
  });

  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!user || !user.isActive || user.lockedAt || !passwordMatches) {
    if (user && user.isActive && !user.lockedAt && !passwordMatches) {
      const failedAttempts = user.failedAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedAttempts: { increment: 1 },
          ...(failedAttempts >= maxFailedAttempts && { lockedAt: new Date() }),
        },
      });
    }
    throw httpError(401, "Email or password is incorrect.");
  }

  if (user.failedAttempts > 0) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedAttempts: 0, lockedAt: null },
    });
  }

  res.json({
    accessToken: generateAccessToken(user.id),
    tokenType: "Bearer",
    expiresIn: jwtExpiresIn,
    user: serializeUser(user),
  });
});

module.exports = router;
