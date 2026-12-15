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

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const MINUTE_MS = 60 * 1000;

describe("tokenService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe("access token", () => {
    it("is a JWT whose subject is the user id as a string", () => {
      const token = tokenService.generateAccessToken(42);

      expect(tokenService.verifyAccessToken(token).sub).toBe("42");
    });

    it("expires after the configured lifetime (30 minutes)", () => {
      const payload = jwt.decode(tokenService.generateAccessToken(1));

      expect(payload.exp - payload.iat).toBe(cfg.accessTokenTtlSeconds);
      expect(cfg.accessTokenTtlSeconds).toBe(30 * 60);
    });

    it("is rejected when signed with another secret", () => {
      const forged = jwt.sign({ sub: "1" }, "another-secret-another-secret-another-secret");

      expect(() => tokenService.verifyAccessToken(forged)).toThrow(/invalid signature/);
    });

    it("is rejected when it has expired", () => {
      const expired = jwt.sign({ sub: "1" }, cfg.accessTokenSecret, { expiresIn: -10 });

      expect(() => tokenService.verifyAccessToken(expired)).toThrow(expect.objectContaining({ name: "TokenExpiredError" }));
    });

    it("is rejected when it uses an algorithm other than HS256", () => {
      const wrongAlgorithm = jwt.sign({ sub: "1" }, cfg.accessTokenSecret, { algorithm: "HS512" });

      expect(() => tokenService.verifyAccessToken(wrongAlgorithm)).toThrow(/invalid algorithm/);
    });

    it("is rejected when it is not a JWT at all", () => {
      expect(() => tokenService.verifyAccessToken("garbage")).toThrow(expect.objectContaining({ name: "JsonWebTokenError" }));
    });
  });

  describe("issueRefreshToken", () => {
    let db;

    beforeEach(() => {
      db = { refreshToken: { create: jest.fn().mockResolvedValue(undefined) } };
    });

    const storedRecord = () => db.refreshToken.create.mock.calls[0][0].data;

    it("returns the raw token but stores only its SHA-256 hash", async () => {
      const { token } = await tokenService.issueRefreshToken(db, 7);

      expect(storedRecord().tokenHash).toBe(sha256(token));
      expect(JSON.stringify(storedRecord())).not.toContain(token);
    });

    it("generates a different random token each time", async () => {
      const first = await tokenService.issueRefreshToken(db, 7);
      const second = await tokenService.issueRefreshToken(db, 7);

      expect(first.token).not.toBe(second.token);
      expect(first.token).toHaveLength(80); // 40 random bytes in hex
    });

    it("starts a new refresh-token family when none is given", async () => {
      const { familyId } = await tokenService.issueRefreshToken(db, 7);

      expect(familyId).toMatch(/^[0-9a-f-]{36}$/);
      expect(storedRecord().familyId).toBe(familyId);
    });

    it("continues the given refresh-token family", async () => {
      const { familyId } = await tokenService.issueRefreshToken(db, 7, "existing-family");

      expect(familyId).toBe("existing-family");
      expect(storedRecord()).toMatchObject({ familyId: "existing-family", userId: 7 });
    });

    it("expires one refresh-token lifetime from now (1 week)", async () => {
      const before = Date.now();
      await tokenService.issueRefreshToken(db, 7);
      const after = Date.now();

      const expiresAt = storedRecord().expiresAt.getTime();
      expect(expiresAt).toBeGreaterThanOrEqual(before + cfg.refreshTokenTtlMs);
      expect(expiresAt).toBeLessThanOrEqual(after + cfg.refreshTokenTtlMs);
      expect(cfg.refreshTokenTtlMs).toBe(7 * 24 * 60 * MINUTE_MS);
    });

    it("works with a transaction client as well as with prisma", async () => {
      const tx = { refreshToken: { create: jest.fn().mockResolvedValue(undefined) } };

      await tokenService.issueRefreshToken(tx, 7);

      expect(tx.refreshToken.create).toHaveBeenCalledTimes(1);
    });
  });

  describe("consumeRefreshToken", () => {
    const rawToken = "raw-refresh-token";
    const validRecord = () => ({
      id: 5,
      userId: 7,
      familyId: "family-1",
      revoked: false,
      expiresAt: new Date(Date.now() + MINUTE_MS),
    });

    it("looks the token up by its hash, never by the raw value", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await tokenService.consumeRefreshToken(rawToken).catch(() => {});

      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({ where: { tokenHash: sha256(rawToken) } });
    });

    it("rejects an unknown token with REFRESH_TOKEN_INVALID", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(tokenService.consumeRefreshToken(rawToken)).rejects.toMatchObject({
        status: 401,
        errorCode: "REFRESH_TOKEN_INVALID",
      });
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it("revokes the whole refresh-token family when a used token is presented again (token theft)", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({ ...validRecord(), revoked: true });

      await expect(tokenService.consumeRefreshToken(rawToken)).rejects.toMatchObject({ errorCode: "REFRESH_TOKEN_INVALID" });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: "family-1" },
        data: { revoked: true },
      });
    });

    it("rejects an expired token without revoking the family", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({ ...validRecord(), expiresAt: new Date(Date.now() - 1) });

      await expect(tokenService.consumeRefreshToken(rawToken)).rejects.toMatchObject({ errorCode: "REFRESH_TOKEN_INVALID" });

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it("marks a valid token as used and returns its owner and family", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(validRecord());
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      const result = await tokenService.consumeRefreshToken(rawToken);

      expect(result).toEqual({ userId: 7, familyId: "family-1" });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 5, revoked: false },
        data: { revoked: true },
      });
    });

    it("revokes the family when a parallel request already claimed the token", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(validRecord());
      prisma.refreshToken.updateMany
        .mockResolvedValueOnce({ count: 0 }) // the claim lost the race
        .mockResolvedValueOnce({ count: 3 }); // revokeFamily

      await expect(tokenService.consumeRefreshToken(rawToken)).rejects.toMatchObject({ errorCode: "REFRESH_TOKEN_INVALID" });

      expect(prisma.refreshToken.updateMany).toHaveBeenLastCalledWith({
        where: { familyId: "family-1" },
        data: { revoked: true },
      });
    });
  });

  describe("revokeFamily", () => {
    it("revokes every token in the refresh-token family", async () => {
      await tokenService.revokeFamily("family-1");

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: "family-1" },
        data: { revoked: true },
      });
    });
  });

  describe("revokeAllForUser", () => {
    it("revokes the still-active tokens of the user through the given client (so it can join a transaction)", async () => {
      const tx = { refreshToken: { updateMany: jest.fn() } };

      await tokenService.revokeAllForUser(tx, 7);

      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 7, revoked: false },
        data: { revoked: true },
      });
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("revokeFamilyByRefreshToken", () => {
    it("revokes the family the token belongs to", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({ familyId: "family-1" });

      await tokenService.revokeFamilyByRefreshToken("raw");

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: "family-1" },
        data: { revoked: true },
      });
    });

    it("ignores an unknown token", async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(tokenService.revokeFamilyByRefreshToken("raw")).resolves.toBeUndefined();

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("cleanupExpiredRefreshTokens", () => {
    it("deletes only the tokens whose expiry is in the past", async () => {
      await tokenService.cleanupExpiredRefreshTokens();

      const { where } = prisma.refreshToken.deleteMany.mock.calls[0][0];
      expect(where.expiresAt.lt).toBeInstanceOf(Date);
      expect(where.expiresAt.lt.getTime()).toBeLessThanOrEqual(Date.now());
    });
  });
});
