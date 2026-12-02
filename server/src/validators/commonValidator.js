const { z } = require("zod");

const id = z.coerce.number({ error: "Invalid id" }).int().positive();
const idParams = z.object({ id });

module.exports = { id, idParams };