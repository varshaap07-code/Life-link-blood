import { Router, Response } from "express";
import { pool } from "../db";
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from "../middleware/auth";
import {
  createNotification,
  notifyMatchedDonors,
} from "../services/notifications";
import { BLOOD_GROUPS, BloodGroup } from "../types/auth";
import {
  calculateDistanceKm,
  getCompatibleDonorGroups,
  getNextSearchRadiusKm,
  RADIUS_STEPS_KM,
} from "../utils/bloodMatching";

const router = Router();

const VALID_URGENCIES = ["emergency", "urgent", "normal"] as const;
type RequestUrgency = (typeof VALID_URGENCIES)[number];

const VALID_STATUSES = [
  "pending",
  "searching",
  "matched",
  "fulfilled",
  "cancelled",
] as const;
type RequestStatus = (typeof VALID_STATUSES)[number];

interface BloodRequestRow {
  id: number;
  requester_id: number;
  requester_name?: string;
  requester_phone?: string;
  patient_name: string;
  blood_group: BloodGroup;
  units_needed: number;
  urgency: RequestUrgency;
  hospital_name: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  search_radius_km: number;
  status: RequestStatus;
  matched_donor_id: number | null;
  matched_donor_name?: string | null;
  matched_donor_phone?: string | null;
  created_at: Date;
  updated_at: Date;
}

function formatRequestRow(row: BloodRequestRow) {
  return {
    id: row.id,
    requesterId: row.requester_id,
    requesterName: row.requester_name ?? null,
    patientName: row.patient_name,
    bloodGroup: row.blood_group,
    unitsNeeded: row.units_needed,
    urgency: row.urgency,
    hospitalName: row.hospital_name,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    searchRadiusKm: row.search_radius_km,
    status: row.status,
    matchedDonorId: row.matched_donor_id,
    matchedDonorName: row.matched_donor_name ?? null,
    matchedDonorPhone: row.matched_donor_phone ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function evaluateLocationMatch(
  reqLoc: {
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    radiusKm: number;
  },
  targetLoc: {
    city: string | null;
    latitude: number | null;
    longitude: number | null;
  }
): { included: boolean; distanceKm: number | null } {
  const hasBothCoords =
    reqLoc.latitude !== null &&
    reqLoc.longitude !== null &&
    targetLoc.latitude !== null &&
    targetLoc.longitude !== null;

  if (hasBothCoords) {
    const distanceKm = calculateDistanceKm(
      reqLoc.latitude!,
      reqLoc.longitude!,
      targetLoc.latitude!,
      targetLoc.longitude!
    );
    return { included: distanceKm <= reqLoc.radiusKm, distanceKm };
  }

  if (reqLoc.city && targetLoc.city) {
    const sameCity =
      reqLoc.city.trim().toLowerCase() === targetLoc.city.trim().toLowerCase();
    return { included: sameCity, distanceKm: null };
  }

  return { included: !reqLoc.city, distanceKm: null };
}

export async function findMatchesForRequest(reqRow: BloodRequestRow) {
  const compatibleGroups = getCompatibleDonorGroups(reqRow.blood_group);

  const donorRows = await pool.query<{
    user_id: number;
    full_name: string;
    phone: string;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    blood_group: BloodGroup;
  }>(
    `SELECT u.id AS user_id, u.full_name, u.phone, u.city, u.latitude, u.longitude,
            d.blood_group
     FROM users u
     JOIN donor_profiles d ON d.user_id = u.id
     WHERE d.is_available = TRUE
       AND d.blood_group = ANY($1::text[])
       AND u.id <> $2
       AND NOT EXISTS (
         SELECT 1 FROM request_responses rr
         WHERE rr.request_id = $3
           AND rr.donor_id = u.id
           AND rr.response = 'declined'
       )`,
    [compatibleGroups, reqRow.requester_id, reqRow.id]
  );

  const reqLoc = {
    city: reqRow.city,
    latitude: reqRow.latitude,
    longitude: reqRow.longitude,
    radiusKm: reqRow.search_radius_km,
  };

  const matchingDonors = donorRows.rows
    .map((d) => {
      const loc = evaluateLocationMatch(reqLoc, {
        city: d.city,
        latitude: d.latitude,
        longitude: d.longitude,
      });
      return {
        userId: d.user_id,
        fullName: d.full_name,
        phone: d.phone,
        city: d.city,
        bloodGroup: d.blood_group,
        distanceKm: loc.distanceKm,
        included: loc.included,
      };
    })
    .filter((d) => d.included)
    .sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return a.fullName.localeCompare(b.fullName);
    })
    .map(({ included: _included, ...donor }) => donor);

  const bankRows = await pool.query<{
    user_id: number;
    bank_name: string;
    address: string | null;
    contact_phone: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    blood_group: BloodGroup;
    units_available: number;
  }>(
    `SELECT b.user_id, b.bank_name, b.address, b.contact_phone,
            u.city, u.latitude, u.longitude,
            bi.blood_group, bi.units_available
     FROM blood_banks b
     JOIN users u ON u.id = b.user_id
     JOIN blood_inventory bi ON bi.blood_bank_id = b.user_id
     WHERE bi.blood_group = ANY($1::text[])
       AND bi.units_available > 0`,
    [compatibleGroups]
  );

  const bankMap = new Map<
    number,
    {
      userId: number;
      bankName: string;
      address: string | null;
      contactPhone: string | null;
      city: string | null;
      distanceKm: number | null;
      compatibleStock: Array<{ bloodGroup: BloodGroup; unitsAvailable: number }>;
    }
  >();

  for (const row of bankRows.rows) {
    const loc = evaluateLocationMatch(reqLoc, {
      city: row.city,
      latitude: row.latitude,
      longitude: row.longitude,
    });
    if (!loc.included) continue;

    const existing = bankMap.get(row.user_id);
    if (existing) {
      existing.compatibleStock.push({
        bloodGroup: row.blood_group,
        unitsAvailable: row.units_available,
      });
    } else {
      bankMap.set(row.user_id, {
        userId: row.user_id,
        bankName: row.bank_name,
        address: row.address,
        contactPhone: row.contact_phone,
        city: row.city,
        distanceKm: loc.distanceKm,
        compatibleStock: [
          { bloodGroup: row.blood_group, unitsAvailable: row.units_available },
        ],
      });
    }
  }

  const matchingBloodBanks = Array.from(bankMap.values()).sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    return a.bankName.localeCompare(b.bankName);
  });

  return {
    compatibleBloodGroups: compatibleGroups,
    matchingDonors,
    matchingBloodBanks,
  };
}

