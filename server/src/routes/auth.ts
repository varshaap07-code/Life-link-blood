import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { PoolClient } from "pg";
import { pool } from "../db";
import {
  AuthenticatedRequest,
  getJwtSecret,
  requireAuth,
} from "../middleware/auth";
import {
  BLOOD_GROUPS,
  BloodGroup,
  JwtPayload,
  PublicUser,
  USER_ROLES,
  UserRole,
} from "../types/auth";

const router = Router();

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  role: UserRole;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: Date;
}

function signAuthToken(user: { id: number; role: UserRole; email: string }): string {
  const payload: JwtPayload = {
    userId: user.id,
    role: user.role,
    email: user.email,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "7d" });
}

async function fetchPublicUserById(
  userId: number,
  client?: PoolClient
): Promise<PublicUser | null> {
  const db = client ?? pool;
  const userResult = await db.query<UserRow>(
    `SELECT id, full_name, email, phone, role, city, latitude, longitude, created_at
     FROM users
     WHERE id = $1`,
    [userId]
  );

  const row = userResult.rows[0];
  if (!row) {
    return null;
  }

  const publicUser: PublicUser = {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    createdAt: row.created_at.toISOString(),
  };

  if (row.role === "donor") {
    const donorResult = await db.query<{
      blood_group: BloodGroup;
      is_available: boolean;
      last_donated_at: Date | null;
    }>(
      `SELECT blood_group, is_available, last_donated_at
       FROM donor_profiles
       WHERE user_id = $1`,
      [row.id]
    );
    const d = donorResult.rows[0];
    publicUser.donorProfile = d
      ? {
          bloodGroup: d.blood_group,
          isAvailable: d.is_available,
          lastDonatedAt: d.last_donated_at
            ? d.last_donated_at.toISOString().slice(0, 10)
            : null,
        }
      : null;
  } else if (row.role === "hospital") {
    const hospResult = await db.query<{
      hospital_name: string;
      address: string | null;
    }>(`SELECT hospital_name, address FROM hospitals WHERE user_id = $1`, [
      row.id,
    ]);
    const h = hospResult.rows[0];
    publicUser.hospitalProfile = h
      ? { hospitalName: h.hospital_name, address: h.address }
      : null;
  } else if (row.role === "blood_bank") {
    const bankResult = await db.query<{
      bank_name: string;
      address: string | null;
      contact_phone: string | null;
    }>(
      `SELECT bank_name, address, contact_phone FROM blood_banks WHERE user_id = $1`,
      [row.id]
    );
    const b = bankResult.rows[0];
    publicUser.bloodBankProfile = b
      ? {
          bankName: b.bank_name,
          address: b.address,
          contactPhone: b.contact_phone,
        }
      : null;
  }

  return publicUser;
}

