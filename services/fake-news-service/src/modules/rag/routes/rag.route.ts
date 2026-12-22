import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { authorizePermissions } from "../../../middleware/authorize.js";
import { uploadDocument } from "../../../middleware/upload.js";
import { PERMISSIONS } from "../../../constants/permissions.js";
import {
  askController,
  deleteDocumentController,
  listDocumentsController,
  uploadDocumentController,
} from "../controller/rag.controller.js";

const router = Router();

router.post(
  "/documents/upload",
  authenticate,
  authorizePermissions(PERMISSIONS.FAKE_NEWS.DOCUMENTS.UPLOAD),
  uploadDocument,
  uploadDocumentController
);

router.get(
  "/documents",
  authenticate,
  authorizePermissions(PERMISSIONS.FAKE_NEWS.DOCUMENTS.READ),
  listDocumentsController
);

router.delete(
  "/documents/:id",
  authenticate,
  authorizePermissions(PERMISSIONS.FAKE_NEWS.DOCUMENTS.DELETE),
  deleteDocumentController
);

router.post(
  "/ask",
  authenticate,
  authorizePermissions(PERMISSIONS.FAKE_NEWS.ASK),
  askController
);

export default router;