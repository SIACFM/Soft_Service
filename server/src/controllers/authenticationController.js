const { prisma } = require("../config/db");
const { accessTokenTtlSeconds, refreshCookieName, maxFailedAttempts } = require("../config/config");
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


// ── errors ──
const sessionExpiredError = () =>
  httpError(401, "Session expired. Please sign in again.", undefined, "SESSION_EXPIRED");

const accountLockedError = () =>
  httpError(
    403,
    `Account locked after ${maxFailedAttempts} wrong attempts. Ask the Admin to unlock it.`,
    undefined,
    "ACCOUNT_LOCKED",
  );

// Returns a 401 error with the same message as for a wrong password, so the user cannot know if the email exists.
const invalidCredentialsError = (details) =>
  httpError(401, "Incorrect email or password.", details, "INVALID_CREDENTIALS");


// ── helpers ──
// Same JSON for login and refresh. The refresh token is NOT in it: it travels in the cookie.
const buildSessionResponse = (user) => ({
  accessToken: generateAccessToken(user.id),
  tokenType: "Bearer",
  expiresIn: accessTokenTtlSeconds,
  user: serializeUser(user),
});

// Reads the refresh cookie from the request. Returns undefined if not present.
const readRefreshCookie = (req) => req.cookies?.[refreshCookieName];

// Returns the user if found and active
const findActiveUserById = (userId) =>
  prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: USER_INCLUDE });


// Returns the user if found and active
const findActiveUserByEmail = (email) =>
  prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
    include: USER_INCLUDE,
  });


const canHaveSession = (user) => Boolean(user) && user.isActive && !user.lockedAt; // a user can have a session if active and not locked

// Throws if the user cannot sign in.
function assertUserCanSignIn(user) {
  if (!user) throw invalidCredentialsError();
  if (user.lockedAt) throw accountLockedError();
  if (!user.isActive) throw httpError(403, "This account is deactivated.", undefined, "ACCOUNT_DEACTIVATED");
}

// Increments inside the database so two parallel wrong guesses both count.
async function countFailedAttempt(userId) {
  const { failedAttempts } = await prisma.user.update({
    where: { id: userId },
    data: { failedAttempts: { increment: 1 } },
    select: { failedAttempts: true },
  });
  return failedAttempts;
}

// Locks the account if it is not already locked. Returns the number of rows updated (0 or 1).
const lockAccount = (userId) =>
  prisma.user.updateMany({ 
    where: { id: userId, lockedAt: null }, 
    data: { lockedAt: new Date() } 
  });

// Resets the failed attempts counter to 0 if it is not already 0. Returns undefined if no update was needed.
const resetFailedAttempts = (user) =>
  user.failedAttempts > 0 ? prisma.user.update({ where: { id: user.id }, data: { failedAttempts: 0 } }) : undefined;


// Rejects the login attempt with a 401 error. If this was the last allowed attempt, locks the account and returns a 403 error instead.
async function rejectWrongPassword(user) {
  const failedAttempts = await countFailedAttempt(user.id);
  const attemptsLeft = Math.max(0, maxFailedAttempts - failedAttempts);
  if (attemptsLeft === 0) {
    await lockAccount(user.id);
    throw accountLockedError();
  }
  throw httpError(
    401,
    `Incorrect email or password. ${attemptsLeft} attempt(s) left.`,
    { attemptsLeft },
    "INVALID_CREDENTIALS",
  );
}

// Starts a new session (or continues an existing one) by issuing a refresh token and sending it in a cookie.
async function startSession(res, user, familyId) {
  const { token } = await issueRefreshToken(prisma, user.id, familyId);
  setRefreshCookie(res, token);
  res.json(buildSessionResponse(user));
}


// ── handlers ──
async function login(req, res) {
  const { email, password } = req.valid.body;
  const user = await findActiveUserByEmail(email);
  // Always run bcrypt, even for an unknown email, so response time reveals nothing.
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!passwordMatches) await rejectWrongPassword(user);
  assertUserCanSignIn(user);
  // Successful login: reset failed attempts and start a new session.
  await resetFailedAttempts(user);
  await startSession(res, user); // new login = new session family
}


// Trades the refresh cookie for a new access token AND a new refresh cookie.
async function refresh(req, res) {
  try {
    const rawToken = readRefreshCookie(req);
    if (!rawToken) throw sessionExpiredError();

    const { userId, familyId } = await consumeRefreshToken(rawToken);
    const user = await findActiveUserById(userId);
    if (!canHaveSession(user)) {
      await revokeFamily(familyId);
      throw sessionExpiredError();
    }
    await startSession(res, user, familyId); // same session, new token
  } catch (err) {
    if (err.status === 401) clearRefreshCookie(res); // a dead cookie is useless; drop it
    throw err;
  }
}

// Ends this browser's session. Needs no access token: an expired one must still be able to log out.
async function logout(req, res) {
  const rawToken = readRefreshCookie(req);
  if (rawToken) {
    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (record) await revokeFamily(record.familyId);
  }
  // Clear the cookie even if the token was already revoked or expired.
  clearRefreshCookie(res);
  res.status(204).end();
}

// The front end calls this on page load (after /refresh) to know who is signed in.
async function getCurrentUser(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, include: USER_INCLUDE });
  res.json(serializeUser(user));
}

module.exports = { login, refresh, logout, getCurrentUser };
