import { z } from "zod";
import { KNOWLEDGE_PERMISSIONS } from "../constants/permissions.js";


export const uploadDocumentSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  requiredPermission: z.enum(KNOWLEDGE_PERMISSIONS),
});