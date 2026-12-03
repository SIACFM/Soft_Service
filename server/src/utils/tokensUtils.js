// Two-token model
//
//  ACCESS token   JWT, 30 min. Sent by the front end as "Authorization: Bearer <jwt>" and
//                 kept in memory only. Short life = a stolen one dies fast.
//  REFRESH token  random string, 1 week. Lives in an httpOnly cookie that JavaScript cannot
//                 read. Only its SHA-256 hash is stored, so a database leak cannot be
//                 replayed. It is single-use: every refresh swaps it for a new one
//                 ("rotation"); using an old one again means it was copied -> the whole
//                 login session (family) is revoked.

const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { prisma } = require("../config/database");
const cfg = require("../config/config");
const { httpError } = require("./httpErrorUtils");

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

// `db` is prisma or a transaction client.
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

const SESSION_ENDED = () =>
  httpError(401, "Session expired. Please sign in again.", undefined, "SESSION_EXPIRED");

// Validates a refresh token and marks it used. Returns who it belonged to.
// Throws 401 SESSION_EXPIRED for anything wrong.
async function consumeRefreshToken(rawToken) {
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!record) throw SESSION_ENDED();

  // An already-used token is being presented again: someone has a copy. Kill the session.
  if (record.revoked) {
    await revokeFamily(record.familyId);
    throw SESSION_ENDED();
  }
  if (record.expiresAt <= new Date()) throw SESSION_ENDED();

  // Atomic "use once": only one of two simultaneous requests can flip revoked false->true.
  const claimed = await prisma.refreshToken.updateMany({
    where: { id: record.id, revoked: false },
    data: { revoked: true },
  });
  if (claimed.count !== 1) {
    await revokeFamily(record.familyId);
    throw SESSION_ENDED();
  }
  return { userId: record.userId, familyId: record.familyId };
}

// Expired rows are useless (they fail the expiry check anyway); delete them.
const cleanupExpiredRefreshTokens = () =>
  prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });

// ───────────── cookie ─────────────

const cookieOptions = () => ({
  httpOnly: true, // JavaScript on the page cannot read it (XSS cannot steal it)
  secure: cfg.cookie.secure,
  sameSite: cfg.cookie.sameSite,
  path: cfg.refreshCookiePath, // sent only to /api/auth/*, not to every API call
});

const setRefreshCookie = (res, token) =>
  res.cookie(cfg.refreshCookieName, token, { ...cookieOptions(), maxAge: cfg.refreshTokenTtlMs });

// clearCookie only works if path/secure/sameSite match the ones used to set it.
const clearRefreshCookie = (res) => res.clearCookie(cfg.refreshCookieName, cookieOptions());

module.exports = {
  generateAccessToken,
  verifyAccessToken,
  issueRefreshToken,
  consumeRefreshToken,
  revokeFamily,
  revokeAllForUser,
  cleanupExpiredRefreshTokens,
  hashToken,
  setRefreshCookie,
  clearRefreshCookie,
};
