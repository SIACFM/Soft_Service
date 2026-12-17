const {
  refreshTokenTtlMs,
  refreshCookieName,
  refreshCookiePath,
  cookie,
} = require("../config/config");

const baseCookieOptions = {
  httpOnly: true,
  secure: cookie.secure,
  sameSite: cookie.sameSite,
  path: refreshCookiePath,
};

function setRefreshCookie(res, token) {
  res.cookie(refreshCookieName, token, { ...baseCookieOptions, maxAge: refreshTokenTtlMs });
}

function readRefreshCookie(req) {
  return req.cookies?.[refreshCookieName];
}

function clearRefreshCookie(res) {
  res.clearCookie(refreshCookieName, baseCookieOptions);
}

module.exports = { setRefreshCookie, readRefreshCookie, clearRefreshCookie };