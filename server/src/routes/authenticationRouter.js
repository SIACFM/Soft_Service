const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../config/db");
const { accessTokenTtlSeconds, refreshCookieName, maxFailedAttempts } = require("../config/config");
const { validate } = require("../middleware/validate mw");
const { authenticate } = require("../middleware/authentication mw");
const {
  generateAccessToken,
  issueRefreshToken,
  consumeRefreshToken,
  revokeFamily,
  hashToken,
  setRefreshCookie,
  clearRefreshCookie,
} = require("../utils/tokens");
const { verifyPassword } = require("../utils/password");
const { httpError } = require("../utils/httpError");
const { serializeUser, USER_INCLUDE } = require("../utils/serializers");

const router = Router();

// login form-schema- ( email - password )
const loginSchema = z.object({
  email: z.string({ error: "Email is required" }).trim().toLowerCase().pipe(z.email("Enter a valid email").max(254)),
  password: z.string({ error: "Password is required" }).min(1, "Password is required").max(200),
});

// Same JSON for login and refresh. The refresh token is NOT in it: it travels in the cookie.
const sessionResponse = (user) => ({
  accessToken: generateAccessToken(user.id),
  tokenType: "Bearer",
  expiresIn: accessTokenTtlSeconds,
  user: serializeUser(user),
});

// Account lock after the 5 wrong attempts, preventing brutforce attacks
const lockedError = () => httpError(
  403, 
  "Account locked after 5 wrong attempts. Ask the Admin to unlock it.", 
  undefined, 
  "ACCOUNT_LOCKED"
);


// Login endpoint that recieve the login schema defined above and entered by user ( email - password )
router.post("/login", validate(loginSchema), async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
    include: USER_INCLUDE,
  });
  // Always run bcrypt, even for an unknown email, so response time reveals nothing.
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!user) throw httpError(401, "Incorrect email or password.", undefined, "INVALID_CREDENTIALS");
  if (user.lockedAt) throw lockedError();
  if (!user.isActive) throw httpError(403, "This account is deactivated.", undefined, "ACCOUNT_DEACTIVATED");
  if (!passwordMatches) {
    // Increment inside the database: two parallel wrong guesses both count.
      const { failedAttempts } = await prisma.user.update({
      where: { id: user.id },
      data: { failedAttempts: { increment: 1 } },
      select: { failedAttempts: true },
    });
    const attemptsLeft = Math.max(0, maxFailedAttempts - failedAttempts);
    if (attemptsLeft === 0) {
      await prisma.user.updateMany({ 
        where: { id: user.id, lockedAt: null }, 
        data: { lockedAt: new Date() } 
      });
      throw lockedError();
    }
    throw httpError(
      401,
      `Incorrect email or password. ${attemptsLeft} attempt(s) left.`,
      { attemptsLeft },
      "INVALID_CREDENTIALS",
    );
  }
  if (user.failedAttempts > 0) {
    await prisma.user.update({ where: { id: user.id }, data: { failedAttempts: 0 } });
  }
  const { token } = await issueRefreshToken(prisma, user.id); // new login = new session family
  setRefreshCookie(res, token);
  res.json(sessionResponse(user));
});


// Trade the refresh cookie for a new access token AND a new refresh cookie endpoint
router.post("/refresh", async (req, res) => {
  const raw = req.cookies?.[refreshCookieName];
  try {
    if (!raw) throw httpError(401, "Session expired. Please sign in again.", undefined, "SESSION_EXPIRED");
    const { userId, familyId } = await consumeRefreshToken(raw);

    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: USER_INCLUDE });
    if (!user || !user.isActive || user.lockedAt) {
      await revokeFamily(familyId);
      throw httpError(401, "Session expired. Please sign in again.", undefined, "SESSION_EXPIRED");
    }

    const { token } = await issueRefreshToken(prisma, user.id, familyId); // same session, new token
    setRefreshCookie(res, token);
    res.json(sessionResponse(user));
  } catch (err) {
    if (err.status === 401) clearRefreshCookie(res); // a dead cookie is useless; drop it
    throw err;
  }
});

// Ends this browser's session. Needs no access token: an expired one must still be able to log out.
router.post("/logout", async (req, res) => {
  const raw = req.cookies?.[refreshCookieName];
  if (raw) {
    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) } });
    if (record) await revokeFamily(record.familyId);
  }
  clearRefreshCookie(res);
  res.status(204).end();
});

// The front end calls this on page load (after /refresh) to know who is signed in.
router.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, include: USER_INCLUDE });
  res.json(serializeUser(user));
});

module.exports = router;
