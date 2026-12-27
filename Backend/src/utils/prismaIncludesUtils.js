const USER_INCLUDE = {
  projects: {
    include: {
      project: {
        select: { id: true, name: true, deleted_at: true },
      },
    },
  },
  permissions: { select: { permission_code: true } },
};

const PROJECT_INCLUDE = {
  type: { 
    select: { 
      id: true, 
      name: true 
    } 
  },
};

module.exports = { USER_INCLUDE, PROJECT_INCLUDE };