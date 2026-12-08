import { Router, Response } from "express";
import { pool } from "../db";
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from "../middleware/auth";
import { BLOOD_GROUPS, BloodGroup } from "../types/auth";

const router = Router();

interface DonorRow {
  user_id: number;
  full_name: string;
  phone: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  blood_group: BloodGroup;
  is_available: boolean;
  last_donated_at: Date | null;
  updated_at: Date;
}

function formatDonorRow(row: DonorRow) {
  return {
    userId: row.user_id,
    fullName: row.full_name,
    phone: row.phone,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    bloodGroup: row.blood_group,
    isAvailable: row.is_available,
    lastDonatedAt: row.last_donated_at
      ? row.last_donated_at.toISOString().slice(0, 10)
      : null,
    updatedAt: row.updated_at.toISOString(),
  };
}

async function getDonorProfileById(userId: number) {
  const result = await pool.query<DonorRow>(
    `SELECT u.id AS user_id, u.full_name, u.phone, u.city, u.latitude, u.longitude,
            d.blood_group, d.is_available, d.last_donated_at, d.updated_at
     FROM users u
     JOIN donor_profiles d ON d.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );
  return result.rows[0] ? formatDonorRow(result.rows[0]) : null;
}

router.get(
  "/me",
  requireAuth,
  requireRole("donor"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const donor = await getDonorProfileById(req.user!.userId);
      if (!donor) {
        res.status(404).json({ error: "Donor profile not found." });
        return;
      }
      res.json({ donor });
    } catch (error) {
      console.error("Failed to fetch donor profile:", error);
      res.status(500).json({ error: "Could not load donor profile." });
    }
  }
);

router.patch(
  "/me",
  requireAuth,
  requireRole("donor"),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const {
      isAvailable,
      bloodGroup,
      lastDonatedAt,
      city,
      latitude,
      longitude,
    } = req.body ?? {};

    if (
      bloodGroup !== undefined &&
      !BLOOD_GROUPS.includes(bloodGroup as BloodGroup)
    ) {
      res.status(400).json({ error: "Invalid blood group." });
      return;
    }

    if (isAvailable !== undefined && typeof isAvailable !== "boolean") {
      res
        .status(400)
        .json({ error: "isAvailable must be true or false." });
      return;
    }

    let parsedDate: string | null | undefined = undefined;
    if (lastDonatedAt === null || lastDonatedAt === "") {
      parsedDate = null;
    } else if (typeof lastDonatedAt === "string") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(lastDonatedAt)) {
        res
          .status(400)
          .json({ error: "lastDonatedAt must be in YYYY-MM-DD format." });
        return;
      }
      parsedDate = lastDonatedAt;
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      if (
        city !== undefined ||
        latitude !== undefined ||
        longitude !== undefined
      ) {
        const nextCity =
          typeof city === "string" ? city.trim() || null : undefined;
        const nextLat =
          typeof latitude === "number" && Number.isFinite(latitude)
            ? latitude
            : latitude === null
              ? null
              : undefined;
        const nextLng =
          typeof longitude === "number" && Number.isFinite(longitude)
            ? longitude
            : longitude === null
              ? null
              : undefined;

        await client.query(
          `UPDATE users
           SET city = COALESCE($1, city),
               latitude = CASE WHEN $2::boolean THEN $3 ELSE latitude END,
               longitude = CASE WHEN $4::boolean THEN $5 ELSE longitude END
           WHERE id = $6`,
          [
            nextCity === undefined ? null : nextCity,
            nextLat !== undefined,
            nextLat ?? null,
            nextLng !== undefined,
            nextLng ?? null,
            userId,
          ]
        );
      }

      await client.query(
        `UPDATE donor_profiles
         SET is_available = COALESCE($1, is_available),
             blood_group = COALESCE($2, blood_group),
             last_donated_at = CASE WHEN $3::boolean THEN $4::date ELSE last_donated_at END,
             updated_at = NOW()
         WHERE user_id = $5`,
        [
          isAvailable ?? null,
          bloodGroup ?? null,
          parsedDate !== undefined,
          parsedDate ?? null,
          userId,
        ]
      );

      await client.query("COMMIT");
      const donor = await getDonorProfileById(userId);
      res.json({ donor });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Failed to update donor profile:", error);
      res.status(500).json({ error: "Could not update donor profile." });
    } finally {
      client.release();
    }
  }
);

router.get("/available", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { bloodGroup, city } = req.query;

  const conditions: string[] = ["d.is_available = TRUE"];
  const params: unknown[] = [];

  if (typeof bloodGroup === "string" && BLOOD_GROUPS.includes(bloodGroup as BloodGroup)) {
    params.push(bloodGroup);
    conditions.push(`d.blood_group = $${params.length}`);
  }

  if (typeof city === "string" && city.trim()) {
    params.push(`%${city.trim()}%`);
    conditions.push(`u.city ILIKE $${params.length}`);
  }

  try {
    const result = await pool.query<DonorRow>(
      `SELECT u.id AS user_id, u.full_name, u.phone, u.city, u.latitude, u.longitude,
              d.blood_group, d.is_available, d.last_donated_at, d.updated_at
       FROM users u
       JOIN donor_profiles d ON d.user_id = u.id
       WHERE ${conditions.join(" AND ")}
       ORDER BY d.updated_at DESC
       LIMIT 100`,
      params
    );

    res.json({
      donors: result.rows.map((row) => ({
        userId: row.user_id,
        fullName: row.full_name,
        city: row.city,
        latitude: row.latitude,
        longitude: row.longitude,
        bloodGroup: row.blood_group,
        isAvailable: row.is_available,
        lastDonatedAt: row.last_donated_at
          ? row.last_donated_at.toISOString().slice(0, 10)
          : null,
        updatedAt: row.updated_at.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Failed to list available donors:", error);
    res.status(500).json({ error: "Could not load available donors." });
  }
});

export default router;
