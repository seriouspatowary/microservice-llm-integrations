import {
  KNOWLEDGE_PERMISSIONS,
  type KnowledgePermission,
} from "../constants/permissions.js";

export function getKnowledgePermissions(
  permissions: readonly string[]
): KnowledgePermission[] {
  return KNOWLEDGE_PERMISSIONS.filter((permission) =>
    permissions.includes(permission)
  );
}