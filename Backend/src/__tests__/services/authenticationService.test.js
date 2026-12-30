jest.mock("../../config/database", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));

jest.mock("../../config/config", () => ({
  accessTokenTtlSeconds: 1800,
  maxFailedAttempts: 5,
}));

jest.mock("../../services/tokenService", () => ({
  generateAccessToken: jest.fn(),
  issueRefreshToken: jest.fn(),
  verifyAccessToken: jest.fn(),
  consumeRefreshToken: jest.fn(),
  revokeFamily: jest.fn(),
  revokeFamilyByRefreshToken: jest.fn(),
}));

jest.mock("../../utils/passwordUtils", () => ({
  verifyPassword: jest.fn(),
}));

jest.mock("../../utils/serializersUtils", () => ({
  serializeUser: jest.fn(),
}));

const { prisma } = require("../../config/database");
const tokenService = require("../../services/tokenService");
const { verifyPassword } = require("../../utils/passwordUtils");
const { serializeUser } = require("../../utils/serializersUtils");
const { USER_INCLUDE } = require("../../utils/prismaIncludesUtils");
const authService = require("../../services/authenticationService");

const userRecord = (overrides = {}) => ({
  id: 1,
  name: "Test User",
  email: "user@example.com",
  phone: "012345678901",
  role: "user",
  isActive: true,
  password_hash: "stored-hash",
  failed_attempts: 0,
  locked_at: null,
  deleted_at: null,
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  projects: [],
  permissions: [],
  ...overrides,
});

const expectedSession = {
  accessTokenResponse: {
    accessToken: "access-token",
    tokenType: "Bearer",
    expiresIn: 1800,
    user: { id: 1, name: "Test User" },
  },
  refreshToken: "refresh-token",
};

function givenValidLoginUser(overrides = {}, passwordMatches = true) {
  prisma.user.findUnique.mockResolvedValue(userRecord(overrides));
  verifyPassword.mockResolvedValue(passwordMatches);
}

beforeEach(() => {
  jest.resetAllMocks();

  tokenService.generateAccessToken.mockReturnValue("access-token");
  tokenService.issueRefreshToken.mockResolvedValue({
    token: "refresh-token",
    familyId: "family-1",
  });
  serializeUser.mockReturnValue({ id: 1, name: "Test User" });
});

describe("authenticationService.login", () => {
  const login = () => authService.login("user@example.com", "Password1!");

  it("returns an access token and refresh token for valid credentials", async () => {
    givenValidLoginUser();

    await expect(login()).resolves.toEqual(expectedSession);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: "user@example.com", deleted_at: null },
      include: USER_INCLUDE,
    });
    expect(verifyPassword).toHaveBeenCalledWith(
      "Password1!",
      "stored-hash",
    );
    expect(tokenService.generateAccessToken).toHaveBeenCalledWith(1);
    expect(tokenService.issueRefreshToken).toHaveBeenCalledWith(
      prisma,
      1,
      undefined,
    );
  });

  it("resets failed attempts after a successful login", async () => {
    givenValidLoginUser({ failed_attempts: 3 });

    await login();

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { failed_attempts: 0 },
    });
  });

  it("rejects an unknown email without checking a password", async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(login()).rejects.toMatchObject({
      status: 401,
      errorCode: "INVALID_CREDENTIALS",
    });

    expect(verifyPassword).not.toHaveBeenCalled();
    expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
  });

  it("increments failed attempts and reports how many remain", async () => {
    givenValidLoginUser({}, false);
    prisma.user.update.mockResolvedValue({ failed_attempts: 2 });

    await expect(login()).rejects.toMatchObject({
      status: 401,
      errorCode: "INVALID_CREDENTIALS",
      details: { attemptsLeft: 3 },
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { failed_attempts: { increment: 1 } },
      select: { failed_attempts: true },
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
  });

  it("locks the account when the failed-attempt limit is reached", async () => {
    givenValidLoginUser({}, false);
    prisma.user.update.mockResolvedValue({ failed_attempts: 5 });

    await expect(login()).rejects.toMatchObject({
      status: 403,
      errorCode: "ACCOUNT_LOCKED",
    });

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 1, locked_at: null },
      data: { locked_at: expect.any(Date) },
    });
    expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
  });

  it("rejects a locked account when the password is correct", async () => {
    givenValidLoginUser({ locked_at: new Date() });

    await expect(login()).rejects.toMatchObject({
      status: 403,
      errorCode: "ACCOUNT_LOCKED",
    });

    expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
  });

  it("rejects a deactivated account when the password is correct", async () => {
    givenValidLoginUser({ isActive: false });

    await expect(login()).rejects.toMatchObject({
      status: 403,
      errorCode: "ACCOUNT_DEACTIVATED",
    });

    expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
  });
});

