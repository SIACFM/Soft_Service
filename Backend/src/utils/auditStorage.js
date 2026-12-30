const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR ?? 'uploads');
const TEMP_DIR = path.join(UPLOAD_ROOT, 'tmp');

const toAbsolutePath = (relativePath) => path.join(UPLOAD_ROOT, relativePath);

async function createAuditFolder(projectId) {
  const folder = path.join('projects', String(projectId), randomUUID());
  await fs.mkdir(toAbsolutePath(folder), { recursive: true });
  return folder;
}

// Returns a Map of questionId -> image rows.
async function moveImages(files, folder) {
  const images = new Map();

  for (const file of files) {
    const relativePath = path.join(folder, `${randomUUID()}.${file.extension}`);
    await fs.rename(file.path, toAbsolutePath(relativePath));

    const rows = images.get(file.questionId) ?? [];
    rows.push({
      storage_key: relativePath,
      original_name: file.originalname,
      mime_type: file.detectedMime,
      size_bytes: file.size,
    });
    images.set(file.questionId, rows);
  }

  return images;
}

const removeFolder = (folder) => fs.rm(toAbsolutePath(folder), { recursive: true, force: true });

const removeTempFiles = (files) =>
  Promise.all(files.map((file) => fs.rm(file.path, { force: true })));

module.exports = {
  TEMP_DIR,
  toAbsolutePath,
  createAuditFolder,
  moveImages,
  removeFolder,
  removeTempFiles,
};