const { prisma } = require("../config/database");
const { accessTokenTtlSeconds, maxFailedAttempts } = require("../config/config");
const {
  refreshTokenInvalidError,
  accountLockedError,
  accountDeactivatedError,
  invalidCredentialsError,
  wrongPasswordError,
  accessTokenExpiredError,
  invalidAccessTokenError,
} = require("../errors/authenticationServiceErrors");
const tokenService = require("./tokenService");
const { verifyPassword } = require("../utils/passwordUtils");
const { USER_INCLUDE } = require("../utils/prismaIncludesUtils");
const { serializeUser } = require("../utils/serializersUtils");

// ── queries ──
async function findActiveUserById(userId) {
  return await prisma.user.findFirst({ 
    where: { id: userId, deletedAt: null }, 
    include: USER_INCLUDE });
}

async function findActiveUserByEmail(email) {
  return await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
    include: USER_INCLUDE,
  });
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

async function lockAccount(userId) {
  await prisma.user.updateMany({ 
    where: { id: userId, lockedAt: null }, 
    data: { lockedAt: new Date() } 
  });
}

async function resetFailedAttempts(user) {
  if (user.failedAttempts === 0) return;
  await prisma.user.update({ where: { id: user.id }, data: { failedAttempts: 0 } });
}

// ── rules ──
const canAuthenticate = (user) => Boolean(user) && user.isActive && !user.lockedAt;

async function assertUserIsEligibleForSignIn(user) {
if (!user) {
throw invalidCredentialsError();
}
if (user.lockedAt !== null) {
throw accountLockedError();
}
if (!user.isActive) {
throw accountDeactivatedError();
}
}

// Always throws: 401 with the attempts left, or 403 when this was the last allowed attempt.
async function rejectWrongPassword(user) {
  if (!user) throw invalidCredentialsError(); // unknown email: nothing to count

  const failedAttempts = await countFailedAttempt(user.id);
  const attemptsLeft = Math.max(0, maxFailedAttempts - failedAttempts);
  if (attemptsLeft === 0) {
    await lockAccount(user.id);
    throw accountLockedError();
  }
  throw wrongPasswordError(attemptsLeft);
}

// ── token issuing ──
// The refresh token is NOT part of the body: the controller puts it in a cookie.
const buildAuthResponse = (user) => ({
  accessToken: tokenService.generateAccessToken(user.id),
  tokenType: "Bearer",
  expiresIn: accessTokenTtlSeconds,
  user: serializeUser(user),
});

// Starts a new token family, or continues an existing one when a familyId is given.
async function issueTokenPair(user, familyId) {
  const { token } = await tokenService.issueRefreshToken(prisma, user.id, familyId);
  return { authResponse: buildAuthResponse(user), refreshToken: token };
}

// ── access token → request user ──
// Returns the user id stored in the token or throws the matching 401.
function parseAccessToken(token) {
  let payload;
  try {
    payload = tokenService.verifyAccessToken(token);
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      throw accessTokenExpiredError();
    }
    throw invalidAccessTokenError();
  }
  const userId = Number(payload.sub);
  if (!Number.isInteger(userId)) throw invalidAccessTokenError();
  return userId;
}

// ── use cases ──
async function login(email, password) {
  const user = await findActiveUserByEmail(email);
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!passwordMatches) await rejectWrongPassword(user);
  await assertUserIsEligibleForSignIn(user);
  await resetFailedAttempts(user);
  return issueTokenPair(user); 
}

// Trades a refresh token for a new access token AND a new refresh token.
async function refresh(rawRefreshToken) {
  if (!rawRefreshToken) throw refreshTokenInvalidError();

  const { userId, familyId } = await tokenService.consumeRefreshToken(rawRefreshToken);
  const user = await findActiveUserById(userId);
  if (!canAuthenticate(user)) {
    await tokenService.revokeFamily(familyId);
    throw refreshTokenInvalidError();
  }
  return issueTokenPair(user, familyId); // same Token family, new token
}

async function logout(rawRefreshToken) {
  if (rawRefreshToken) await tokenService.revokeFamilyByRefreshToken(rawRefreshToken);
}

async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: USER_INCLUDE });
  return serializeUser(user);
}

// Used by the authenticate middleware: turns a bearer token into the request's user.
async function authenticateAccessToken(token) {
  const userId = parseAccessToken(token);
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    include: { permissions: { select: { permissionCode: true } } },
  });
  if (!canAuthenticate(user)) throw refreshTokenInvalidError();

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    permissions: new Set(user.permissions.map(({ permissionCode }) => permissionCode)),
  };
}

module.exports = { login, refresh, logout, getCurrentUser, authenticateAccessToken };