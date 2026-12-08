import { useCallback, useEffect, useState } from "react";
import {
  apiRequest,
  clearStoredToken,
  getApiUrl,
  getStoredToken,
  setStoredToken,
} from "./api";
import { AuthForm } from "./components/AuthForm";
import { BloodBankDirectory } from "./components/BloodBankDirectory";
import { DashboardShell } from "./components/DashboardShell";
import { InstallAppBanner } from "./components/InstallAppBanner";
import { HealthResponse, PublicUser } from "./types";

type GuestView = "auth" | "blood_banks";

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [guestView, setGuestView] = useState<GuestView>("auth");

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const data = await apiRequest<{ user: PublicUser }>("/api/auth/me");
      setUser(data.user);
    } catch {
      clearStoredToken();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const healthRes = await fetch(getApiUrl("/api/health"));
        if (healthRes.ok) {
          const data: HealthResponse = await healthRes.json();
          setHealth(data);
        }
      } catch {
        setHealth(null);
      }
      await refreshUser();
      setLoadingSession(false);
    };
    void loadInitial();
  }, [refreshUser]);

  const handleAuthSuccess = (token: string, loggedInUser: PublicUser) => {
    setStoredToken(token);
    setUser(loggedInUser);
  };

  const handleLogout = () => {
    clearStoredToken();
    setUser(null);
  };

  return (
    <main className="page">
      <section className="hero">
        <div className="hero-top">
          <span className="badge">
            Phase 6 — Live Request Tracking
          </span>
          {health && (
            <span
              className={`status-chip ${health.database.connected ? "ok" : "warn"}`}
            >
              API: Online &middot; DB:{" "}
              {health.database.connected ? "Connected" : "Offline"}
            </span>
          )}
        </div>
        <h1>LifeLink Blood</h1>
        <p>
          Connecting Patients, Blood Donors, Hospitals, and Blood Banks in real
          time.
        </p>
      </section>

      <InstallAppBanner />

      {loadingSession ? (
        <section className="card">
          <p>Loading your session...</p>
        </section>
      ) : user ? (
        <DashboardShell
          user={user}
          onLogout={handleLogout}
          onRefreshUser={() => void refreshUser()}
        />
      ) : (
        <div className="panel-stack">
          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${guestView === "auth" ? "active" : ""}`}
              onClick={() => setGuestView("auth")}
            >
              Sign In / Create Account
            </button>
            <button
              type="button"
              className={`nav-tab ${guestView === "blood_banks" ? "active" : ""}`}
              onClick={() => setGuestView("blood_banks")}
            >
              Blood Banks Directory
            </button>
          </nav>

          {guestView === "auth" ? (
            <AuthForm onSuccess={handleAuthSuccess} />
          ) : (
            <BloodBankDirectory />
          )}
        </div>
      )}
    </main>
  );
}
