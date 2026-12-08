import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "../api";
import { BLOOD_GROUPS, BloodBankInfo, BloodGroup } from "../types";

interface BloodBankManagerPanelProps {
  onProfileSaved?: () => void;
}

export function BloodBankManagerPanel({
  onProfileSaved,
}: BloodBankManagerPanelProps) {
  const [bank, setBank] = useState<BloodBankInfo | null>(null);
  const [bankName, setBankName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [unitsMap, setUnitsMap] = useState<Record<BloodGroup, number>>({
    "A+": 0,
    "A-": 0,
    "B+": 0,
    "B-": 0,
    "AB+": 0,
    "AB-": 0,
    "O+": 0,
    "O-": 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncFromBank = (data: BloodBankInfo) => {
    setBank(data);
    setBankName(data.bankName);
    setContactPhone(data.contactPhone ?? "");
    setAddress(data.address ?? "");
    setCity(data.city ?? "");
    const nextUnits: Record<BloodGroup, number> = {
      "A+": 0,
      "A-": 0,
      "B+": 0,
      "B-": 0,
      "AB+": 0,
      "AB-": 0,
      "O+": 0,
      "O-": 0,
    };
    for (const item of data.inventory) {
      nextUnits[item.bloodGroup] = item.unitsAvailable;
    }
    setUnitsMap(nextUnits);
  };

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiRequest<{ bloodBank: BloodBankInfo }>(
          "/api/blood-banks/me"
        );
        syncFromBank(res.bloodBank);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load blood bank."
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const handleSaveInfo = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ bloodBank: BloodBankInfo }>(
        "/api/blood-banks/me",
        {
          method: "PATCH",
          body: JSON.stringify({ bankName, contactPhone, address, city }),
        }
      );
      syncFromBank(res.bloodBank);
      setMessage("Blood bank details updated.");
      onProfileSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save details.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInventory = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const items = BLOOD_GROUPS.map((group) => ({
        bloodGroup: group,
        unitsAvailable: Math.max(0, Math.floor(Number(unitsMap[group]) || 0)),
      }));
      const res = await apiRequest<{ bloodBank: BloodBankInfo }>(
        "/api/blood-banks/me/inventory",
        {
          method: "PUT",
          body: JSON.stringify({ items }),
        }
      );
      syncFromBank(res.bloodBank);
      setMessage("Blood inventory saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update inventory."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p>Loading blood bank management...</p>;
  }

  if (!bank) {
    return (
      <p className="error-banner">{error || "Blood bank profile not found."}</p>
    );
  }

  return (
    <div className="panel-stack">
      <form className="auth-form" onSubmit={(e) => void handleSaveInfo(e)}>
        <h3>Blood Bank Information</h3>
        <div className="field-grid">
          <div className="field">
            <label htmlFor="bankName">Blood Bank Name</label>
            <input
              id="bankName"
              type="text"
              required
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="contactPhone">Contact Phone</label>
            <input
              id="contactPhone"
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </div>
        </div>

        <div className="field-grid">
          <div className="field">
            <label htmlFor="bankAddress">Address</label>
            <input
              id="bankAddress"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="bankCity">City</label>
            <input
              id="bankCity"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
        </div>

        <button type="submit" className="secondary-btn" disabled={saving}>
          Save Bank Info
        </button>
      </form>

      <hr className="divider" />

      <form className="auth-form" onSubmit={(e) => void handleSaveInventory(e)}>
        <h3>Blood Units Available</h3>
        <div className="inventory-edit-grid">
          {BLOOD_GROUPS.map((group) => (
            <div key={group} className="inventory-input-card">
              <label htmlFor={`unit-${group}`}>{group}</label>
              <input
                id={`unit-${group}`}
                type="number"
                min={0}
                value={unitsMap[group]}
                onChange={(e) =>
                  setUnitsMap((prev) => ({
                    ...prev,
                    [group]: Math.max(0, parseInt(e.target.value || "0", 10)),
                  }))
                }
              />
            </div>
          ))}
        </div>

        {message && <p className="success-banner">{message}</p>}
        {error && <p className="error-banner">{error}</p>}

        <button type="submit" className="primary-btn" disabled={saving}>
          {saving ? "Saving..." : "Save Blood Inventory"}
        </button>
      </form>
    </div>
  );
}
