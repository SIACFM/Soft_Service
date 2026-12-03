const authenticationService = require("../services/authenticationService");
const { readRefreshCookie, setRefreshCookie, clearRefreshCookie } = require("../utils/refreshCookieUtils");

async function login(req, res) {
  const { email, password } = req.valid.body;
  const { session, refreshToken } = await authenticationService.login(email, password);
  setRefreshCookie(res, refreshToken);
  res.json(session);
}

// Trades the refresh cookie for a new access token AND a new refresh cookie.
async function refresh(req, res) {
  try {
    const { session, refreshToken } = await authenticationService.refresh(readRefreshCookie(req));
    setRefreshCookie(res, refreshToken);
    res.json(session);
  } catch (err) {
    if (err.status === 401) clearRefreshCookie(res); // a dead cookie is useless; drop it
    throw err;
  }
}

// Needs no access token: an expired one must still be able to log out.
async function logout(req, res) {
  await authenticationService.logout(readRefreshCookie(req));
  clearRefreshCookie(res); // even if the token was already revoked or expired
  res.status(204).end();
}

// The front end calls this on page load (after /refresh) to know who is signed in.
async function getCurrentUser(req, res) {
  res.json(await authenticationService.getCurrentUser(req.user.id));
}

module.exports = { login, refresh, logout, getCurrentUser };
