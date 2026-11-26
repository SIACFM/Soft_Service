const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { clientOrigins } = require("./config/config");
const healthRoutes = require("./routes/healthRouter");
const authRoutes = require("./routes/authenticationRouter");
const usersRoutes = require("./routes/userRouter");
//const projectsRoutes = require("./routes/projectsRouter");
//const permissionsRoutes = require("./routes/permissionsRouter");
const { notFound, errorHandler } = require("./middleware/errorHandler mw");

const app = express();

app.use(helmet());
// credentials:true lets the browser send/receive the refresh cookie cross-origin
// (React on :5173 -> API on :5000). It requires an exact origin list, never "*".
app.use(cors({ origin: clientOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
//app.use("/api/projects", projectsRoutes);
//app.use("/api/permissions", permissionsRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
