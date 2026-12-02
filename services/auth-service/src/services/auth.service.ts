
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { pool } from "../config/database.js";
import {
  generateAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "../utils/tokens.js";
import { createSession } from "./session.service.js";
import {
  validateSession,
  extendSession,
  deleteSession,
} from "./session.service.js";

const SALT_ROUNDS = 12;

type UserAccess = {
  roles: string[];
  permissions: string[];
};

async function getUserAccess(userId: string): Promise<UserAccess> {
  const result = await pool.query(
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
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE u.id = $1
    `,
    [userId]
  );

  return result.rows[0];
}

// Registration: create user and assign role, without issuing tokens.
export async function registerUser(
  name: string,
  email: string,
  password: string,
  requestedRole: "EXPENSE_USER" | "FAKE_NEWS_USER"
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const existingUser = await client.query(
      "SELECT id FROM users WHERE email = $1",
      [email]
    );

    if (existingUser.rowCount) {
      throw new Error("EMAIL_ALREADY_EXISTS");
    }

    const roleResult = await client.query(
      "SELECT id FROM roles WHERE name = $1",
      [requestedRole]
    );

    if (!roleResult.rowCount) {
      throw new Error("ROLE_NOT_FOUND");
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const userResult = await client.query(
      `
      INSERT INTO users (name, email, password_hash)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [name, email, passwordHash]
    );

    const user = userResult.rows[0];

    await client.query(
      `
      INSERT INTO user_roles (user_id, role_id)
      VALUES ($1, $2)
      `,
      [user.id, roleResult.rows[0].id]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Login: verify credentials, issue access token,
// and persist a hash of the refresh token.
export async function loginUser(email: string, password: string) {
  const result = await pool.query(
    `
    SELECT id, name, email, password_hash, is_active
    FROM users
    WHERE email = $1
    `,
    [email]
  );

  const user = result.rows[0];

  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  if (!user.is_active) {
    throw new Error("ACCOUNT_DISABLED");
  }

  const passwordMatches = await bcrypt.compare(
    password,
    user.password_hash
  );

  if (!passwordMatches) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const access = await getUserAccess(user.id);
    // Generate a unique session ID
  const familyId = randomUUID();

  const accessToken = generateAccessToken({
    sub: user.id,
    email: user.email,
    name:user.name,
    roles: access.roles,
    permissions: access.permissions,
    sid: familyId,
  });

  const refreshToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(refreshToken);
  

  await pool.query(
    `
    INSERT INTO refresh_tokens (
      user_id,
      token_hash,
      family_id,
      expires_at
    )
    VALUES (
      $1,
      $2,
      $3,
      NOW() + INTERVAL '7 days'
    )
    `,
    [user.id, tokenHash, familyId]
  );



  try {
    // Create active session in Redis
    await createSession(familyId, user.id);

  } catch (error) {
    // Clean up refresh token if Redis session creation fails
    await pool.query(
      `DELETE FROM public.refresh_tokens
       WHERE family_id = $1`,
      [familyId]
    ).catch((cleanupError) => {
      console.error("Session cleanup failed:", cleanupError);
    });

    throw error;
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      roles: access.roles,

    },
    accessToken,
    refreshToken,
  };
}



export async function refreshUser(refreshToken: string) {
  const client = await pool.connect();

  let transactionActive = false;

  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    transactionActive = true;

    const tokenHash = hashRefreshToken(refreshToken);

    // Identify the token family
    const familyResult = await client.query(
      `SELECT family_id
       FROM public.refresh_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (familyResult.rowCount !== 1) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const familyId = familyResult.rows[0].family_id;

    // Prevent concurrent operations on the same family
    await client.query(
      `SELECT pg_advisory_xact_lock(
         hashtextextended($1::text, 0)
       )`,
      [familyId]
    );

    // Fetch current refresh token state
    const tokenResult = await client.query(
      `SELECT
         user_id,
         family_id,
         used_at,
         revoked_at,
         expires_at <= clock_timestamp() AS is_expired
       FROM public.refresh_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (tokenResult.rowCount !== 1) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const token = tokenResult.rows[0];

    // Reject revoked refresh tokens
    if (token.revoked_at) {
      // Retry Redis invalidation if necessary
      await deleteSession(familyId);

      throw new Error("REFRESH_TOKEN_REVOKED");
    }

    // Detect refresh token reuse
    if (token.used_at) {
      await client.query(
        `UPDATE public.refresh_tokens
         SET revoked_at = NOW()
         WHERE family_id = $1
           AND revoked_at IS NULL`,
        [familyId]
      );

      // Revoke all access tokens for this session
      try {
        await deleteSession(familyId);
      } catch (error) {
        // Preserve database revocation even if Redis fails
        await client.query("COMMIT");
        transactionActive = false;
        throw error;
      }

      await client.query("COMMIT");
      transactionActive = false;

      throw new Error("REFRESH_TOKEN_REUSE_DETECTED");
    }

    // Reject expired refresh tokens
    if (token.is_expired) {
      throw new Error("REFRESH_TOKEN_EXPIRED");
    }

    const userId = token.user_id;

    // Fetch user information
    const userResult = await client.query(
      `SELECT id, name, email, is_active
       FROM users
       WHERE id = $1`,
      [userId]
    );

    const user = userResult.rows[0];

    // Revoke session if account is disabled
    if (!user || !user.is_active) {
      await client.query(
        `UPDATE public.refresh_tokens
         SET revoked_at = NOW()
         WHERE family_id = $1
           AND revoked_at IS NULL`,
        [familyId]
      );

      try {
        await deleteSession(familyId);
      } catch (error) {
        await client.query("COMMIT");
        transactionActive = false;
        throw error;
      }

      await client.query("COMMIT");
      transactionActive = false;

      throw new Error("ACCOUNT_DISABLED");
    }

    // NEW: Validate active Redis session
    const isSessionValid = await validateSession(
      familyId,
      userId
    );

    if (!isSessionValid) {
      throw new Error("SESSION_REVOKED");
    }

    // Atomically consume current refresh token
    const consumeResult = await client.query(
      `UPDATE public.refresh_tokens
       SET used_at = NOW()
       WHERE token_hash = $1
         AND used_at IS NULL
         AND revoked_at IS NULL
         AND expires_at > clock_timestamp()
       RETURNING id`,
      [tokenHash]
    );

    if (consumeResult.rowCount !== 1) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    // Fetch current roles and permissions
    const accessResult = await client.query(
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
      LEFT JOIN user_roles ur ON ur.user_id = u.id
      LEFT JOIN roles r ON r.id = ur.role_id
      LEFT JOIN role_permissions rp ON rp.role_id = r.id
      LEFT JOIN permissions p ON p.id = rp.permission_id
      WHERE u.id = $1
      `,
      [userId]
    );

    const { roles, permissions } = accessResult.rows[0];

    // Generate access token with the same session ID
    const accessToken = generateAccessToken({
      sub: user.id,
      name: user.name,
      email: user.email,
      roles,
      permissions,
      sid: familyId,
    });

    // Generate new refresh token
    const newRefreshToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);

    // Preserve the same token family
    await client.query(
      `INSERT INTO public.refresh_tokens (
         user_id,
         token_hash,
         family_id,
         expires_at
       )
       VALUES (
         $1,
         $2,
         $3,
         NOW() + INTERVAL '7 days'
       )`,
      [user.id, newTokenHash, familyId]
    );

    // NEW: Extend existing Redis session TTL
    await extendSession(familyId);

    await client.query("COMMIT");
    transactionActive = false;

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };

  } catch (error) {
    if (transactionActive) {
      await client.query("ROLLBACK").catch(() => {});
    }

    throw error;

  } finally {
    client.release();
  }
}


export async function logoutUser(
  refreshToken: string
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

    const tokenHash = hashRefreshToken(refreshToken);

    // Identify the token family
    const tokenResult = await client.query(
      `SELECT family_id
       FROM public.refresh_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (tokenResult.rowCount !== 1) {
      await client.query("COMMIT");
      return;
    }

    const familyId = tokenResult.rows[0].family_id;

    // Prevent concurrent refresh and logout operations
    await client.query(
      `SELECT pg_advisory_xact_lock(
         hashtextextended($1::text, 0)
       )`,
      [familyId]
    );

    // NEW: Invalidate the active Redis session
    await deleteSession(familyId);

    // Delete the entire refresh token family
    await client.query(
      `DELETE FROM public.refresh_tokens
       WHERE family_id = $1`,
      [familyId]
    );

    await client.query("COMMIT");

  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}