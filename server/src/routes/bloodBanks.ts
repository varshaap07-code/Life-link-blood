import { Router, Request, Response } from "express";
import { pool } from "../db";
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from "../middleware/auth";
import { BLOOD_GROUPS, BloodGroup } from "../types/auth";

const router = Router();

interface BloodBankRow {
  user_id: number;
  bank_name: string;
  address: string | null;
  contact_phone: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface InventoryRow {
  blood_bank_id: number;
  blood_group: BloodGroup;
  units_available: number;
  updated_at: Date;
}

async function fetchInventoryMap(bankIds: number[]) {
  const map = new Map<
    number,
    Array<{ bloodGroup: BloodGroup; unitsAvailable: number; updatedAt: string }>
  >();

  if (bankIds.length === 0) {
    return map;
  }

  const invResult = await pool.query<InventoryRow>(
    `SELECT blood_bank_id, blood_group, units_available, updated_at
     FROM blood_inventory
     WHERE blood_bank_id = ANY($1::int[])
     ORDER BY blood_group`,
    [bankIds]
  );

  for (const row of invResult.rows) {
    const list = map.get(row.blood_bank_id) ?? [];
    list.push({
      bloodGroup: row.blood_group,
      unitsAvailable: row.units_available,
      updatedAt: row.updated_at.toISOString(),
    });
    map.set(row.blood_bank_id, list);
  }

  return map;
}

async function getBloodBankById(userId: number) {
  const result = await pool.query<BloodBankRow>(
    `SELECT b.user_id, b.bank_name, b.address, b.contact_phone,
            u.city, u.latitude, u.longitude
     FROM blood_banks b
     JOIN users u ON u.id = b.user_id
     WHERE b.user_id = $1`,
    [userId]
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  const invMap = await fetchInventoryMap([row.user_id]);
  return {
    userId: row.user_id,
    bankName: row.bank_name,
    address: row.address,
    contactPhone: row.contact_phone,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    inventory: invMap.get(row.user_id) ?? [],
  };
}

router.get("/", async (req: Request, res: Response) => {
  const { city, bloodGroup } = req.query;
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (typeof city === "string" && city.trim()) {
    params.push(`%${city.trim()}%`);
    conditions.push(`u.city ILIKE $${params.length}`);
  }

  if (
    typeof bloodGroup === "string" &&
    BLOOD_GROUPS.includes(bloodGroup as BloodGroup)
  ) {
    params.push(bloodGroup);
    conditions.push(
      `EXISTS (
        SELECT 1 FROM blood_inventory bi
        WHERE bi.blood_bank_id = b.user_id
          AND bi.blood_group = $${params.length}
          AND bi.units_available > 0
      )`
    );
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  try {
    const banksResult = await pool.query<BloodBankRow>(
      `SELECT b.user_id, b.bank_name, b.address, b.contact_phone,
              u.city, u.latitude, u.longitude
       FROM blood_banks b
       JOIN users u ON u.id = b.user_id
       ${whereClause}
       ORDER BY b.bank_name ASC
       LIMIT 100`,
      params
    );

    const bankIds = banksResult.rows.map((r) => r.user_id);
    const invMap = await fetchInventoryMap(bankIds);

    const bloodBanks = banksResult.rows.map((row) => ({
      userId: row.user_id,
      bankName: row.bank_name,
      address: row.address,
      contactPhone: row.contact_phone,
      city: row.city,
      latitude: row.latitude,
      longitude: row.longitude,
      inventory: invMap.get(row.user_id) ?? [],
    }));

    res.json({ bloodBanks });
  } catch (error) {
    console.error("Failed to list blood banks:", error);
    res.status(500).json({ error: "Could not load blood bank directory." });
  }
});

router.get(
  "/me",
  requireAuth,
  requireRole("blood_bank"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const bloodBank = await getBloodBankById(req.user!.userId);
      if (!bloodBank) {
        res.status(404).json({ error: "Blood bank profile not found." });
        return;
      }
      res.json({ bloodBank });
    } catch (error) {
      console.error("Failed to fetch blood bank profile:", error);
      res.status(500).json({ error: "Could not load blood bank profile." });
    }
  }
);

router.patch(
  "/me",
  requireAuth,
  requireRole("blood_bank"),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const { bankName, address, contactPhone, city, latitude, longitude } =
      req.body ?? {};

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      await client.query(
        `UPDATE blood_banks
         SET bank_name = COALESCE($1, bank_name),
             address = CASE WHEN $2::boolean THEN $3 ELSE address END,
             contact_phone = CASE WHEN $4::boolean THEN $5 ELSE contact_phone END
         WHERE user_id = $6`,
        [
          typeof bankName === "string" && bankName.trim()
            ? bankName.trim()
            : null,
          address !== undefined,
          typeof address === "string" ? address.trim() || null : null,
          contactPhone !== undefined,
          typeof contactPhone === "string" ? contactPhone.trim() || null : null,
          userId,
        ]
      );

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
           SET city = CASE WHEN $1::boolean THEN $2 ELSE city END,
               latitude = CASE WHEN $3::boolean THEN $4 ELSE latitude END,
               longitude = CASE WHEN $5::boolean THEN $6 ELSE longitude END
           WHERE id = $7`,
          [
            nextCity !== undefined,
            nextCity ?? null,
            nextLat !== undefined,
            nextLat ?? null,
            nextLng !== undefined,
            nextLng ?? null,
            userId,
          ]
        );
      }

      await client.query("COMMIT");
      const bloodBank = await getBloodBankById(userId);
      res.json({ bloodBank });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Failed to update blood bank profile:", error);
      res.status(500).json({ error: "Could not update blood bank details." });
    } finally {
      client.release();
    }
  }
);

router.put(
  "/me/inventory",
  requireAuth,
  requireRole("blood_bank"),
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;
    const rawItems = Array.isArray(req.body?.items)
      ? req.body.items
      : req.body?.bloodGroup !== undefined
        ? [req.body]
        : null;

    if (!rawItems || rawItems.length === 0) {
      res.status(400).json({
        error: "Provide inventory items with bloodGroup and unitsAvailable.",
      });
      return;
    }

    const validated: Array<{ bloodGroup: BloodGroup; unitsAvailable: number }> =
      [];
    for (const item of rawItems) {
      const group = item?.bloodGroup;
      const units = Number(item?.unitsAvailable);
      if (
        !BLOOD_GROUPS.includes(group) ||
        !Number.isInteger(units) ||
        units < 0
      ) {
        res.status(400).json({
          error:
            "Each item must have a valid bloodGroup and a non-negative whole number for unitsAvailable.",
        });
        return;
      }
      validated.push({ bloodGroup: group, unitsAvailable: units });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const item of validated) {
        await client.query(
          `INSERT INTO blood_inventory (blood_bank_id, blood_group, units_available, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (blood_bank_id, blood_group)
           DO UPDATE SET units_available = EXCLUDED.units_available, updated_at = NOW()`,
          [userId, item.bloodGroup, item.unitsAvailable]
        );
      }
      await client.query("COMMIT");

      const bloodBank = await getBloodBankById(userId);
      res.json({ bloodBank });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Failed to update blood inventory:", error);
      res.status(500).json({ error: "Could not update blood inventory." });
    } finally {
      client.release();
    }
  }
);

export default router;
