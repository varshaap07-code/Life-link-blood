import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";
import { NotificationItem } from "../types";

interface NotificationsPanelProps {
  onUnreadCountChange: (count: number) => void;
}

export function NotificationsPanel({
  onUnreadCountChange,
}: NotificationsPanelProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [smsLogs, setSmsLogs] = useState<NotificationItem[]>([]);
  const [smsMode, setSmsMode] = useState("mock");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inAppRes, smsRes] = await Promise.all([
        apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
          "/api/notifications"
        ),
        apiRequest<{ smsMode: string; smsLogs: NotificationItem[] }>(
          "/api/notifications/sms-log"
        ),
      ]);
      setNotifications(inAppRes.notifications);
      onUnreadCountChange(inAppRes.unreadCount);
      setSmsMode(smsRes.smsMode);
      setSmsLogs(smsRes.smsLogs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load notifications."
      );
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleMarkRead = async (id: number) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        onUnreadCountChange(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update notification."
      );
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest("/api/notifications/read-all", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadCountChange(0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not mark all notifications read."
      );
    }
  };

  return (
    <div className="panel-stack">
      <section className="card">
        <div className="directory-card-header" style={{ marginBottom: "1rem" }}>
          <div>
            <h2>In-App Notifications</h2>
            <p className="muted">
              Real-time alerts for matched requests, search expansions, and
              donor confirmations.
            </p>
          </div>
          <div className="inline-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void loadAll()}
            >
              Refresh
            </button>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                className="primary-btn"
                onClick={() => void handleMarkAllRead()}
              >
                Mark All Read
              </button>
            )}
          </div>
        </div>

        {loading && <p>Loading notifications...</p>}
        {error && <p className="error-banner">{error}</p>}
        {!loading && !error && notifications.length === 0 && (
          <p className="muted">No in-app notifications yet.</p>
        )}

        <div className="directory-list">
          {notifications.map((n) => (
            <article
              key={n.id}
              className={`directory-card ${n.isRead ? "" : "unread-card"}`}
            >
              <div className="directory-card-header">
                <div>
                  <p>{n.message}</p>
                  <small className="muted">
                    {new Date(n.createdAt).toLocaleString()}
                  </small>
                </div>
                {!n.isRead ? (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => void handleMarkRead(n.id)}
                  >
                    Mark Read
                  </button>
                ) : (
                  <span className="stock-badge empty">Read</span>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="directory-card-header" style={{ marginBottom: "1rem" }}>
          <div>
            <h2>SMS Alerts Log</h2>
            <p className="muted">
              Shows SMS alerts triggered for your requests and account.
            </p>
          </div>
          <span className="pill ok">SMS Mode: {smsMode}</span>
        </div>

        {!loading && smsLogs.length === 0 && (
          <p className="muted">No SMS alerts sent yet.</p>
        )}

        <div className="directory-list">
          {smsLogs.map((sms) => (
            <article key={sms.id} className="directory-card sms-card">
              <div className="directory-card-header">
                <strong>
                  To: {sms.recipientName || "Recipient"} (
                  {sms.recipientPhone || "No phone"})
                </strong>
                <small className="muted">
                  {new Date(sms.createdAt).toLocaleString()}
                </small>
              </div>
              <p style={{ marginTop: "0.35rem" }}>{sms.message}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
