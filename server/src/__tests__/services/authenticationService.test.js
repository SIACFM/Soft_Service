jest.mock("../../config/database", () => ({
  prisma: { user: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() } },
}));
jest.mock("../../services/tokenService", () => ({
  generateAccessToken: jest.fn(),
  verifyAccessToken: jest.fn(),
  issueRefreshToken: jest.fn(),
  consumeRefreshToken: jest.fn(),
  revokeFamily: jest.fn(),
  revokeFamilyByRefreshToken: jest.fn(),
}));
jest.mock("../../utils/passwordUtils", () => ({ verifyPassword: jest.fn() }));

const { prisma } = require("../../config/database");
const { maxFailedAttempts, accessTokenTtlSeconds } = require("../../config/config");
const tokenService = require("../../services/tokenService");
const { verifyPassword } = require("../../utils/passwordUtils");
const authenticationService = require("../../services/authenticationService");
const { buildUser } = require("../helpers/factories");

const expectRejection = (promise, status, errorCode) =>
  expect(promise).rejects.toMatchObject({ status, errorCode });

describe("authenticationService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    tokenService.generateAccessToken.mockReturnValue("access.jwt");
    tokenService.issueRefreshToken.mockResolvedValue({ token: "raw-refresh", familyId: "family-1" });
  });

  describe("login", () => {
    const email = "gerges@example.com";
    const password = "Gerges@123";

    describe("with correct credentials", () => {
      it("returns the access-token response and refresh token separately", async () => {
        const user = buildUser();
        prisma.user.findFirst.mockResolvedValue(user);
        verifyPassword.mockResolvedValue(true);

        const result = await authenticationService.login(email, password);

        expect(result.refreshToken).toBe("raw-refresh");
        expect(result.authResponse).toMatchObject({
          accessToken: "access.jwt",
          tokenType: "Bearer",
          expiresIn: accessTokenTtlSeconds,
          user: { id: user.id, email: user.email },
        });
        expect(result.authResponse).not.toHaveProperty("refreshToken");
      });

      it("never puts the password hash in the access-token response", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser());
        verifyPassword.mockResolvedValue(true);

        const { authResponse } = await authenticationService.login(email, password);

        expect(JSON.stringify(authResponse)).not.toContain("stored-hash");
      });

      it("starts a new refresh-token family", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser({ id: 5 }));
        verifyPassword.mockResolvedValue(true);

        await authenticationService.login(email, password);

        expect(tokenService.issueRefreshToken).toHaveBeenCalledWith(prisma, 5, undefined);
      });

      it("finds the user by email ignoring case, among non-deleted users", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser());
        verifyPassword.mockResolvedValue(true);

        await authenticationService.login(email, password);

        expect(prisma.user.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ where: { email: { equals: email, mode: "insensitive" }, deletedAt: null } }),
        );
      });

      it("resets the failed-attempts counter when it was above zero", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser({ id: 5, failedAttempts: 3 }));
        verifyPassword.mockResolvedValue(true);

        await authenticationService.login(email, password);

        expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { failedAttempts: 0 } });
      });

      it("does not write to the database when the counter is already zero", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser({ failedAttempts: 0 }));
        verifyPassword.mockResolvedValue(true);

        await authenticationService.login(email, password);

        expect(prisma.user.update).not.toHaveBeenCalled();
      });
    });

    describe("with an unknown email", () => {
      beforeEach(() => {
        prisma.user.findFirst.mockResolvedValue(null);
        verifyPassword.mockResolvedValue(false);
      });

      it("answers INVALID_CREDENTIALS (401), the same as a wrong password", async () => {
        await expectRejection(authenticationService.login(email, password), 401, "INVALID_CREDENTIALS");
      });

      it("still verifies the password so the response time does not reveal the email is unknown", async () => {
        await authenticationService.login(email, password).catch(() => {});

        expect(verifyPassword).toHaveBeenCalledWith(password, undefined);
      });

      it("does not count an attempt (there is no account to lock)", async () => {
        await authenticationService.login(email, password).catch(() => {});

        expect(prisma.user.update).not.toHaveBeenCalled();
      });
    });

    describe("with a wrong password", () => {
      beforeEach(() => {
        verifyPassword.mockResolvedValue(false);
        prisma.user.findFirst.mockResolvedValue(buildUser({ id: 5 }));
      });

      it("counts the attempt inside the database", async () => {
        prisma.user.update.mockResolvedValue({ failedAttempts: 1 });

        await authenticationService.login(email, password).catch(() => {});

        expect(prisma.user.update).toHaveBeenCalledWith({
          where: { id: 5 },
          data: { failedAttempts: { increment: 1 } },
          select: { failedAttempts: true },
        });
      });

      it("tells the user how many attempts are left", async () => {
        prisma.user.update.mockResolvedValue({ failedAttempts: 2 });

        await expect(authenticationService.login(email, password)).rejects.toMatchObject({
          status: 401,
          errorCode: "INVALID_CREDENTIALS",
          details: { attemptsLeft: maxFailedAttempts - 2 },
        });
        expect(prisma.user.updateMany).not.toHaveBeenCalled();
      });

      it("warns that one attempt is left on the second-to-last failure", async () => {
        prisma.user.update.mockResolvedValue({ failedAttempts: maxFailedAttempts - 1 });

        await expect(authenticationService.login(email, password)).rejects.toMatchObject({
          details: { attemptsLeft: 1 },
        });
      });

      it("locks the account and answers ACCOUNT_LOCKED (403) on the last allowed attempt", async () => {
        prisma.user.update.mockResolvedValue({ failedAttempts: maxFailedAttempts });

        await expectRejection(authenticationService.login(email, password), 403, "ACCOUNT_LOCKED");

        expect(prisma.user.updateMany).toHaveBeenCalledWith({
          where: { id: 5, lockedAt: null },
          data: { lockedAt: expect.any(Date) },
        });
      });

      it("never reports a negative number of attempts left", async () => {
        prisma.user.update.mockResolvedValue({ failedAttempts: maxFailedAttempts + 3 });

        await expectRejection(authenticationService.login(email, password), 403, "ACCOUNT_LOCKED");
      });

      it("does not issue tokens", async () => {
        prisma.user.update.mockResolvedValue({ failedAttempts: 1 });

        await authenticationService.login(email, password).catch(() => {});

        expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
      });
    });

    describe("with a correct password but an account that may not sign in", () => {
      beforeEach(() => {
        verifyPassword.mockResolvedValue(true);
      });

      it("refuses a locked account with ACCOUNT_LOCKED (403)", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser({ lockedAt: new Date() }));

        await expectRejection(authenticationService.login(email, password), 403, "ACCOUNT_LOCKED");
        expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
      });

      it("refuses a deactivated account with ACCOUNT_DEACTIVATED (403)", async () => {
        prisma.user.findFirst.mockResolvedValue(buildUser({ isActive: false }));

        await expectRejection(authenticationService.login(email, password), 403, "ACCOUNT_DEACTIVATED");
        expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
      });
    });
  });

  describe("refresh", () => {
    it.each([undefined, null, ""])("rejects a missing refresh token (%p) with REFRESH_TOKEN_INVALID", async (missing) => {
      await expectRejection(authenticationService.refresh(missing), 401, "REFRESH_TOKEN_INVALID");

      expect(tokenService.consumeRefreshToken).not.toHaveBeenCalled();
    });

    it("lets the token service errors through", async () => {
      const failure = Object.assign(new Error("expired"), { status: 401, errorCode: "REFRESH_TOKEN_INVALID" });
      tokenService.consumeRefreshToken.mockRejectedValue(failure);

      await expect(authenticationService.refresh("raw")).rejects.toBe(failure);
    });

    it("continues the same refresh-token family with a new refresh token", async () => {
      const user = buildUser({ id: 5 });
      tokenService.consumeRefreshToken.mockResolvedValue({ userId: 5, familyId: "family-1" });
      prisma.user.findFirst.mockResolvedValue(user);

      const result = await authenticationService.refresh("raw");

      expect(tokenService.issueRefreshToken).toHaveBeenCalledWith(prisma, 5, "family-1");
      expect(result).toMatchObject({ refreshToken: "raw-refresh", authResponse: { accessToken: "access.jwt" } });
    });

    it.each([
      ["no longer exists", null],
      ["was deactivated", buildUser({ isActive: false })],
      ["is locked", buildUser({ lockedAt: new Date() })],
    ])("revokes the refresh-token family and answers REFRESH_TOKEN_INVALID when the user %s", async (_label, user) => {
      tokenService.consumeRefreshToken.mockResolvedValue({ userId: 5, familyId: "family-1" });
      prisma.user.findFirst.mockResolvedValue(user);

      await expectRejection(authenticationService.refresh("raw"), 401, "REFRESH_TOKEN_INVALID");

      expect(tokenService.revokeFamily).toHaveBeenCalledWith("family-1");
      expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
    });
  });

  describe("logout", () => {
    it("revokes the refresh-token family for the supplied token", async () => {
      await authenticationService.logout("raw");

      expect(tokenService.revokeFamilyByRefreshToken).toHaveBeenCalledWith("raw");
    });

    it.each([undefined, null, ""])("does nothing when there is no token (%p)", async (missing) => {
      await authenticationService.logout(missing);

      expect(tokenService.revokeFamilyByRefreshToken).not.toHaveBeenCalled();
    });
  });

  describe("getCurrentUser", () => {
    it("returns the serialized user without secrets", async () => {
      prisma.user.findUnique.mockResolvedValue(buildUser({ id: 5 }));

      const result = await authenticationService.getCurrentUser(5);

      expect(result).toMatchObject({ id: 5, email: "gerges@example.com" });
      expect(result).not.toHaveProperty("passwordHash");
    });
  });

  describe("authenticateAccessToken", () => {
    const verifiedAs = (sub) => tokenService.verifyAccessToken.mockReturnValue({ sub });

    it("answers ACCESS_TOKEN_EXPIRED (401) for an expired token, so the front end can refresh", async () => {
      tokenService.verifyAccessToken.mockImplementation(() => {
        throw Object.assign(new Error("jwt expired"), { name: "TokenExpiredError" });
      });

      await expectRejection(authenticationService.authenticateAccessToken("t"), 401, "ACCESS_TOKEN_EXPIRED");
    });

    it("answers ACCESS_TOKEN_INVALID (401) for a bad token", async () => {
      tokenService.verifyAccessToken.mockImplementation(() => {
        throw Object.assign(new Error("invalid signature"), { name: "JsonWebTokenError" });
      });

      await expectRejection(authenticationService.authenticateAccessToken("t"), 401, "ACCESS_TOKEN_INVALID");
    });

    it.each(["abc", "1.5", undefined])("answers ACCESS_TOKEN_INVALID when the subject is %p", async (sub) => {
      verifiedAs(sub);

      await expectRejection(authenticationService.authenticateAccessToken("t"), 401, "ACCESS_TOKEN_INVALID");
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it.each([
      ["no longer exists or was deleted", null],
      ["was deactivated", buildUser({ isActive: false, permissions: [] })],
      ["is locked", buildUser({ lockedAt: new Date(), permissions: [] })],
    ])("answers REFRESH_TOKEN_INVALID when the user %s", async (_label, user) => {
      verifiedAs("5");
      prisma.user.findFirst.mockResolvedValue(user);

      await expectRejection(authenticationService.authenticateAccessToken("t"), 401, "REFRESH_TOKEN_INVALID");
    });

    it("returns the request user with permissions as a Set and without any secret", async () => {
      verifiedAs("5");
      prisma.user.findFirst.mockResolvedValue(
        buildUser({
          id: 5,
          phone: "0100",
          permissions: [{ permissionCode: "page.audit" }, { permissionCode: "page.history" }],
        }),
      );

      const requestUser = await authenticationService.authenticateAccessToken("t");

      expect(requestUser).toEqual({
        id: 5,
        name: "Gerges Rezk",
        email: "gerges@example.com",
        phone: "0100",
        role: "user",
        isActive: true,
        permissions: new Set(["page.audit", "page.history"]),
      });
    });

    it("loads the user among non-deleted users", async () => {
      verifiedAs("5");
      prisma.user.findFirst.mockResolvedValue(buildUser({ id: 5 }));

      await authenticationService.authenticateAccessToken("t");

      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 5, deletedAt: null } }),
      );
    });
  });
});
