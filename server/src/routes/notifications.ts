import { Router, Response } from "express";
import { pool } from "../db";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";

const router = Router();

interface NotificationRow {
  id: number;
  user_id: number;
  request_id: number | null;
  channel: "in_app" | "sms";
  message: string;
  is_read: boolean;
  created_at: Date;
  recipient_name?: string;
  recipient_phone?: string;
}

function formatNotification(row: NotificationRow) {
  return {
    id: row.id,
    userId: row.user_id,
    requestId: row.request_id,
    channel: row.channel,
    message: row.message,
    isRead: row.is_read,
    createdAt: row.created_at.toISOString(),
    recipientName: row.recipient_name ?? null,
    recipientPhone: row.recipient_phone ?? null,
  };
}

router.get("/", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.userId;

  try {
    const result = await pool.query<NotificationRow>(
      `SELECT id, user_id, request_id, channel, message, is_read, created_at
       FROM notifications
       WHERE user_id = $1 AND channel = 'in_app'
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );

    const unreadCount = result.rows.filter((r) => !r.is_read).length;
    res.json({
      notifications: result.rows.map(formatNotification),
      unreadCount,
    });
  } catch (error) {
    console.error("Failed to fetch notifications:", error);
    res.status(500).json({ error: "Could not load notifications." });
  }
});

router.get(
  "/sms-log",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;

    try {
      const result = await pool.query<NotificationRow>(
        `SELECT n.id, n.user_id, n.request_id, n.channel, n.message, n.is_read, n.created_at,
                u.full_name AS recipient_name, u.phone AS recipient_phone
         FROM notifications n
         JOIN users u ON u.id = n.user_id
         WHERE n.channel = 'sms'
           AND (
             n.user_id = $1
             OR n.request_id IN (
               SELECT id FROM blood_requests WHERE requester_id = $1
             )
           )
         ORDER BY n.created_at DESC
         LIMIT 50`,
        [userId]
      );

      res.json({
        smsMode: process.env.SMS_MODE || "mock",
        smsLogs: result.rows.map(formatNotification),
      });
    } catch (error) {
      console.error("Failed to fetch SMS log:", error);
      res.status(500).json({ error: "Could not load SMS log." });
    }
  }
);

router.patch(
  "/:id/read",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const notificationId = Number(req.params.id);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      res.status(400).json({ error: "Invalid notification ID." });
      return;
    }

    try {
      const result = await pool.query<NotificationRow>(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, request_id, channel, message, is_read, created_at`,
        [notificationId, req.user!.userId]
      );

      if (result.rows.length === 0) {
        res.status(404).json({ error: "Notification not found." });
        return;
      }

      res.json({ notification: formatNotification(result.rows[0]) });
    } catch (error) {
      console.error("Failed to mark notification read:", error);
      res.status(500).json({ error: "Could not update notification." });
    }
  }
);

router.post(
  "/read-all",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      await pool.query(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE user_id = $1 AND channel = 'in_app' AND is_read = FALSE`,
        [req.user!.userId]
      );
      res.json({ ok: true });
    } catch (error) {
      console.error("Failed to mark all notifications read:", error);
      res.status(500).json({ error: "Could not mark notifications read." });
    }
  }
);

export default router;
