const bcrypt = require("bcryptjs");
const BCRYPT_COST = 12;
// SRS: 8+ characters with letters, numbers and a special character.
// bcrypt only reads the first 72 BYTES (not characters; an Arabic letter is 2 bytes),
// so the limit is measured in bytes. Anything longer would be silently truncated.
const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const PASSWORD_RULE_MESSAGE =
  "Password must be at least 8 characters with letters, numbers and special characters.";
  
function isStrongPassword(password) {
  return (
    typeof password === "string" &&
    Buffer.byteLength(password, "utf8") <= 72 &&
    PASSWORD_RE.test(password)
  );
}

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST);

// A real hash that matches nothing. Used when the email doesn't exist so that
// "unknown email" and "wrong password" take the same time (no account probing).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash || DUMMY_HASH).then((ok) => ok && Boolean(hash));
}

module.exports = { isStrongPassword, PASSWORD_RULE_MESSAGE, hashPassword, verifyPassword };
