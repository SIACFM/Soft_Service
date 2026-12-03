// HTTP concern: the refresh token travels in an httpOnly cookie that JavaScript cannot read.
const cfg = require("../config/config");

const cookieOptions = () => ({
  httpOnly: true, // XSS cannot steal it
  secure: cfg.cookie.secure,
  sameSite: cfg.cookie.sameSite,
  path: cfg.refreshCookiePath, // sent only to /api/auth/*, not to every API call
});

// Returns undefined if the cookie is not present.
const readRefreshCookie = (req) => req.cookies?.[cfg.refreshCookieName];

const setRefreshCookie = (res, token) =>
  res.cookie(cfg.refreshCookieName, token, { ...cookieOptions(), maxAge: cfg.refreshTokenTtlMs });

// clearCookie only works if path/secure/sameSite match the ones used to set it.
const clearRefreshCookie = (res) => res.clearCookie(cfg.refreshCookieName, cookieOptions());

module.exports = { readRefreshCookie, setRefreshCookie, clearRefreshCookie };
