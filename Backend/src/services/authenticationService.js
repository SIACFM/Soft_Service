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
  return await prisma.user.findUnique({ 
    where: { id: userId, deleted_at: null }, 
});
}

async function findActiveUserByEmail(email) {
 return await prisma.user.findUnique({
    where: { email: email, deleted_at: null },
    include: USER_INCLUDE
  });
}

// Increments inside the database so two parallel wrong guesses both count.
async function countFailedAttempt(userId) {
  const { failed_attempts } = await prisma.user.update({
    where: { id: userId },
    data: { failed_attempts: { increment: 1 } },
    select: { failed_attempts: true },
  });
  return failed_attempts;
}

async function lockAccount(userId) {
  await prisma.user.updateMany({ 
    where: { id: userId, locked_at: null }, 
    data: { locked_at: new Date() } 
  });
}

async function resetFailedAttempts(user) {
  if (user.failed_attempts === 0) return;
  await prisma.user.update({ where: { id: user.id }, data: { failed_attempts: 0 } });
}

// ── rules ──
const canAuthenticate = (user) => Boolean(user) && user.isActive && !user.locked_at;

async function assertUserIsEligibleForSignIn(user) {
if (!user) {
throw invalidCredentialsError();
}
if (user.locked_at !== null) {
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
const accessToken = (user) => ({
  accessToken: tokenService.generateAccessToken(user.id),
  tokenType: "Bearer",
  expiresIn: accessTokenTtlSeconds,
  user: serializeUser(user),
});

async function issueTokenPair(user, familyId) {
  const { token } = await tokenService.issueRefreshToken(prisma, user.id, familyId);
  return { accessTokenResponse: accessToken(user), refreshToken: token };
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
  if (!user) throw invalidCredentialsError();
  const passwordMatches = await verifyPassword(password, user.password_hash);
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
    where: { id: userId, deleted_at: null },
    include: { permissions: { select: { permission_code: true } } },
  });
  
  if (!user) throw invalidAccessTokenError();
  if (user.locked_at) throw accountLockedError();
  if (!user.isActive) throw accountDeactivatedError();

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    permissions: new Set( user.permissions.map(({ permission_code }) => permission_code),),  
  };
}

module.exports = { login, refresh, logout, getCurrentUser, authenticateAccessToken };