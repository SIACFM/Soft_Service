const authenticationService = require("../services/authenticationService");
const {
  setRefreshCookie,
  readRefreshCookie,
  clearRefreshCookie,
} = require("../utils/refreshCookieUtils");

async function login(req, res) {
  const { email, password } = req.valid.body;
  const { accessTokenResponse, refreshToken } = await authenticationService.login(email, password);
  setRefreshCookie(res, refreshToken);
  res.json(accessTokenResponse);
}

async function refresh(req, res) {
  try {
    const { accessTokenResponse, refreshToken } = await authenticationService.refresh(readRefreshCookie(req));
    setRefreshCookie(res, refreshToken);
    res.json(accessTokenResponse);
  } catch (err) {
    if (err.status === 401) clearRefreshCookie(res); 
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