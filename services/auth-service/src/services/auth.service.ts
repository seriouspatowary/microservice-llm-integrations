import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";

import { pool } from "../config/database.js";
import { AppError } from "../utils/AppError.js";

import {
  generateAccessToken,
  generateRefreshToken,
  getRefreshTokenExpiry,
  hashRefreshToken,
} from "../utils/tokens.js";

import {
  createSession,
  validateSession,
  extendSession,
  deleteSession,
} from "./session.service.js";
import { PERMISSIONS } from "../constants/permissions.js";
import type { UpdateUserInput } from "../validators/auth.schema.js";

const SALT_ROUNDS = 12;

/* ---------------- TYPES ---------------- */

type UserAccess = {
  roles: string[];
  permissions: string[];
};

type UserRole = "EXPENSE_USER" | "FAKE_NEWS_USER";

interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  is_active: boolean;
}

interface RefreshTokenRecord {
  user_id: string;
  family_id: string;
  used_at: Date | null;
  revoked_at: Date | null;
  is_expired: boolean;
}

interface  UserListRecord{
  id:string;
  name:string;
  email:string;
  is_active:string;
  roles:string[];
  permissions: string[];
}

/* ---------------- GET USER ACCESS ---------------- */

async function getUserAccess(
  userId: string,
  db: Pick<typeof pool, "query"> = pool
): Promise<UserAccess> {
  const result = await db.query<UserAccess>(
    `
    SELECT
      COALESCE(
        array_agg(DISTINCT r.name)
          FILTER (WHERE r.name IS NOT NULL),
        ARRAY[]::text[]
      ) AS roles,

      COALESCE(
        array_agg(DISTINCT p.name)
          FILTER (WHERE p.name IS NOT NULL),
        ARRAY[]::text[]
      ) AS permissions

    FROM users u

    LEFT JOIN user_roles ur
      ON ur.user_id = u.id

    LEFT JOIN roles r
      ON r.id = ur.role_id

    LEFT JOIN role_permissions rp
      ON rp.role_id = r.id

    LEFT JOIN permissions p
      ON p.id = rp.permission_id

    WHERE u.id = $1
    `,
    [userId]
  );

  return result.rows[0] ?? {
    roles: [],
    permissions: [],
  };
}

/* ---------------- REGISTER USER ---------------- */