router.post("/register", async (req: Request, res: Response) => {
  const {
    fullName,
    email,
    phone,
    password,
    role,
    city,
    latitude,
    longitude,
    bloodGroup,
    hospitalName,
    bankName,
    address,
  } = req.body ?? {};

  const trimmedName = typeof fullName === "string" ? fullName.trim() : "";
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const trimmedPhone = typeof phone === "string" ? phone.trim() : "";
  const rawPassword = typeof password === "string" ? password : "";
  const trimmedCity =
    typeof city === "string" && city.trim() ? city.trim() : null;

  if (!trimmedName || !normalizedEmail || !trimmedPhone || !rawPassword) {
    res.status(400).json({
      error: "Full name, email, phone number, and password are required.",
    });
    return;
  }

  if (rawPassword.length < 6) {
    res
      .status(400)
      .json({ error: "Password must be at least 6 characters long." });
    return;
  }

  if (!USER_ROLES.includes(role)) {
    res.status(400).json({
      error: "Role must be one of: patient, donor, hospital, or blood_bank.",
    });
    return;
  }

  if (role === "donor" && !BLOOD_GROUPS.includes(bloodGroup)) {
    res.status(400).json({
      error: "Donors must select a valid blood group (e.g., O+, A-, AB+).",
    });
    return;
  }

  const parsedLat =
    typeof latitude === "number" && Number.isFinite(latitude) ? latitude : null;
  const parsedLng =
    typeof longitude === "number" && Number.isFinite(longitude)
      ? longitude
      : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const insertUserResult = await client.query<{ id: number }>(
      `INSERT INTO users (full_name, email, phone, password_hash, role, city, latitude, longitude)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        trimmedName,
        normalizedEmail,
        trimmedPhone,
        passwordHash,
        role,
        trimmedCity,
        parsedLat,
        parsedLng,
      ]
    );

    const userId = insertUserResult.rows[0].id;
    const trimmedAddress =
      typeof address === "string" && address.trim() ? address.trim() : null;

    if (role === "donor") {
      await client.query(
        `INSERT INTO donor_profiles (user_id, blood_group, is_available)
         VALUES ($1, $2, TRUE)`,
        [userId, bloodGroup]
      );
    } else if (role === "hospital") {
      const orgName =
        typeof hospitalName === "string" && hospitalName.trim()
          ? hospitalName.trim()
          : trimmedName;
      await client.query(
        `INSERT INTO hospitals (user_id, hospital_name, address)
         VALUES ($1, $2, $3)`,
        [userId, orgName, trimmedAddress]
      );
    } else if (role === "blood_bank") {
      const orgName =
        typeof bankName === "string" && bankName.trim()
          ? bankName.trim()
          : trimmedName;
      await client.query(
        `INSERT INTO blood_banks (user_id, bank_name, address, contact_phone)
         VALUES ($1, $2, $3, $4)`,
        [userId, orgName, trimmedAddress, trimmedPhone]
      );

      // Initialize all 8 blood groups with 0 units so blood banks can update stock right away.
      for (const group of BLOOD_GROUPS) {
        await client.query(
          `INSERT INTO blood_inventory (blood_bank_id, blood_group, units_available)
           VALUES ($1, $2, 0)`,
          [userId, group]
        );
      }
    }

    const publicUser = await fetchPublicUserById(userId, client);
    await client.query("COMMIT");

    const token = signAuthToken({
      id: userId,
      role,
      email: normalizedEmail,
    });

    res.status(201).json({ token, user: publicUser });
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    const pgError = error as { code?: string };
    if (pgError.code === "23505") {
      res
        .status(409)
        .json({ error: "An account with this email already exists." });
      return;
    }
    console.error("Registration failed:", error);
    res.status(500).json({ error: "Could not create account. Please try again." });
  } finally {
    client.release();
  }
});

router.post("/login", async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const rawPassword = typeof password === "string" ? password : "";

  if (!normalizedEmail || !rawPassword) {
    res.status(400).json({ error: "Email and password are required." });
    return;
  }

  try {
    const result = await pool.query<UserRow>(
      `SELECT id, email, password_hash, role
       FROM users
       WHERE email = $1`,
      [normalizedEmail]
    );

    const userRow = result.rows[0];
    if (!userRow) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const passwordMatches = await bcrypt.compare(
      rawPassword,
      userRow.password_hash
    );
    if (!passwordMatches) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const publicUser = await fetchPublicUserById(userRow.id);
    const token = signAuthToken({
      id: userRow.id,
      role: userRow.role,
      email: userRow.email,
    });

    res.json({ token, user: publicUser });
  } catch (error) {
    console.error("Login failed:", error);
    res.status(500).json({ error: "Could not log in. Please try again." });
  }
});

router.get("/me", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }

    const publicUser = await fetchPublicUserById(userId);
    if (!publicUser) {
      res.status(404).json({ error: "User account not found." });
      return;
    }

    res.json({ user: publicUser });
  } catch (error) {
    console.error("Fetching current user failed:", error);
    res.status(500).json({ error: "Could not load user profile." });
  }
});

export default router;
