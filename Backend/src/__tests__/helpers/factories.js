// Builders for the plain objects the code under test receives from Prisma.
// Every builder accepts overrides, so a test only states the field it cares about.

const buildUser = (overrides = {}) => ({
  id: 1,
  name: "Gerges Rezk",
  email: "gerges@example.com",
  phone: null,
  passwordHash: "stored-hash",
  role: "user",
  isActive: true,
  failedAttempts: 0,
  lockedAt: null,
  deletedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  projects: [],
  permissions: [],
  ...overrides,
});

const buildAdmin = (overrides = {}) => buildUser({ 
  id: 99, 
  name: "Admin", 
  email: "admin@example.com", 
  role: "admin", 
  ...overrides 
});

const buildProject = (overrides = {}) => ({
  id: 10,
  name: "SIACFM",
  type: "FM",
  location: "Giza",
  targetScore: 24,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  deletedAt: null,
  services: [],
  ...overrides,
});

// The `actor` is the signed-in user attached to req.user.
const buildActor = (overrides = {}) => ({ 
    id: 99, 
    name: "AdminGerges", 
    role: "admin", 
    ...overrides 
});

module.exports = { buildUser, buildAdmin, buildProject, buildActor };
