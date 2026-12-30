const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { clientOrigins } = require("./config/config");
const healthRoutes = require("./routes/healthRouter");
const authRoutes = require("./routes/authenticationRouter");
const usersRoutes = require("./routes/userRouter");
const projectsRoutes = require("./routes/projectRouter");
const branchesRoutes = require("./routes/branchRouter");
const permissionsRoutes = require("./routes/permissionsRouter");
const auditRouter = require ("./routes/auditRouter")
const { notFound, errorHandler } = require("./middleware/errorHandlerMiddleware");
const path = require("path");
const app = express();

app.use(helmet());
app.use(cors({ origin: clientOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));


app.get('/', (req,res) => { res.send("HI!?") })
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/projects", projectsRoutes);
app.use("/api/branches", branchesRoutes);
app.use("/api/permissions", permissionsRoutes);
app.use("/api/audit", auditRouter)

app.use(notFound);
app.use(errorHandler);

module.exports = app;