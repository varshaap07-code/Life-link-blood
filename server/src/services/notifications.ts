import { pool } from "../db";

export interface NotificationTarget {
  userId: number;
  phone: string;
}

async function sendSmsAlert(phone: string, body: string): Promise<void> {
  const mode = process.env.SMS_MODE || "mock";
  if (mode !== "twilio") {
    console.log(`[MOCK SMS -> ${phone}]: ${body}`);
    return;
  }

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;

  if (!sid || !token || !from) {
    console.warn(
      `[SMS FALLBACK -> ${phone}]: Twilio env vars missing. Message: ${body}`
    );
    return;
  }

  const credentials = Buffer.from(`${sid}:${token}`).toString("base64");
  const formBody = new URLSearchParams({
    To: phone,
    From: from,
    Body: body,
  });

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formBody.toString(),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    console.error(`Twilio SMS failed (${response.status}):`, errText);
  }
}

/**
 * Inserts an in-app and/or SMS notification record (avoiding duplicate
 * notifications for the same user, request, and channel when deduplicate=true).
 */
export async function createNotification(options: {
  userId: number;
  phone?: string;
  requestId?: number | null;
  channels: Array<"in_app" | "sms">;
  message: string;
  deduplicateByRequest?: boolean;
}): Promise<boolean> {
  const {
    userId,
    phone,
    requestId = null,
    channels,
    message,
    deduplicateByRequest = false,
  } = options;

  let createdAny = false;

  for (const channel of channels) {
    if (deduplicateByRequest && requestId !== null) {
      const existing = await pool.query<{ id: number }>(
        `SELECT id FROM notifications
         WHERE user_id = $1 AND request_id = $2 AND channel = $3
         LIMIT 1`,
        [userId, requestId, channel]
      );
      if (existing.rows.length > 0) {
        continue;
      }
    }

    await pool.query(
      `INSERT INTO notifications (user_id, request_id, channel, message)
       VALUES ($1, $2, $3, $4)`,
      [userId, requestId, channel, message]
    );
    createdAny = true;

    if (channel === "sms" && phone) {
      await sendSmsAlert(phone, message);
    }
  }

  return createdAny;
}

/**
 * Notifies matched donors for an emergency blood request via both in-app and SMS,
 * skipping donors who already received an alert for this request.
 */
export async function notifyMatchedDonors(
  donors: NotificationTarget[],
  requestInfo: {
    id: number;
    bloodGroup: string;
    unitsNeeded: number;
    urgency: string;
    patientName: string;
    hospitalName: string;
    city: string | null;
    searchRadiusKm: number;
  }
): Promise<number> {
  const locationText = requestInfo.city ? ` in ${requestInfo.city}` : "";
  const message = `LifeLink ${requestInfo.urgency.toUpperCase()}: ${requestInfo.bloodGroup} blood (${requestInfo.unitsNeeded} unit(s)) needed for ${requestInfo.patientName} at ${requestInfo.hospitalName}${locationText} (within ${requestInfo.searchRadiusKm} km).`;

  let newlyNotified = 0;
  for (const donor of donors) {
    const sent = await createNotification({
      userId: donor.userId,
      phone: donor.phone,
      requestId: requestInfo.id,
      channels: ["in_app", "sms"],
      message,
      deduplicateByRequest: true,
    });
    if (sent) {
      newlyNotified += 1;
    }
  }
  return newlyNotified;
}
