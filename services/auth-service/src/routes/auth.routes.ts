import { Router } from "express";
import { login, register, refreshController, logoutController, getAllUsersController, UpdateUsersController} from "../controllers/auth.controller.js";
import { meController } from "../controllers/meController.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizePermissions } from "../middleware/authorize.middlleware.js";
import { PERMISSIONS } from "../constants/permissions.js";

const router = Router();



router.post("/register", register);
router.post("/login", login);
router.post("/logout", logoutController);
router.post("/refresh", refreshController);

router.use(authenticate)

router.get("/me", meController);

router.get(
  "/users",
  authorizePermissions(PERMISSIONS.USERS.READ),
  getAllUsersController
);

router.patch(
  "/user/:id",
  authorizePermissions(PERMISSIONS.USERS.MANAGE),
  UpdateUsersController
);




export default router;