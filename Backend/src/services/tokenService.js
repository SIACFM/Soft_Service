const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { prisma } = require("../config/database");
const cfg = require("../config/config");
const {
  refreshTokenInvalidError,
} = require("../errors/authenticationServiceErrors");

const generateAccessToken = (userId) =>
  jwt.sign({ sub: String(userId) }, cfg.accessTokenSecret, {
    algorithm: "HS256",
    expiresIn: cfg.accessTokenTtlSeconds,
  });

const verifyAccessToken = (token) =>
  jwt.verify(token, cfg.accessTokenSecret, {
    algorithms: ["HS256"],
  });

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const findRefreshTokenRecord = (rawToken) =>
  prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
  });

async function issueRefreshToken(db, userId, familyId = crypto.randomUUID()) {
  const token = crypto.randomBytes(40).toString("hex");
  await db.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      family_id: familyId,
      user_id: userId,
      expires_at: new Date(Date.now() + cfg.refreshTokenTtlMs),
    },
  });
  return { token, familyId };
}

const revokeFamily = (familyId) =>
  prisma.refreshToken.updateMany({
    where: { family_id: familyId },
    data: { revoked: true },
  });

const revokeAllForUser = (db, userId) =>
  db.refreshToken.updateMany({
    where: { user_id: userId, revoked: false },
    data: { revoked: true },
  });

async function revokeFamilyByRefreshToken(rawToken) {
  const record = await findRefreshTokenRecord(rawToken);

  if (record) {
    await revokeFamily(record.family_id);
  }
}

const claimRefreshToken = (recordId) =>
  prisma.refreshToken.updateMany({
    where: { id: recordId, revoked: false },
    data: { revoked: true },
  });

async function consumeRefreshToken(rawToken) {
  const record = await findRefreshTokenRecord(rawToken);

  if (!record) {
    throw refreshTokenInvalidError();
  }

  if (record.revoked) {
    await revokeFamily(record.family_id);
    throw refreshTokenInvalidError();
  }

  if (record.expires_at <= new Date()) {
    throw refreshTokenInvalidError();
  }

  const claimed = await claimRefreshToken(record.id);

  if (claimed.count !== 1) {
    await revokeFamily(record.family_id);
    throw refreshTokenInvalidError();
  }

  return {
    userId: record.user_id,
    familyId: record.family_id,
  };
}

const cleanupExpiredRefreshTokens = () =>
  prisma.refreshToken.deleteMany({
    where: {
      expires_at: { lt: new Date() },
    },
  });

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