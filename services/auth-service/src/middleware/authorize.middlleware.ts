import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { AppError } from "../utils/AppError.js";

export function authorizePermissions(
  ...requiredPermissions: string[]
) {
  return (
    req: Request,
    _res: Response,
    next: NextFunction
  ): void => {
    const auth = req.auth;

    if (!auth) {
      return next(
        new AppError("Authentication required", 401)
      );
    }

    // console.log("auth.permissions:",auth.permissions)

    // console.log("REWIRED PERMIISIONS:",requiredPermissions)

    const hasPermissions = requiredPermissions.every(
      (permission) => auth.permissions.includes(permission)
    );

    // console.log("haspermssions:",hasPermissions)

    if (!hasPermissions) {
      return next(
        new AppError("Insufficient permissions", 403)
      );
    }

    next();
  };
}