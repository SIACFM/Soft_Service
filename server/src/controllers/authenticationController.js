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

async function logout(req, res) {
  await authenticationService.logout(readRefreshCookie(req));
  clearRefreshCookie(res);
  res.status(204).end();
}

async function getCurrentUser(req, res) {
  const user = await authenticationService.getCurrentUser(req.user.id);
  res.json(user);
}

module.exports = { login, refresh, logout, getCurrentUser };
