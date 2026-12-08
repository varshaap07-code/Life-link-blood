import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";
import { PublicUser, RequestSummary, ROLE_LABELS } from "../types";
import { AvailableDonorsPanel } from "./AvailableDonorsPanel";
import { BloodBankDirectory } from "./BloodBankDirectory";
import { BloodBankManagerPanel } from "./BloodBankManagerPanel";
import { DonorSettingsPanel } from "./DonorSettingsPanel";
import { EmergencyRequestPanel } from "./EmergencyRequestPanel";
import { NotificationsPanel } from "./NotificationsPanel";

interface DashboardShellProps {
  user: PublicUser;
  onLogout: () => void;
  onRefreshUser: () => void;
}

type DashboardTab =
  | "overview"
  | "requests"
  | "notifications"
  | "blood_banks"
  | "donors";

export function DashboardShell({
  user,
  onLogout,
  onRefreshUser,
}: DashboardShellProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [unreadCount, setUnreadCount] = useState(0);
  const [summary, setSummary] = useState<RequestSummary | null>(null);

  const refreshCounts = useCallback(async () => {
    try {
      const [notifRes, summaryRes] = await Promise.all([
        apiRequest<{ unreadCount: number }>("/api/notifications"),
        apiRequest<{ summary: RequestSummary }>("/api/requests/summary"),
      ]);
      setUnreadCount(notifRes.unreadCount);
      setSummary(summaryRes.summary);
    } catch {
      // Ignore transient polling failures
    }
  }, []);

  useEffect(() => {
    void refreshCounts();
  }, [refreshCounts]);

  return (
    <div className="panel-stack">
      <nav className="nav-tabs">
        <button
          type="button"
          className={`nav-tab ${activeTab === "overview" ? "active" : ""}`}
          onClick={() => setActiveTab("overview")}
        >
          My Dashboard
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "requests" ? "active" : ""}`}
          onClick={() => setActiveTab("requests")}
        >
          Emergency &amp; Tracking
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "notifications" ? "active" : ""}`}
          onClick={() => setActiveTab("notifications")}
        >
          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "blood_banks" ? "active" : ""}`}
          onClick={() => setActiveTab("blood_banks")}
        >
          Blood Banks Directory
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === "donors" ? "active" : ""}`}
          onClick={() => setActiveTab("donors")}
        >
          Available Donors
        </button>
      </nav>

      {activeTab === "overview" && (
        <section className="card">
          <div className="dashboard-header">
            <div>
              <span className="pill ok">{ROLE_LABELS[user.role]}</span>
              <h2 style={{ marginTop: "0.5rem", marginBottom: "0.25rem" }}>
                Welcome, {user.fullName}
              </h2>
              <p className="muted">
                {user.email} &middot; {user.phone}
                {user.city ? ` · ${user.city}` : ""}
              </p>
            </div>
            <button className="secondary-btn" onClick={onLogout}>
              Sign Out
            </button>
          </div>

          {summary && (
            <div className="stats-grid">
              <div className="stat-card">
                <span className="stat-value">{summary.searching}</span>
                <span className="stat-label">Active Searching</span>
              </div>
              <div className="stat-card">
                <span className="stat-value">{summary.matched}</span>
                <span className="stat-label">Matched</span>
              </div>
              <div className="stat-card">
                <span className="stat-value">{summary.fulfilled}</span>
                <span className="stat-label">Fulfilled</span>
              </div>
              <div className="stat-card">
                <span className="stat-value">{unreadCount}</span>
                <span className="stat-label">Unread Alerts</span>
              </div>
            </div>
          )}

          {user.role === "donor" && (
            <DonorSettingsPanel onProfileSaved={onRefreshUser} />
          )}

          {user.role === "blood_bank" && (
            <BloodBankManagerPanel onProfileSaved={onRefreshUser} />
          )}

          {user.role === "hospital" && user.hospitalProfile && (
            <div className="profile-box">
              <h3>Hospital Profile</h3>
              <p>
                <strong>Hospital Name:</strong>{" "}
                {user.hospitalProfile.hospitalName}
              </p>
              {user.hospitalProfile.address && (
                <p>
                  <strong>Address:</strong> {user.hospitalProfile.address}
                </p>
              )}
              <button
                type="button"
                className="primary-btn"
                style={{ marginTop: "0.85rem" }}
                onClick={() => setActiveTab("requests")}
              >
                Open Emergency &amp; Tracking
              </button>
            </div>
          )}

          {user.role === "patient" && (
            <div className="profile-box">
              <h3>Patient Account Ready</h3>
              <p>
                Create an Emergency Blood Request to notify compatible nearby
                donors via In-App &amp; SMS alerts and track progress live.
              </p>
              <button
                type="button"
                className="primary-btn"
                style={{ marginTop: "0.85rem" }}
                onClick={() => setActiveTab("requests")}
              >
                Open Emergency &amp; Tracking
              </button>
            </div>
          )}
        </section>
      )}

      {activeTab === "requests" && (
        <EmergencyRequestPanel
          user={user}
          onDataChanged={() => void refreshCounts()}
        />
      )}
      {activeTab === "notifications" && (
        <NotificationsPanel onUnreadCountChange={setUnreadCount} />
      )}
      {activeTab === "blood_banks" && <BloodBankDirectory />}
      {activeTab === "donors" && <AvailableDonorsPanel />}
    </div>
  );
}
