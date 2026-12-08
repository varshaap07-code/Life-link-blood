import { FormEvent, useState } from "react";
import { apiRequest } from "../api";
import {
  AuthResponse,
  BLOOD_GROUPS,
  BloodGroup,
  PublicUser,
  ROLE_LABELS,
  USER_ROLES,
  UserRole,
} from "../types";

interface AuthFormProps {
  onSuccess: (token: string, user: PublicUser) => void;
}

type AuthMode = "login" | "register";

export function AuthForm({ onSuccess }: AuthFormProps) {
  const [mode, setMode] = useState<AuthMode>("register");
  const [role, setRole] = useState<UserRole>("patient");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("");
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>("O+");
  const [orgName, setOrgName] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locationHint, setLocationHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setLocationHint("Browser geolocation is not supported on this device.");
      return;
    }
    setLocationHint("Getting current location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setLocationHint(
          `Saved coordinates (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
        );
      },
      () => {
        setLocationHint("Location permission denied — you can still enter your city.");
      }
    );
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const result = await apiRequest<AuthResponse>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        onSuccess(result.token, result.user);
        return;
      }

      const payload: Record<string, unknown> = {
        fullName,
        email,
        phone,
        password,
        role,
        city,
        latitude,
        longitude,
      };

      if (role === "donor") {
        payload.bloodGroup = bloodGroup;
      } else if (role === "hospital") {
        payload.hospitalName = orgName || fullName;
        payload.address = address;
      } else if (role === "blood_bank") {
        payload.bankName = orgName || fullName;
        payload.address = address;
      }

      const result = await apiRequest<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      onSuccess(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card">
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${mode === "register" ? "active" : ""}`}
          onClick={() => {
            setMode("register");
            setError(null);
          }}
        >
          Create Account
        </button>
        <button
          type="button"
          className={`tab-btn ${mode === "login" ? "active" : ""}`}
          onClick={() => {
            setMode("login");
            setError(null);
          }}
        >
          Sign In
        </button>
      </div>

      <form className="auth-form" onSubmit={(e) => void handleSubmit(e)}>
        {mode === "register" && (
          <>
            <div className="field">
              <label>I am registering as a:</label>
              <div className="role-picker">
                {USER_ROLES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`role-chip ${role === item ? "selected" : ""}`}
                    onClick={() => setRole(item)}
                  >
                    {ROLE_LABELS[item]}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="fullName">
                  {role === "hospital" || role === "blood_bank"
                    ? "Contact Person Name"
                    : "Full Name"}
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  placeholder="e.g., Aarav Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="phone">Phone Number (for SMS alerts)</label>
                <input
                  id="phone"
                  type="tel"
                  required
                  placeholder="e.g., +919876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            {role === "donor" && (
              <div className="field">
                <label htmlFor="bloodGroup">Blood Group</label>
                <select
                  id="bloodGroup"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                >
                  {BLOOD_GROUPS.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(role === "hospital" || role === "blood_bank") && (
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="orgName">
                    {role === "hospital" ? "Hospital Name" : "Blood Bank Name"}
                  </label>
                  <input
                    id="orgName"
                    type="text"
                    required
                    placeholder={
                      role === "hospital"
                        ? "e.g., City Care Hospital"
                        : "e.g., Red Cross Central Bank"
                    }
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="address">Street Address</label>
                  <input
                    id="address"
                    type="text"
                    placeholder="e.g., 14 MG Road"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="field-grid">
              <div className="field">
                <label htmlFor="city">City</label>
                <input
                  id="city"
                  type="text"
                  placeholder="e.g., Bengaluru"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>

              <div className="field">
                <label>GPS Coordinates (optional)</label>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleUseLocation}
                >
                  Use My Current Location
                </button>
                {locationHint && <small className="hint">{locationHint}</small>}
              </div>
            </div>
          </>
        )}

        <div className="field-grid">
          <div className="field">
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </div>

        {error && <p className="error-banner">{error}</p>}

        <button className="primary-btn" type="submit" disabled={submitting}>
          {submitting
            ? "Please wait..."
            : mode === "register"
              ? `Create ${ROLE_LABELS[role]} Account`
              : "Sign In"}
        </button>
      </form>
    </section>
  );
}