export async function registerUser(
  name: string,
  email: string,
  password: string,
  requestedRole: UserRole
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Validate requested role
    if (
      requestedRole !== "EXPENSE_USER" &&
      requestedRole !== "FAKE_NEWS_USER"
    ) {
      throw new AppError("Invalid registration role", 400);
    }

    // Check existing user
    const existingUser = await client.query(
      `
      SELECT id
      FROM users
      WHERE email = $1
      `,
      [email]
    );

    if (existingUser.rowCount) {
      throw new AppError(
        "Email is already registered",
        409
      );
    }

    // Find requested role
    const roleResult = await client.query(
      `
      SELECT id
      FROM roles
      WHERE name = $1
      `,
      [requestedRole]
    );

    if (!roleResult.rowCount) {
      throw new AppError(
        "Requested role is unavailable",
        400
      );
    }

    // Hash password
    const passwordHash = await bcrypt.hash(
      password,
      SALT_ROUNDS
    );

    // Create user
    const userResult = await client.query(
      `
      INSERT INTO users (
        name,
        email,
        password_hash
      )
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [name, email, passwordHash]
    );

    const user = userResult.rows[0];

    // Assign role to user
    await client.query(
      `
      INSERT INTO user_roles (
        user_id,
        role_id
      )
      VALUES ($1, $2)
      `,
      [user.id, roleResult.rows[0].id]
    );

    await client.query("COMMIT");

  } catch (error) {
    await client.query("ROLLBACK").catch(
      (rollbackError) => {
        console.error(
          "Registration rollback failed:",
          rollbackError
        );
      }
    );

    // Handle concurrent duplicate email registration
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      error.constraint === "users_email_key"
    ) {
      throw new AppError(
        "Email is already registered",
        409
      );
    }

    throw error;

  } finally {
    client.release();
  }
}

/* ---------------- LOGIN USER ---------------- */

export async function loginUser(
  email: string,
  password: string
) {
  // Fetch user
  const result = await pool.query<UserRecord>(
    `
    SELECT
      id,
      name,
      email,
      password_hash,
      is_active

    FROM users

    WHERE email = $1
    `,
    [email]
  );

  const user = result.rows[0];

  if (!user) {
    throw new AppError(
      "Invalid email or password",
      401
    );
  }

  // Verify password
  const passwordMatches = await bcrypt.compare(
    password,
    user.password_hash
  );

  if (!passwordMatches) {
    throw new AppError(
      "Invalid email or password",
      401
    );
  }

  // Check account status
  if (!user.is_active) {
    throw new AppError(
      "Account is disabled",
      403
    );
  }

  // Fetch roles and permissions
  const access = await getUserAccess(user.id);

  // Unique session ID for this login
  const familyId = randomUUID();

  // Generate refresh token
  const refreshToken = generateRefreshToken();

  // Hash refresh token before storing
  const tokenHash = hashRefreshToken(refreshToken);

  const expiresAt = getRefreshTokenExpiry();

  // Persist refresh token in PostgreSQL
  await pool.query(
    `
    INSERT INTO public.refresh_tokens (
      user_id,
      token_hash,
      family_id,
      expires_at
    )
    VALUES ($1, $2, $3, $4)
    `,
    [
      user.id,
      tokenHash,
      familyId,
      expiresAt,
    ]
  );

  try {
    // Create active session in Redis
    await createSession(
      familyId,
      user.id,
      expiresAt
    );

    // Generate access token
    const accessToken = generateAccessToken({
      sub: user.id,
      name: user.name,
      email: user.email,
      roles: access.roles,
      permissions: access.permissions,
      sid: familyId,
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        roles: access.roles
      },
      accessToken,
      refreshToken,
    };

  } catch (error) {
    // Compensating cleanup in PostgreSQL
    await pool.query(
      `
      DELETE FROM public.refresh_tokens
      WHERE family_id = $1
      `,
      [familyId]
    ).catch((cleanupError) => {
      console.error(
        "Refresh token cleanup failed:",
        cleanupError
      );
    });

    // Compensating cleanup in Redis
    await deleteSession(familyId).catch(
      (cleanupError) => {
        console.error(
          "Redis session cleanup failed:",
          cleanupError
        );
      }
    );

    throw error;
  }
}

/* ---------------- REFRESH USER ---------------- */

export async function refreshUser(
  refreshToken: string
) {
  const client = await pool.connect();

  let transactionActive = false;

  try {
    await client.query(
      "BEGIN ISOLATION LEVEL READ COMMITTED"
    );

    transactionActive = true;

    // Hash incoming refresh token
    const tokenHash = hashRefreshToken(refreshToken);

    // Identify refresh token family
    const familyResult = await client.query<{
      family_id: string;
    }>(
      `
      SELECT family_id
      FROM public.refresh_tokens
      WHERE token_hash = $1
      `,
      [tokenHash]
    );

    if (familyResult.rowCount !== 1) {
      throw new AppError(
        "Invalid refresh token",
        401
      );
    }

    const familyId = familyResult.rows[0]!.family_id;

    // Serialize refresh and logout operations
    // belonging to the same session
    await client.query(
      `
      SELECT pg_advisory_xact_lock(
        hashtextextended($1::text, 0)
      )
      `,
      [familyId]
    );

    // Fetch current refresh token state
    const tokenResult =
      await client.query<RefreshTokenRecord>(
        `
        SELECT
          user_id,
          family_id,
          used_at,
          revoked_at,
          expires_at <= clock_timestamp()
            AS is_expired

        FROM public.refresh_tokens

        WHERE token_hash = $1

        FOR UPDATE
        `,
        [tokenHash]
      );

    if (tokenResult.rowCount !== 1) {
      throw new AppError(
        "Invalid refresh token",
        401
      );
    }

    const token = tokenResult.rows[0]!;

    /* -------- REVOKED REFRESH TOKEN -------- */

    if (token.revoked_at) {
      // Retry Redis invalidation if necessary
      await deleteSession(familyId);

      throw new AppError(
        "Refresh token has been revoked",
        401
      );
    }

    /* -------- REFRESH TOKEN REUSE DETECTION -------- */

    if (token.used_at) {
      // Revoke the entire refresh token family
      await client.query(
        `
        UPDATE public.refresh_tokens

        SET revoked_at = NOW()

        WHERE family_id = $1
          AND revoked_at IS NULL
        `,
        [familyId]
      );

      try {
        // Invalidate all access tokens for this session
        await deleteSession(familyId);

      } catch (error) {
        // Preserve PostgreSQL revocation
        // even when Redis is unavailable
        await client.query("COMMIT");

        transactionActive = false;

        console.error(
          "Redis session revocation failed:",
          error
        );

        throw new AppError(
          "Unable to complete session revocation",
          503
        );
      }

      // Commit revocation before throwing an error
      await client.query("COMMIT");

      transactionActive = false;

      throw new AppError(
        "Refresh token reuse detected. Please log in again.",
        401
      );
    }

    /* -------- EXPIRED REFRESH TOKEN -------- */

    if (token.is_expired) {
      throw new AppError(
        "Refresh token has expired",
        401
      );
    }

    const userId = token.user_id;

    /* -------- FETCH USER -------- */

    const userResult = await client.query<
      Omit<UserRecord, "password_hash">
    >(
      `
      SELECT
        id,
        name,
        email,
        is_active

      FROM users

      WHERE id = $1
      `,
      [userId]
    );

    const user = userResult.rows[0];

    /* -------- DISABLED ACCOUNT -------- */

    if (!user || !user.is_active) {
      // Revoke refresh token family
      await client.query(
        `
        UPDATE public.refresh_tokens

        SET revoked_at = NOW()

        WHERE family_id = $1
          AND revoked_at IS NULL
        `,
        [familyId]
      );

      try {
        // Invalidate Redis session
        await deleteSession(familyId);

      } catch (error) {
        await client.query("COMMIT");

        transactionActive = false;

        console.error(
          "Redis session revocation failed:",
          error
        );

        throw new AppError(
          "Unable to complete session revocation",
          503
        );
      }

      await client.query("COMMIT");

      transactionActive = false;

      throw new AppError(
        "Account is disabled",
        403
      );
    }

    /* -------- VALIDATE REDIS SESSION -------- */

    const isSessionValid = await validateSession(
      familyId,
      userId
    );

    if (!isSessionValid) {
      throw new AppError(
        "Session has been revoked. Please log in again.",
        401
      );
    }

    /* -------- CONSUME CURRENT REFRESH TOKEN -------- */

    const consumeResult = await client.query(
      `
      UPDATE public.refresh_tokens

      SET used_at = NOW()

      WHERE token_hash = $1
        AND used_at IS NULL
        AND revoked_at IS NULL
        AND expires_at > clock_timestamp()

      RETURNING id
      `,
      [tokenHash]
    );

    if (consumeResult.rowCount !== 1) {
      throw new AppError(
        "Invalid refresh token",
        401
      );
    }

    /* -------- FETCH LATEST USER ACCESS -------- */

    const access = await getUserAccess(
      userId,
      client
    );

    /* -------- GENERATE NEW ACCESS TOKEN -------- */

    const accessToken = generateAccessToken({
      sub: user.id,
      name: user.name,
      email: user.email,
      roles: access.roles,
      permissions: access.permissions,
      sid: familyId,
    });

    /* -------- ROTATE REFRESH TOKEN -------- */

    const newRefreshToken = generateRefreshToken();

    const newTokenHash = hashRefreshToken(
      newRefreshToken
    );

    const expiresAt = getRefreshTokenExpiry();

    // Preserve the same token family
    await client.query(
      `
      INSERT INTO public.refresh_tokens (
        user_id,
        token_hash,
        family_id,
        expires_at
      )
      VALUES ($1, $2, $3, $4)
      `,
      [
        user.id,
        newTokenHash,
        familyId,
        expiresAt,
      ]
    );

    /* -------- EXTEND REDIS SESSION -------- */

    // Only extend an existing session.
    // Never recreate a revoked session.
    await extendSession(
      familyId,
      expiresAt
    );

    /* -------- COMMIT TRANSACTION -------- */

    await client.query("COMMIT");

    transactionActive = false;

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };

  } catch (error) {
    if (transactionActive) {
      await client.query("ROLLBACK").catch(
        (rollbackError) => {
          console.error(
            "Refresh transaction rollback failed:",
            rollbackError
          );
        }
      );
    }

    throw error;

  } finally {
    client.release();
  }
}

/* ---------------- LOGOUT USER ---------------- */

export async function logoutUser(
  refreshToken: string
): Promise<void> {
  const client = await pool.connect();

  let transactionActive = false;

  try {
    await client.query(
      "BEGIN ISOLATION LEVEL READ COMMITTED"
    );

    transactionActive = true;

    // Hash incoming refresh token
    const tokenHash = hashRefreshToken(refreshToken);

    // Identify token family
    const tokenResult = await client.query<{
      family_id: string;
    }>(
      `
      SELECT family_id
      FROM public.refresh_tokens
      WHERE token_hash = $1
      `,
      [tokenHash]
    );

    // Logout is idempotent
    if (tokenResult.rowCount !== 1) {
      await client.query("COMMIT");

      transactionActive = false;

      return;
    }

    const familyId = tokenResult.rows[0]!.family_id;

    // Prevent concurrent refresh and logout
    await client.query(
      `
      SELECT pg_advisory_xact_lock(
        hashtextextended($1::text, 0)
      )
      `,
      [familyId]
    );

    /* -------- REVOKE REFRESH TOKEN FAMILY -------- */

    await client.query(
      `
      UPDATE public.refresh_tokens

      SET revoked_at = NOW()

      WHERE family_id = $1
        AND revoked_at IS NULL
      `,
      [familyId]
    );

    /* -------- INVALIDATE REDIS SESSION -------- */

    try {
      await deleteSession(familyId);

    } catch (error) {
      // Preserve database revocation
      // even if Redis deletion fails
      await client.query("COMMIT");

      transactionActive = false;

      console.error(
        "Redis session revocation failed:",
        error
      );

      throw new AppError(
        "Unable to complete session revocation",
        503
      );
    }

    await client.query("COMMIT");

    transactionActive = false;

  } catch (error) {
    if (transactionActive) {
      await client.query("ROLLBACK").catch(
        (rollbackError) => {
          console.error(
            "Logout transaction rollback failed:",
            rollbackError
          );
        }
      );
    }

    throw error;

  } finally {
    client.release();
  }
}


/* ---------------- GET ALL NON-ADMIN USERS ---------------- */


export async function getAllUsersService(
  page: number = 1,
  limit: number = 5
) {
  const offset = (page - 1) * limit;

  const [result, countResult] = await Promise.all([
    pool.query<UserListRecord>(
      `
      SELECT
        u.id,
        u.name,
        u.email,
        u.is_active,

        COALESCE(
          array_agg(DISTINCT r.name ORDER BY r.name)
            FILTER (WHERE r.name IS NOT NULL),
          ARRAY[]::text[]
        ) AS roles,

        COALESCE(
          array_agg(DISTINCT p.name ORDER BY p.name)
            FILTER (WHERE p.name IS NOT NULL),
          ARRAY[]::text[]
        ) AS permissions

      FROM users u

      LEFT JOIN user_roles ur
        ON ur.user_id = u.id

      LEFT JOIN roles r
        ON r.id = ur.role_id

      LEFT JOIN role_permissions rp
        ON rp.role_id = r.id

      LEFT JOIN permissions p
        ON p.id = rp.permission_id

      WHERE NOT EXISTS (
        SELECT 1
        FROM user_roles admin_ur

        INNER JOIN roles admin_r
          ON admin_r.id = admin_ur.role_id

        WHERE admin_ur.user_id = u.id
          AND admin_r.name = $1
      )

      GROUP BY
        u.id,
        u.name,
        u.email,
        u.is_active

      ORDER BY u.name ASC, u.id ASC

      LIMIT $2 OFFSET $3
      `,
      ["ADMIN", limit, offset]
    ),

    pool.query<{ total: string }>(
      `
      SELECT COUNT(*) AS total
      FROM users u

      WHERE NOT EXISTS (
        SELECT 1
        FROM user_roles admin_ur

        INNER JOIN roles admin_r
          ON admin_r.id = admin_ur.role_id

        WHERE admin_ur.user_id = u.id
          AND admin_r.name = $1
      )
      `,
      ["ADMIN"]
    ),
  ]);

  const total = Number(countResult.rows[0]?.total ?? 0);
  const totalPages = Math.ceil(total / limit);

  return {
    users: result.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}





interface UpdateUserActor {
  userId: string;
  roles: string[];
  permissions: string[];


}

interface UpdateUserActor {
  userId: string;
  roles: string[];
  permissions: string[];
}

/* ---------------- UPDATE USER ---------------- */

export async function updateUserService(
  userId: string,
  data: UpdateUserInput,
  actor: UpdateUserActor
): Promise<UserListRecord> {
  if (
    !actor.roles.includes("SUPER_ADMIN") ||
    !actor.permissions.includes("users:manage")
  ) {
    throw new AppError("Insufficient permissions", 403);
  }

  if (userId === actor.userId) {
    throw new AppError(
      "You cannot modify your own account",
      403
    );
  }

  if (
    data.roles !== undefined &&
    !actor.permissions.includes("roles:manage")
  ) {
    throw new AppError(
      "Insufficient permissions to assign roles",
      403
    );
  }

  if (data.permissions !== undefined) {
    throw new AppError(
      "Permissions must be managed through roles",
      400
    );
  }

  const passwordHash =
    data.password !== undefined
      ? await bcrypt.hash(data.password, 12)
      : undefined;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const userResult = await client.query<{
      id: string;
    }>(
      `
      SELECT id
      FROM users
      WHERE id = $1
      FOR UPDATE
      `,
      [userId]
    );

    if (!userResult.rows[0]) {
      throw new AppError("User not found", 404);
    }

    const protectedUser = await client.query(
      `
      SELECT 1
      FROM user_roles ur

      INNER JOIN roles r
        ON r.id = ur.role_id

      WHERE ur.user_id = $1
        AND r.name = ANY($2::text[])
      `,
      [userId, ["ADMIN", "SUPER_ADMIN"]]
    );

    if (protectedUser.rows.length > 0) {
      throw new AppError(
        "Admin accounts cannot be modified",
        403
      );
    }

    const updateFields: string[] = [];
    const updateValues: (string | boolean)[] = [];

    if (data.name !== undefined) {
      updateValues.push(data.name.trim());

      updateFields.push(
        `name = $${updateValues.length}`
      );
    }

    if (data.email !== undefined) {
      updateValues.push(
        data.email.trim().toLowerCase()
      );

      updateFields.push(
        `email = $${updateValues.length}`
      );
    }

    if (passwordHash !== undefined) {
      updateValues.push(passwordHash);

      updateFields.push(
        `password_hash = $${updateValues.length}`
      );
    }

    if (data.is_active !== undefined) {
      updateValues.push(data.is_active);

      updateFields.push(
        `is_active = $${updateValues.length}`
      );
    }

    if (updateFields.length > 0) {
      updateValues.push(userId);

      await client.query(
        `
        UPDATE users
        SET
          ${updateFields.join(", ")},
          updated_at = NOW()

        WHERE id = $${updateValues.length}
        `,
        updateValues
      );
    }

    /* ---------------- UPDATE ROLES ---------------- */

    if (data.roles !== undefined) {
      const requestedRoles = [...new Set(data.roles)];

      const assignableRoles = [
        "EXPENSE_USER",
        "FAKE_NEWS_USER",
      ];

      if (
        requestedRoles.some(
          (role) => !assignableRoles.includes(role)
        )
      ) {
        throw new AppError(
          "One or more roles cannot be assigned",
          403
        );
      }

      const rolesResult = await client.query<{
        id: string;
        name: string;
      }>(
        `
        SELECT id, name
        FROM roles
        WHERE name = ANY($1::text[])
        `,
        [requestedRoles]
      );

      if (
        rolesResult.rows.length !==
        requestedRoles.length
      ) {
        throw new AppError(
          "One or more roles are invalid",
          400
        );
      }

      await client.query(
        `
        DELETE FROM user_roles
        WHERE user_id = $1
        `,
        [userId]
      );

      await client.query(
        `
        INSERT INTO user_roles (
          user_id,
          role_id
        )

        SELECT $1, id
        FROM roles
        WHERE name = ANY($2::text[])

        ON CONFLICT DO NOTHING
        `,
        [userId, requestedRoles]
      );
    }

    /* ---------------- FETCH UPDATED USER ---------------- */

    const result = await client.query<UserListRecord>(
      `
      SELECT
        u.id,
        u.name,
        u.email,
        u.is_active,

        COALESCE(
          array_agg(DISTINCT r.name ORDER BY r.name)
            FILTER (WHERE r.name IS NOT NULL),
          ARRAY[]::text[]
        ) AS roles,

        COALESCE(
          array_agg(DISTINCT p.name ORDER BY p.name)
            FILTER (WHERE p.name IS NOT NULL),
          ARRAY[]::text[]
        ) AS permissions

      FROM users u

      LEFT JOIN user_roles ur
        ON ur.user_id = u.id

      LEFT JOIN roles r
        ON r.id = ur.role_id

      LEFT JOIN role_permissions rp
        ON rp.role_id = r.id

      LEFT JOIN permissions p
        ON p.id = rp.permission_id

      WHERE u.id = $1

      GROUP BY
        u.id,
        u.name,
        u.email,
        u.is_active
      `,
      [userId]
    );

    const updatedUser = result.rows[0];

    if (!updatedUser) {
      throw new AppError(
        "Unable to fetch updated user",
        500
      );
    }

    if (
      updatedUser.permissions.some(
        (permission) =>
          !actor.permissions.includes(permission)
      )
    ) {
      throw new AppError(
        "The update would grant unauthorized privileges",
        403
      );
    }

    await client.query("COMMIT");

    return updatedUser;

  } catch (error) {
    await client.query("ROLLBACK");

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new AppError(
        "A conflicting record already exists",
        409
      );
    }

    throw error;

  } finally {
    client.release();
  }
}