async function fetchRequestById(requestId: number) {
  const result = await pool.query<BloodRequestRow>(
    `SELECT br.*,
            req_u.full_name AS requester_name,
            req_u.phone AS requester_phone,
            don_u.full_name AS matched_donor_name,
            don_u.phone AS matched_donor_phone
     FROM blood_requests br
     JOIN users req_u ON req_u.id = br.requester_id
     LEFT JOIN users don_u ON don_u.id = br.matched_donor_id
     WHERE br.id = $1`,
    [requestId]
  );
  return result.rows[0] ?? null;
}

async function expandRequestRadius(reqRow: BloodRequestRow, nextRadius: number) {
  await pool.query(
    `UPDATE blood_requests
     SET search_radius_km = $1, updated_at = NOW()
     WHERE id = $2`,
    [nextRadius, reqRow.id]
  );

  const updatedRow = await fetchRequestById(reqRow.id);
  if (!updatedRow) {
    return null;
  }

  const matches = await findMatchesForRequest(updatedRow);
  const newlyNotifiedCount = await notifyMatchedDonors(matches.matchingDonors, {
    id: updatedRow.id,
    bloodGroup: updatedRow.blood_group,
    unitsNeeded: updatedRow.units_needed,
    urgency: updatedRow.urgency,
    patientName: updatedRow.patient_name,
    hospitalName: updatedRow.hospital_name,
    city: updatedRow.city,
    searchRadiusKm: updatedRow.search_radius_km,
  });

  await createNotification({
    userId: updatedRow.requester_id,
    requestId: updatedRow.id,
    channels: ["in_app"],
    message: `Search radius for Request #${updatedRow.id} (${updatedRow.patient_name}) expanded to ${nextRadius} km. Notified ${newlyNotifiedCount} new donor(s).`,
  });

  return {
    request: formatRequestRow(updatedRow),
    matches,
    newlyNotifiedCount,
  };
}

