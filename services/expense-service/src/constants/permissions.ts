export const PERMISSIONS = {
  EXPENSES: {
    CREATE: "expenses:create",
    READ: "expenses:read",
    UPDATE: "expenses:update",
    DELETE: "expenses:delete",
  },

  INCOME: {
    CREATE: "income:add",
    READ: "income:read",
    UPDATE: "income:edit",
    DELETE: "income:delete",
  },
} as const;