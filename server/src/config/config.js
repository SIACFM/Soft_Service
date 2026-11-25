// One place that reads environment variables, so a missing secret fails at startup
// (loudly) instead of at the first login (confusingly).
require("dotenv").config();

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error(
    "JWT_SECRET is missing or too short (32+ characters). Add it to server/.env — see .env.example"
  );
}

module.exports = {
  port: Number(process.env.PORT) || 5000,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  // Comma-separated list of allowed browser origins (the React app).
  clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim()),
  maxFailedAttempts: 5, // SRS: lock the account after 5 wrong passwords
};
