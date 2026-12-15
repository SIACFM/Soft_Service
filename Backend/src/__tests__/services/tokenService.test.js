jest.mock("../../config/database", () => ({
  prisma: {
    refreshToken: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { prisma } = require("../../config/database");
const cfg = require("../../config/config");
const tokenService = require("../../services/tokenService");

const sha256 = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

const MINUTE_MS = 60 * 1000;

describe("tokenService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe("access token", () => {
    it("creates a JWT with the user ID as a string subject", () => {
      const token = tokenService.generateAccessToken(42);

      expect(tokenService.verifyAccessToken(token).sub).toBe("42");
    });

    it("uses the configured access-token lifetime", () => {
      const payload = jwt.decode(tokenService.generateAccessToken(1));

      expect(payload.exp - payload.iat).toBe(cfg.accessTokenTtlSeconds);
      expect(cfg.accessTokenTtlSeconds).toBe(30 * 60);
    });

    it("rejects a token signed with another secret", () => {
      const forged = jwt.sign(
        { sub: "1" },
        "another-secret-another-secret-another-secret"
      );

      expect(() => tokenService.verifyAccessToken(forged)).toThrow(
        /invalid signature/i
      );
    });

    it("rejects an expired token", () => {
      const expired = jwt.sign({ sub: "1" }, cfg.accessTokenSecret, {
        expiresIn: -10,
      });

      expect(() => tokenService.verifyAccessToken(expired)).toThrow(
        expect.objectContaining({ name: "TokenExpiredError" })
      );
    });

    it("rejects a token signed with an algorithm other than HS256", () => {
      const wrongAlgorithm = jwt.sign({ sub: "1" }, cfg.accessTokenSecret, {
        algorithm: "HS512",
      });

      expect(() => tokenService.verifyAccessToken(wrongAlgorithm)).toThrow(
        /invalid algorithm/i
      );
    });

    it("rejects a value that is not a JWT", () => {
      expect(() => tokenService.verifyAccessToken("garbage")).toThrow(
        expect.objectContaining({ name: "JsonWebTokenError" })
      );
    });
  });

  describe("issueRefreshToken", () => {
    let db;

    beforeEach(() => {
      db = {
        refreshToken: {
          create: jest.fn().mockResolvedValue(undefined),
        },
      };
    });

    const storedRecord = () => db.refreshToken.create.mock.calls[0][0].data;

    it("returns the raw token and stores only its SHA-256 hash", async () => {
      const { token } = await tokenService.issueRefreshToken(db, 7);

      expect(storedRecord().tokenHash).toBe(sha256(token));
      expect(JSON.stringify(storedRecord())).not.toContain(token);
    });

    it("generates a different random token each time", async () => {
      const first = await tokenService.issueRefreshToken(db, 7);
      const second = await tokenService.issueRefreshToken(db, 7);

      expect(first.token).not.toBe(second.token);
      expect(first.token).toHaveLength(80);
    });

    it("starts a new token family when none is supplied", async () => {
      const { familyId } = await tokenService.issueRefreshToken(db, 7);

      expect(familyId).toMatch(/^[0-9a-f-]{36}$/);
      expect(storedRecord().family_id).toBe(familyId);
    });

    it("continues the supplied token family", async () => {
      const { familyId } = await tokenService.issueRefreshToken(
        db,
        7,
        "existing-family"
      );

      expect(familyId).toBe("existing-family");
      expect(storedRecord()).toMatchObject({
        family_id: "existing-family",
        user_id: 7,
      });
    });

    it("sets expiry one configured lifetime from now", async () => {
      const before = Date.now();

      await tokenService.issueRefreshToken(db, 7);

      const after = Date.now();
      const expiresAt = storedRecord().expires_at.getTime();

      expect(expiresAt).toBeGreaterThanOrEqual(
        before + cfg.refreshTokenTtlMs
      );
      expect(expiresAt).toBeLessThanOrEqual(
        after + cfg.refreshTokenTtlMs
      );
      expect(cfg.refreshTokenTtlMs).toBe(7 * 24 * 60 * MINUTE_MS);
    });

    it("works with a transaction client", async () => {
      const tx = {
        refreshToken: {
          create: jest.fn().mockResolvedValue(undefined),
        },
      };

      await tokenService.issueRefreshToken(tx, 7);

      expect(tx.refreshToken.create).toHaveBeenCalledTimes(1);
    });
  });

  describe("consumeRefreshToken", () => {
    const rawToken = "raw-refresh-token";

    const validRecord = () => ({
      id: 5,
      user_id: 7,
      family_id: "family-1",
      revoked: false,
      expires_at: new Date(Date.now() + MINUTE_MS),
    });

    it("looks up the token by hash, not by the raw value", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await tokenService.consumeRefreshToken(rawToken).catch(() => {});

      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: sha256(rawToken) },
      });
    });

    it("rejects an unknown token", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        tokenService.consumeRefreshToken(rawToken)
      ).rejects.toMatchObject({
        status: 401,
        errorCode: "REFRESH_TOKEN_INVALID",
      });

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it("revokes the token family if a used token is presented again", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        ...validRecord(),
        revoked: true,
      });

      await expect(
        tokenService.consumeRefreshToken(rawToken)
      ).rejects.toMatchObject({
        errorCode: "REFRESH_TOKEN_INVALID",
      });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { family_id: "family-1" },
        data: { revoked: true },
      });
    });

    it("rejects an expired token without revoking the family", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        ...validRecord(),
        expires_at: new Date(Date.now() - 1),
      });

      await expect(
        tokenService.consumeRefreshToken(rawToken)
      ).rejects.toMatchObject({
        errorCode: "REFRESH_TOKEN_INVALID",
      });

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it("claims a valid token and returns its user and family", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(validRecord());
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        tokenService.consumeRefreshToken(rawToken)
      ).resolves.toEqual({
        userId: 7,
        familyId: "family-1",
      });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 5, revoked: false },
        data: { revoked: true },
      });
    });

    it("revokes the family if another request already claimed the token", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(validRecord());
      prisma.refreshToken.updateMany
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 3 });

      await expect(
        tokenService.consumeRefreshToken(rawToken)
      ).rejects.toMatchObject({
        errorCode: "REFRESH_TOKEN_INVALID",
      });

      expect(prisma.refreshToken.updateMany).toHaveBeenLastCalledWith({
        where: { family_id: "family-1" },
        data: { revoked: true },
      });
    });
  });

  describe("revokeFamily", () => {
    it("revokes every token in the family", async () => {
      await tokenService.revokeFamily("family-1");

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { family_id: "family-1" },
        data: { revoked: true },
      });
    });
  });

  describe("revokeAllForUser", () => {
    it("revokes active tokens for a user through the supplied client", async () => {
      const tx = {
        refreshToken: {
          updateMany: jest.fn(),
        },
      };

      await tokenService.revokeAllForUser(tx, 7);

      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { user_id: 7, revoked: false },
        data: { revoked: true },
      });

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("revokeFamilyByRefreshToken", () => {
    it("revokes the family belonging to the supplied token", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        family_id: "family-1",
      });

      await tokenService.revokeFamilyByRefreshToken("raw");

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { family_id: "family-1" },
        data: { revoked: true },
      });
    });

    it("does nothing when the token is unknown", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        tokenService.revokeFamilyByRefreshToken("raw")
      ).resolves.toBeUndefined();

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("cleanupExpiredRefreshTokens", () => {
    it("deletes tokens whose expiry is in the past", async () => {
      await tokenService.cleanupExpiredRefreshTokens();

      const { where } = prisma.refreshToken.deleteMany.mock.calls[0][0];

      expect(where.expires_at.lt).toBeInstanceOf(Date);
      expect(where.expires_at.lt.getTime()).toBeLessThanOrEqual(Date.now());
    });
  });
});