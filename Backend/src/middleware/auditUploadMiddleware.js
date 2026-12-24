const fs = require('node:fs');
const multer = require('multer');

const { TEMP_DIR } = require('../utils/auditStorage');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 250;

fs.mkdirSync(TEMP_DIR, { recursive: true });

const upload = multer({
  dest: TEMP_DIR,
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES, fields: 1 },
});

module.exports = upload.any();