describe("authenticationService.refresh", () => {
  beforeEach(() => {
    tokenService.consumeRefreshToken.mockResolvedValue({
      userId: 1,
      familyId: "family-1",
    });
  });

  it("rotates the refresh token within the same family", async () => {
    prisma.user.findUnique.mockResolvedValue(userRecord());

    await expect(authService.refresh("old-refresh-token")).resolves.toEqual(
      expectedSession,
    );

    expect(tokenService.consumeRefreshToken).toHaveBeenCalledWith(
      "old-refresh-token",
    );
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 1, deleted_at: null },
    });
    expect(tokenService.issueRefreshToken).toHaveBeenCalledWith(
      prisma,
      1,
      "family-1",
    );
  });

  it.each([undefined, null, ""])(
    "rejects a missing refresh token (%p)",
    async (rawToken) => {
      await expect(authService.refresh(rawToken)).rejects.toMatchObject({
        status: 401,
        errorCode: "REFRESH_TOKEN_INVALID",
      });

      expect(tokenService.consumeRefreshToken).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["missing", null],
    ["deactivated", userRecord({ isActive: false })],
    ["locked", userRecord({ locked_at: new Date() })],
  ])("revokes the token family when the user is %s", async (_label, user) => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(authService.refresh("old-refresh-token")).rejects.toMatchObject({
      status: 401,
      errorCode: "REFRESH_TOKEN_INVALID",
    });

    expect(tokenService.revokeFamily).toHaveBeenCalledWith("family-1");
    expect(tokenService.issueRefreshToken).not.toHaveBeenCalled();
  });
});

describe("authenticationService.logout", () => {
  it("revokes the refresh token family when a token is supplied", async () => {
    await authService.logout("refresh-token");

    expect(tokenService.revokeFamilyByRefreshToken).toHaveBeenCalledWith(
      "refresh-token",
    );
  });

  it("does nothing when no refresh token is supplied", async () => {
    await authService.logout(undefined);

    expect(tokenService.revokeFamilyByRefreshToken).not.toHaveBeenCalled();
  });
});

describe("authenticationService.getCurrentUser", () => {
  it("loads and serializes the requested user", async () => {
    const user = userRecord();
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(authService.getCurrentUser(1)).resolves.toEqual({
      id: 1,
      name: "Test User",
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      include: USER_INCLUDE,
    });
    expect(serializeUser).toHaveBeenCalledWith(user);
  });
});

describe("authenticationService.authenticateAccessToken", () => {
  const authenticate = () => authService.authenticateAccessToken("access-token");

  beforeEach(() => {
    tokenService.verifyAccessToken.mockReturnValue({ sub: "1" });
  });

  it("returns the request user with a Set of permission codes", async () => {
    prisma.user.findFirst.mockResolvedValue(
      userRecord({
        permissions: [
          { permission_code: "action.submit_audit" },
          { permission_code: "page.audit" },
        ],
      }),
    );

    await expect(authenticate()).resolves.toEqual({
      id: 1,
      name: "Test User",
      email: "user@example.com",
      phone: "012345678901",
      role: "user",
      isActive: true,
      permissions: new Set(["action.submit_audit", "page.audit"]),
    });

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { id: 1, deleted_at: null },
      include: {
        permissions: { select: { permission_code: true } },
      },
    });
  });

  it("maps an expired JWT to ACCESS_TOKEN_EXPIRED", async () => {
    tokenService.verifyAccessToken.mockImplementation(() => {
      throw Object.assign(new Error("expired"), {
        name: "TokenExpiredError",
      });
    });

    await expect(authenticate()).rejects.toMatchObject({
      status: 401,
      errorCode: "ACCESS_TOKEN_EXPIRED",
    });
  });

  it("maps another JWT verification error to ACCESS_TOKEN_INVALID", async () => {
    tokenService.verifyAccessToken.mockImplementation(() => {
      throw Object.assign(new Error("invalid"), {
        name: "JsonWebTokenError",
      });
    });

    await expect(authenticate()).rejects.toMatchObject({
      status: 401,
      errorCode: "ACCESS_TOKEN_INVALID",
    });
  });

  it.each(["not-a-number", "1.5", undefined])(
    "rejects an invalid subject claim (%p)",
    async (sub) => {
      tokenService.verifyAccessToken.mockReturnValue({ sub });

      await expect(authenticate()).rejects.toMatchObject({
        status: 401,
        errorCode: "ACCESS_TOKEN_INVALID",
      });

      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing user", async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(authenticate()).rejects.toMatchObject({
      status: 401,
      errorCode: "ACCESS_TOKEN_INVALID",
    });
  });

  it("rejects a locked user", async () => {
    prisma.user.findFirst.mockResolvedValue(
      userRecord({ locked_at: new Date() }),
    );

    await expect(authenticate()).rejects.toMatchObject({
      status: 403,
      errorCode: "ACCOUNT_LOCKED",
    });
  });

  it("rejects a deactivated user", async () => {
    prisma.user.findFirst.mockResolvedValue(
      userRecord({ isActive: false }),
    );

    await expect(authenticate()).rejects.toMatchObject({
      status: 403,
      errorCode: "ACCOUNT_DEACTIVATED",
    });
  });
});