/**
 * Automatically expands active searching requests that have waited > 90 seconds
 * without a matched donor (5 -> 15 -> 30 -> 50 km).
 */
export async function expandStaleSearchingRequests(): Promise<void> {
  const stale = await pool.query<BloodRequestRow>(
    `SELECT * FROM blood_requests
     WHERE status = 'searching'
       AND matched_donor_id IS NULL
       AND search_radius_km < 50
       AND updated_at < NOW() - INTERVAL '90 seconds'`
  );

  for (const row of stale.rows) {
    const nextRadius = getNextSearchRadiusKm(row.search_radius_km);
    if (nextRadius !== null) {
      await expandRequestRadius(row, nextRadius);
    }
  }
}

router.post("/", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const requesterId = req.user!.userId;
  const {
    patientName,
    bloodGroup,
    unitsNeeded,
    urgency,
    hospitalName,
    city,
    latitude,
    longitude,
    searchRadiusKm,
  } = req.body ?? {};

  const trimmedPatient =
    typeof patientName === "string" ? patientName.trim() : "";
  const trimmedHospital =
    typeof hospitalName === "string" ? hospitalName.trim() : "";
  const trimmedCity =
    typeof city === "string" && city.trim() ? city.trim() : null;

  if (!trimmedPatient || !trimmedHospital) {
    res.status(400).json({
      error: "Patient name and hospital name are required.",
    });
    return;
  }

  if (!BLOOD_GROUPS.includes(bloodGroup)) {
    res.status(400).json({ error: "Please select a valid blood group." });
    return;
  }

  const parsedUnits = Number(unitsNeeded ?? 1);
  if (!Number.isInteger(parsedUnits) || parsedUnits < 1 || parsedUnits > 20) {
    res.status(400).json({
      error: "Units needed must be a whole number between 1 and 20.",
    });
    return;
  }

  const resolvedUrgency: RequestUrgency = VALID_URGENCIES.includes(urgency)
    ? urgency
    : "emergency";

  const resolvedRadius =
    typeof searchRadiusKm === "number" && searchRadiusKm > 0
      ? Math.min(50, Math.round(searchRadiusKm))
      : 5;

  const parsedLat =
    typeof latitude === "number" && Number.isFinite(latitude) ? latitude : null;
  const parsedLng =
    typeof longitude === "number" && Number.isFinite(longitude)
      ? longitude
      : null;

  try {
    const insertResult = await pool.query<{ id: number }>(
      `INSERT INTO blood_requests
        (requester_id, patient_name, blood_group, units_needed, urgency, hospital_name, city, latitude, longitude, search_radius_km, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'searching')
       RETURNING id`,
      [
        requesterId,
        trimmedPatient,
        bloodGroup,
        parsedUnits,
        resolvedUrgency,
        trimmedHospital,
        trimmedCity,
        parsedLat,
        parsedLng,
        resolvedRadius,
      ]
    );

    const reqRow = await fetchRequestById(insertResult.rows[0].id);
    if (!reqRow) {
      res.status(500).json({ error: "Failed to load created request." });
      return;
    }

    const matches = await findMatchesForRequest(reqRow);
    const newlyNotifiedCount = await notifyMatchedDonors(
      matches.matchingDonors,
      {
        id: reqRow.id,
        bloodGroup: reqRow.blood_group,
        unitsNeeded: reqRow.units_needed,
        urgency: reqRow.urgency,
        patientName: reqRow.patient_name,
        hospitalName: reqRow.hospital_name,
        city: reqRow.city,
        searchRadiusKm: reqRow.search_radius_km,
      }
    );

    res.status(201).json({
      request: formatRequestRow(reqRow),
      matches,
      newlyNotifiedCount,
    });
  } catch (error) {
    console.error("Failed to create blood request:", error);
    res.status(500).json({ error: "Could not create emergency blood request." });
  }
});

