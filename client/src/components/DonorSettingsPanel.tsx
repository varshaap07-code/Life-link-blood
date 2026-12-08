import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "../api";
import { BLOOD_GROUPS, BloodGroup, DonorProfileInfo } from "../types";

interface DonorSettingsPanelProps {
  onProfileSaved?: () => void;
}

export function DonorSettingsPanel({ onProfileSaved }: DonorSettingsPanelProps) {
  const [donor, setDonor] = useState<DonorProfileInfo | null>(null);
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>("O+");
  const [lastDonatedAt, setLastDonatedAt] = useState("");
  const [city, setCity] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiRequest<{ donor: DonorProfileInfo }>("/api/donors/me");
        setDonor(res.donor);
        setBloodGroup(res.donor.bloodGroup);
        setLastDonatedAt(res.donor.lastDonatedAt ?? "");
        setCity(res.donor.city ?? "");
        setLatitude(res.donor.latitude);
        setLongitude(res.donor.longitude);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load donor profile.");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const toggleAvailability = async () => {
    if (!donor) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ donor: DonorProfileInfo }>("/api/donors/me", {
        method: "PATCH",
        body: JSON.stringify({ isAvailable: !donor.isAvailable }),
      });
      setDonor(res.donor);
      setMessage(
        res.donor.isAvailable
          ? "You are now marked Available for emergency requests."
          : "You are now marked Unavailable."
      );
      onProfileSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update availability.");
    } finally {
      setSaving(false);
    }
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setError("Browser geolocation is not supported on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setMessage("Coordinates captured—click Save Donor Details to keep them.");
      },
      () => {
        setError("Location permission denied.");
      }
    );
  };

  const handleSaveDetails = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ donor: DonorProfileInfo }>("/api/donors/me", {
        method: "PATCH",
        body: JSON.stringify({
          bloodGroup,
          lastDonatedAt: lastDonatedAt || null,
          city,
          latitude,
          longitude,
        }),
      });
      setDonor(res.donor);
      setMessage("Donor profile saved successfully.");
      onProfileSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save donor details.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p>Loading donor controls...</p>;
  }

  if (!donor) {
    return <p className="error-banner">{error || "Donor profile not found."}</p>;
  }

  return (
    <div className="panel-stack">
      <div className="availability-banner">
        <div>
          <h3>Donation Availability Status</h3>
          <p className="muted">
            When Available, nearby hospitals and patients can match with you in
            emergencies.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void toggleAvailability()}
          className={`toggle-btn ${donor.isAvailable ? "is-on" : "is-off"}`}
        >
          {donor.isAvailable ? "Available to Donate" : "Currently Unavailable"}
        </button>
      </div>

      <form className="auth-form" onSubmit={(e) => void handleSaveDetails(e)}>
        <div className="field-grid">
          <div className="field">
            <label htmlFor="donorBloodGroup">Blood Group</label>
            <select
              id="donorBloodGroup"
              value={bloodGroup}
              onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
            >
              {BLOOD_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="lastDonatedAt">Last Donated Date (optional)</label>
            <input
              id="lastDonatedAt"
              type="date"
              value={lastDonatedAt}
              onChange={(e) => setLastDonatedAt(e.target.value)}
            />
          </div>
        </div>

        <div className="field-grid">
          <div className="field">
            <label htmlFor="donorCity">City</label>
            <input
              id="donorCity"
              type="text"
              placeholder="e.g., Bengaluru"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>

          <div className="field">
            <label>GPS Location</label>
            <button
              type="button"
              className="secondary-btn"
              onClick={handleUseLocation}
            >
              Update GPS Coordinates
            </button>
            {latitude !== null && longitude !== null && (
              <small className="hint">
                Saved: {latitude.toFixed(4)}, {longitude.toFixed(4)}
              </small>
            )}
          </div>
        </div>

        {message && <p className="success-banner">{message}</p>}
        {error && <p className="error-banner">{error}</p>}

        <button type="submit" className="primary-btn" disabled={saving}>
          {saving ? "Saving..." : "Save Donor Details"}
        </button>
      </form>
    </div>
  );
}
