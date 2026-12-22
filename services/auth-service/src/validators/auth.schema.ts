import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  role: z.enum(["EXPENSE_USER", "FAKE_NEWS_USER"]),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(72),
});

export const updateUserParamsSchema = z.object({
  id: z.string().uuid(),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),

    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .transform((value) => value.toLowerCase())
      .optional(),

    password: z
      .string()
      .min(6)
      .max(72)
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 72,
        {
          message: "Password must not exceed 72 bytes",
        }
      )
      .optional(),

    is_active: z.boolean().optional(),

    roles: z
      .array(z.enum(["EXPENSE_USER", "FAKE_NEWS_USER"]))
      .max(2)
      .optional(),

    permissions: z
      .array(z.string().trim().min(1).max(150))
      .max(200)
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      Object.values(data).some(
        (value) => value !== undefined
      ),
    {
      message: "At least one field is required",
    }
  );

export type RegisterInput = z.infer<typeof registerSchema>;

export type LoginInput = z.infer<typeof loginSchema>;

export type UpdateUserInput = z.infer<typeof updateUserSchema>;