router.get("/", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { userId, role } = req.user!;

  try {
    let result;
    if (role === "patient") {
      result = await pool.query<BloodRequestRow>(
        `SELECT br.*, req_u.full_name AS requester_name,
                don_u.full_name AS matched_donor_name, don_u.phone AS matched_donor_phone
         FROM blood_requests br
         JOIN users req_u ON req_u.id = br.requester_id
         LEFT JOIN users don_u ON don_u.id = br.matched_donor_id
         WHERE br.requester_id = $1
         ORDER BY br.created_at DESC
         LIMIT 50`,
        [userId]
      );
    } else if (role === "donor") {
      result = await pool.query<BloodRequestRow>(
        `SELECT br.*, req_u.full_name AS requester_name,
                don_u.full_name AS matched_donor_name, don_u.phone AS matched_donor_phone
         FROM blood_requests br
         JOIN users req_u ON req_u.id = br.requester_id
         LEFT JOIN users don_u ON don_u.id = br.matched_donor_id
         WHERE NOT EXISTS (
           SELECT 1 FROM request_responses rr
           WHERE rr.request_id = br.id AND rr.donor_id = $1 AND rr.response = 'declined'
         )
         ORDER BY br.created_at DESC
         LIMIT 50`,
        [userId]
      );
    } else {
      result = await pool.query<BloodRequestRow>(
        `SELECT br.*, req_u.full_name AS requester_name,
                don_u.full_name AS matched_donor_name, don_u.phone AS matched_donor_phone
         FROM blood_requests br
         JOIN users req_u ON req_u.id = br.requester_id
         LEFT JOIN users don_u ON don_u.id = br.matched_donor_id
         ORDER BY br.created_at DESC
         LIMIT 50`
      );
    }

    res.json({ requests: result.rows.map(formatRequestRow) });
  } catch (error) {
    console.error("Failed to load blood requests:", error);
    res.status(500).json({ error: "Could not load blood requests." });
  }
});

async function buildRequestTracking(reqRow: BloodRequestRow) {
  const responsesRes = await pool.query<{
    response: "accepted" | "declined";
    donor_name: string;
    created_at: Date;
  }>(
    `SELECT rr.response, u.full_name AS donor_name, rr.created_at
     FROM request_responses rr
     JOIN users u ON u.id = rr.donor_id
     WHERE rr.request_id = $1
     ORDER BY rr.created_at ASC`,
    [reqRow.id]
  );

  const notifiedRes = await pool.query<{ cnt: number }>(
    `SELECT COUNT(DISTINCT user_id)::int AS cnt
     FROM notifications
     WHERE request_id = $1 AND user_id <> $2`,
    [reqRow.id, reqRow.requester_id]
  );

  const acceptedCount = responsesRes.rows.filter(
    (r) => r.response === "accepted"
  ).length;
  const declinedCount = responsesRes.rows.filter(
    (r) => r.response === "declined"
  ).length;

  let currentStageIndex = 1;
  if (reqRow.status === "pending") currentStageIndex = 0;
  else if (reqRow.status === "searching") currentStageIndex = 1;
  else if (reqRow.status === "matched") currentStageIndex = 2;
  else if (reqRow.status === "fulfilled") currentStageIndex = 3;

  const events: Array<{ label: string; timestamp: string; type: string }> = [
    {
      label: `Emergency request created for ${reqRow.patient_name} (${reqRow.blood_group}, ${reqRow.units_needed} unit(s)) at ${reqRow.hospital_name}`,
      timestamp: reqRow.created_at.toISOString(),
      type: "created",
    },
  ];

  for (const resp of responsesRes.rows) {
    events.push({
      label:
        resp.response === "accepted"
          ? `Donor ${resp.donor_name} accepted the request`
          : `Donor ${resp.donor_name} declined the request`,
      timestamp: resp.created_at.toISOString(),
      type: resp.response,
    });
  }

  if (reqRow.status === "fulfilled" || reqRow.status === "cancelled") {
    events.push({
      label:
        reqRow.status === "fulfilled"
          ? "Request marked as Fulfilled"
          : "Request was Cancelled",
      timestamp: reqRow.updated_at.toISOString(),
      type: reqRow.status,
    });
  }

  return {
    currentStageIndex,
    isCancelled: reqRow.status === "cancelled",
    radiusSteps: RADIUS_STEPS_KM.map((km) => ({
      km,
      reached: km <= reqRow.search_radius_km,
      isCurrent: km === reqRow.search_radius_km,
    })),
    responseSummary: {
      notifiedDonorsCount: notifiedRes.rows[0]?.cnt ?? 0,
      acceptedCount,
      declinedCount,
    },
    events,
  };
}

