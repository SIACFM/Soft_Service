require("dotenv").config();

const isProduction = process.env.NODE_ENV === "production";

// Signs the 30-minute access token. Generate one with:
//   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
const accessTokenSecret = process.env.ACCESS_TOKEN_SECRET;
if (!accessTokenSecret || accessTokenSecret.length < 32) {
  throw new Error("ACCESS_TOKEN_SECRET is missing or shorter than 32 characters");
}

const sameSite = (process.env.COOKIE_SAMESITE || "strict").toLowerCase();
if (!["strict", "lax", "none"].includes(sameSite)) {
  throw new Error("COOKIE_SAMESITE must be strict, lax or none");
}

module.exports = {
  port: Number(process.env.PORT) || 5000,
  clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim()),

  // ── Two-token model ──
  accessTokenSecret,
  accessTokenTtlSeconds: 30 * 60, // access token: 30 minutes
  refreshTokenTtlMs: 7 * 24 * 60 * 60 * 1000, // refresh token: 1 week
  refreshCookieName: "refresh_token",
  refreshCookiePath: "/api/auth", // the browser sends the cookie ONLY to these routes
  cookie: {
    // Browsers drop "Secure" cookies on plain http. If the company server is http-only
    // (no TLS yet) set COOKIE_SECURE=false, otherwise login will appear to work and
    // the refresh will fail.
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : isProduction,
    sameSite,
  },

  maxFailedAttempts: 5,
};
