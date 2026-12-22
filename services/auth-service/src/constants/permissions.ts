export const PERMISSIONS = {
  USERS: {
    READ: "users:read",
    CREATE: "users:create",
    UPDATE: "users:update",
    DELETE: "users:delete",
    MANAGE: "users:manage",
  },
  ROLES: {
    READ: "roles:read",
    ASSIGN: "roles:assign",
  },
  PERMISSIONS: {
    READ: "permissions:read",
    ASSIGN: "permissions:assign",
  },
  FAKE_NEWS: {
    PREDICT: "fake_news:predict",
    ASK: "fake_news:ask",
    HISTORY: {
      READ: "fake_news:history:read",
    },
    DOCUMENTS: {
      READ: "fake_news:documents:read",
      UPLOAD: "fake_news:documents:upload",
      DELETE: "fake_news:documents:delete",
    },
    KNOWLEDGE: {
      HR: {
        READ: "fake_news:knowledge:hr:read",
      },
      FINANCE: {
        READ: "fake_news:knowledge:finance:read",
      },
      COMPLIANCE: {
        READ: "fake_news:knowledge:compliance:read",
      },
      GOVERNMENT: {
        READ: "fake_news:knowledge:government:read",
      },
    },
  },
} as const;