router.get("/summary", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { userId, role } = req.user!;
  try {
    const scopeClause =
      role === "patient" ? "WHERE requester_id = $1" : "";
    const params = role === "patient" ? [userId] : [];
    const result = await pool.query<{
      total: number;
      searching: number;
      matched: number;
      fulfilled: number;
    }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status IN ('pending', 'searching'))::int AS searching,
         COUNT(*) FILTER (WHERE status = 'matched')::int AS matched,
         COUNT(*) FILTER (WHERE status = 'fulfilled')::int AS fulfilled
       FROM blood_requests
       ${scopeClause}`,
      params
    );
    res.json({ summary: result.rows[0] });
  } catch (error) {
    console.error("Failed to fetch request summary:", error);
    res.status(500).json({ error: "Could not load summary." });
  }
});

router.get("/:id", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    res.status(400).json({ error: "Invalid request ID." });
    return;
  }

  try {
    const reqRow = await fetchRequestById(requestId);
    if (!reqRow) {
      res.status(404).json({ error: "Blood request not found." });
      return;
    }

    const [matches, tracking] = await Promise.all([
      findMatchesForRequest(reqRow),
      buildRequestTracking(reqRow),
    ]);
    res.json({
      request: formatRequestRow(reqRow),
      matches,
      tracking,
    });
  } catch (error) {
    console.error("Failed to fetch request details:", error);
    res.status(500).json({ error: "Could not load blood request details." });
  }
});

router.post(
  "/:id/expand",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: "Invalid request ID." });
      return;
    }

    try {
      const existing = await fetchRequestById(requestId);
      if (!existing) {
        res.status(404).json({ error: "Blood request not found." });
        return;
      }

      const canExpand =
        existing.requester_id === req.user!.userId ||
        req.user!.role === "hospital";
      if (!canExpand) {
        res.status(403).json({
          error: "Only the requester or a hospital can expand this search.",
        });
        return;
      }

      if (existing.status !== "searching" && existing.status !== "pending") {
        res.status(400).json({
          error: `Cannot expand a request that is already ${existing.status}.`,
        });
        return;
      }

      const nextRadius = getNextSearchRadiusKm(existing.search_radius_km);
      if (nextRadius === null) {
        res.status(400).json({
          error: "Search radius is already at the maximum (50 km).",
        });
        return;
      }

      const result = await expandRequestRadius(existing, nextRadius);
      res.json(result);
    } catch (error) {
      console.error("Failed to expand request search radius:", error);
      res.status(500).json({ error: "Could not expand search radius." });
    }
  }
);

router.post(
  "/:id/respond",
  requireAuth,
  requireRole("donor"),
  async (req: AuthenticatedRequest, res: Response) => {
    const requestId = Number(req.params.id);
    const donorId = req.user!.userId;
    const { action } = req.body ?? {};

    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: "Invalid request ID." });
      return;
    }

    if (action !== "accept" && action !== "decline") {
      res.status(400).json({ error: "Action must be 'accept' or 'decline'." });
      return;
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const reqResult = await client.query<BloodRequestRow>(
        `SELECT * FROM blood_requests WHERE id = $1 FOR UPDATE`,
        [requestId]
      );
      const reqRow = reqResult.rows[0];
      if (!reqRow) {
        await client.query("ROLLBACK");
        res.status(404).json({ error: "Blood request not found." });
        return;
      }

      if (reqRow.requester_id === donorId) {
        await client.query("ROLLBACK");
        res
          .status(400)
          .json({ error: "You cannot respond to your own blood request." });
        return;
      }

      const donorResult = await client.query<{
        full_name: string;
        phone: string;
        blood_group: BloodGroup;
      }>(
        `SELECT u.full_name, u.phone, d.blood_group
         FROM users u
         JOIN donor_profiles d ON d.user_id = u.id
         WHERE u.id = $1`,
        [donorId]
      );
      const donor = donorResult.rows[0];
      if (!donor) {
        await client.query("ROLLBACK");
        res.status(404).json({ error: "Donor profile not found." });
        return;
      }

      if (action === "accept") {
        if (reqRow.status !== "searching" && reqRow.status !== "pending") {
          await client.query("ROLLBACK");
          res.status(409).json({
            error: `This request is already ${reqRow.status}.`,
          });
          return;
        }

        const compatibleGroups = getCompatibleDonorGroups(reqRow.blood_group);
        if (!compatibleGroups.includes(donor.blood_group)) {
          await client.query("ROLLBACK");
          res.status(400).json({
            error: `Your blood group (${donor.blood_group}) is not compatible with ${reqRow.blood_group}.`,
          });
          return;
        }

        await client.query(
          `UPDATE blood_requests
           SET status = 'matched', matched_donor_id = $1, updated_at = NOW()
           WHERE id = $2`,
          [donorId, requestId]
        );
      }

      await client.query(
        `INSERT INTO request_responses (request_id, donor_id, response)
         VALUES ($1, $2, $3)
         ON CONFLICT (request_id, donor_id)
         DO UPDATE SET response = EXCLUDED.response, created_at = NOW()`,
        [requestId, donorId, action === "accept" ? "accepted" : "declined"]
      );

      await client.query(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE user_id = $1 AND request_id = $2`,
        [donorId, requestId]
      );

      await client.query("COMMIT");

      const updated = await fetchRequestById(requestId);
      if (action === "accept" && updated) {
        await createNotification({
          userId: updated.requester_id,
          phone: updated.requester_phone,
          requestId: updated.id,
          channels: ["in_app", "sms"],
          message: `Good news! Donor ${donor.full_name} (${donor.blood_group}, ${donor.phone}) accepted Request #${updated.id} for ${updated.patient_name}.`,
        });
      }

      res.json({
        request: updated ? formatRequestRow(updated) : null,
        action,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Failed to record donor response:", error);
      res.status(500).json({ error: "Could not record donor response." });
    } finally {
      client.release();
    }
  }
);

router.patch(
  "/:id/status",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const requestId = Number(req.params.id);
    const { status } = req.body ?? {};

    if (!Number.isInteger(requestId) || requestId <= 0) {
      res.status(400).json({ error: "Invalid request ID." });
      return;
    }

    if (!VALID_STATUSES.includes(status)) {
      res.status(400).json({ error: "Invalid request status." });
      return;
    }

    try {
      const existing = await fetchRequestById(requestId);
      if (!existing) {
        res.status(404).json({ error: "Blood request not found." });
        return;
      }

      const canModify =
        existing.requester_id === req.user!.userId ||
        req.user!.role === "hospital";
      if (!canModify) {
        res.status(403).json({
          error: "Only the requester or a hospital can update this request status.",
        });
        return;
      }

      await pool.query(
        `UPDATE blood_requests
         SET status = $1, updated_at = NOW()
         WHERE id = $2`,
        [status, requestId]
      );

      const updated = await fetchRequestById(requestId);
      res.json({ request: formatRequestRow(updated!) });
    } catch (error) {
      console.error("Failed to update request status:", error);
      res.status(500).json({ error: "Could not update request status." });
    }
  }
);

export default router;
