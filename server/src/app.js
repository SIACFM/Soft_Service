const express = require("express");
const cors = require("cors");
const healthRoutes = require("./routes/health.routes");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/health", healthRoutes);
// Sprint 1 will add: /api/auth, /api/users, /api/projects ...

app.use(notFound);
app.use(errorHandler);

module.exports = app;