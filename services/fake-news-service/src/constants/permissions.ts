export const PERMISSIONS = {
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

export const KNOWLEDGE_PERMISSIONS = [
  PERMISSIONS.FAKE_NEWS.KNOWLEDGE.HR.READ,
  PERMISSIONS.FAKE_NEWS.KNOWLEDGE.FINANCE.READ,
  PERMISSIONS.FAKE_NEWS.KNOWLEDGE.COMPLIANCE.READ,
  PERMISSIONS.FAKE_NEWS.KNOWLEDGE.GOVERNMENT.READ,
] as const;

export type KnowledgePermission =
  (typeof KNOWLEDGE_PERMISSIONS)[number];