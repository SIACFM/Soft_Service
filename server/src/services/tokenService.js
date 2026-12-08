// Two-token model
//
//  ACCESS token   JWT, 30 min. Sent as "Authorization: Bearer <jwt>" and kept in memory only.
//  REFRESH token  random string, 1 week. Only its SHA-256 hash is stored. It is single-use:
//                 every refresh swaps it for a new one ("rotation"); using an old one again
//                 means it was copied -> the whole login token family is revoked.
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { prisma } = require("../config/database");
const cfg = require("../config/config");
const { refreshTokenInvalidError } = require("../errors/authenticationServiceErrors");

// ───────────── access token ─────────────
const generateAccessToken = (userId) =>
  jwt.sign({ sub: String(userId) }, cfg.accessTokenSecret, {
    algorithm: "HS256",
    expiresIn: cfg.accessTokenTtlSeconds,
  });

const verifyAccessToken = (token) =>
  jwt.verify(token, cfg.accessTokenSecret, { algorithms: ["HS256"] });

// ───────────── refresh token ─────────────
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const findRefreshTokenRecord = (rawToken) =>
  prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });

async function issueRefreshToken(db, userId, familyId = crypto.randomUUID()) {
  const token = crypto.randomBytes(40).toString("hex");
  await db.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      familyId,
      userId,
      expiresAt: new Date(Date.now() + cfg.refreshTokenTtlMs),
    },
  });
  return { token, familyId };
}

const revokeFamily = (familyId) =>
  prisma.refreshToken.updateMany({ where: { familyId }, data: { revoked: true } });

// Call inside the same transaction as the change that requires it (password reset,
// deactivate, delete) so the user is signed out everywhere or nowhere.
const revokeAllForUser = (db, userId) =>
  db.refreshToken.updateMany({ where: { userId, revoked: false }, data: { revoked: true } });

// Ends the token family the raw token belongs to. Unknown tokens are ignored.
async function revokeFamilyByRefreshToken(rawToken) {
  const record = await findRefreshTokenRecord(rawToken);
  if (record) await revokeFamily(record.familyId);
}

// Atomic "use once": only one of two simultaneous requests can flip revoked false -> true.
const claimRefreshToken = (recordId) =>
  prisma.refreshToken.updateMany({ where: { id: recordId, revoked: false }, data: { revoked: true } });

// Validates a refresh token and marks it used. Returns who it belonged to.
// Throws 401 REFRESH_TOKEN_INVALID for anything wrong.
async function consumeRefreshToken(rawToken) {
  const record = await findRefreshTokenRecord(rawToken);
  if (!record) throw refreshTokenInvalidError();

  // An already-used token is presented again: someone has a copy. Kill the token family.
  if (record.revoked) {
    await revokeFamily(record.familyId);
    throw refreshTokenInvalidError();
  }
  if (record.expiresAt <= new Date()) throw refreshTokenInvalidError();

  const claimed = await claimRefreshToken(record.id);
  if (claimed.count !== 1) {
    await revokeFamily(record.familyId);
    throw refreshTokenInvalidError();
  }
  return { userId: record.userId, familyId: record.familyId };
}

// Expired rows are useless (they fail the expiry check anyway); delete them.
const cleanupExpiredRefreshTokens = () =>
  prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });

module.exports = {
  generateAccessToken,
  verifyAccessToken,
  issueRefreshToken,
  consumeRefreshToken,
  revokeFamily,
  revokeAllForUser,
  revokeFamilyByRefreshToken,
  cleanupExpiredRefreshTokens,
};
