import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";
import {
  BLOOD_GROUPS,
  BloodGroup,
  BloodRequest,
  PublicUser,
  RequestMatches,
  RequestStatus,
  RequestTracking,
  RequestUrgency,
} from "../types";
import { RequestTrackerCard } from "./RequestTrackerCard";

interface EmergencyRequestPanelProps {
  user: PublicUser;
  onDataChanged?: () => void;
}

const RADIUS_STEPS = [5, 15, 30, 50];

function getNextRadius(current: number): number | null {
  return RADIUS_STEPS.find((step) => step > current) ?? null;
}

export function EmergencyRequestPanel({
  user,
  onDataChanged,
}: EmergencyRequestPanelProps) {
  const [patientName, setPatientName] = useState("");
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>("O+");
  const [unitsNeeded, setUnitsNeeded] = useState(1);
  const [urgency, setUrgency] = useState<RequestUrgency>("emergency");
  const [hospitalName, setHospitalName] = useState(
    user.hospitalProfile?.hospitalName ?? ""
  );
  const [city, setCity] = useState(user.city ?? "");
  const [latitude, setLatitude] = useState<number | null>(user.latitude);
  const [longitude, setLongitude] = useState<number | null>(user.longitude);
  const [locationHint, setLocationHint] = useState<string | null>(null);

  const [requests, setRequests] = useState<BloodRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | RequestStatus>("all");
  const [selectedRequest, setSelectedRequest] = useState<BloodRequest | null>(
    null
  );
  const [matches, setMatches] = useState<RequestMatches | null>(null);
  const [tracking, setTracking] = useState<RequestTracking | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await apiRequest<{ requests: BloodRequest[] }>(
        "/api/requests"
      );
      setRequests(res.requests);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load blood requests."
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleInspectMatches = useCallback(async (requestId: number) => {
    setError(null);
    try {
      const res = await apiRequest<{
        request: BloodRequest;
        matches: RequestMatches;
        tracking: RequestTracking;
      }>(`/api/requests/${requestId}`);
      setSelectedRequest(res.request);
      setMatches(res.matches);
      setTracking(res.tracking);
      setRequests((prev) =>
        prev.map((r) => (r.id === requestId ? res.request : r))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tracking.");
    }
  }, []);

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
          `GPS ready (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
        );
      },
      () => {
        setLocationHint("Location permission denied—matching will use city.");
      }
    );
  };

  const handleCreateRequest = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      const res = await apiRequest<{
        request: BloodRequest;
        matches: RequestMatches;
        newlyNotifiedCount: number;
      }>("/api/requests", {
        method: "POST",
        body: JSON.stringify({
          patientName,
          bloodGroup,
          unitsNeeded,
          urgency,
          hospitalName,
          city,
          latitude,
          longitude,
          searchRadiusKm: 5,
        }),
      });

      setRequests((prev) => [res.request, ...prev]);
      setPatientName("");
      setMessage(
        `Emergency request #${res.request.id} created! Found ${res.matches.matchingDonors.length} donor(s) and ${res.matches.matchingBloodBanks.length} blood bank(s) within ${res.request.searchRadiusKm} km. Sent ${res.newlyNotifiedCount} SMS & in-app alert(s).`
      );
      await handleInspectMatches(res.request.id);
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit blood request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExpandRadius = async (requestId: number) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{
        request: BloodRequest;
        matches: RequestMatches;
        newlyNotifiedCount: number;
      }>(`/api/requests/${requestId}/expand`, { method: "POST" });

      setRequests((prev) =>
        prev.map((r) => (r.id === requestId ? res.request : r))
      );
      setMessage(
        `Expanded Request #${requestId} search radius to ${res.request.searchRadiusKm} km! Notified ${res.newlyNotifiedCount} newly matched donor(s).`
      );
      await handleInspectMatches(requestId);
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not expand search radius."
      );
    }
  };

  const handleDonorRespond = async (
    requestId: number,
    action: "accept" | "decline"
  ) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ request: BloodRequest | null }>(
        `/api/requests/${requestId}/respond`,
        {
          method: "POST",
          body: JSON.stringify({ action }),
        }
      );

      if (action === "decline") {
        setRequests((prev) => prev.filter((r) => r.id !== requestId));
        if (selectedRequest?.id === requestId) {
          setSelectedRequest(null);
          setMatches(null);
          setTracking(null);
        }
        setMessage(`Declined Request #${requestId}.`);
      } else if (res.request) {
        setRequests((prev) =>
          prev.map((r) => (r.id === requestId ? res.request! : r))
        );
        if (selectedRequest?.id === requestId) {
          await handleInspectMatches(requestId);
        }
        setMessage(
          `Thank you! You accepted Request #${requestId}. The requester has been notified by SMS & in-app alert.`
        );
      }
      onDataChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit response."
      );
    }
  };

  const handleUpdateStatus = async (
    requestId: number,
    status: RequestStatus
  ) => {
    setError(null);
    try {
      const res = await apiRequest<{ request: BloodRequest }>(
        `/api/requests/${requestId}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        }
      );
      setRequests((prev) =>
        prev.map((r) => (r.id === requestId ? res.request : r))
      );
      if (selectedRequest?.id === requestId) {
        await handleInspectMatches(requestId);
      }
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    }
  };

  const filteredRequests =
    statusFilter === "all"
      ? requests
      : requests.filter((r) => r.status === statusFilter);

  return (
    <div className="panel-stack">
      <section className="card">
        <h2>Create Emergency Blood Request</h2>
        <p className="muted" style={{ marginBottom: "1rem" }}>
          Starts searching within <strong>5 km</strong>, notifies matched donors
          via <strong>In-App + SMS</strong>, and progressively expands{" "}
          <strong>5 &rarr; 15 &rarr; 30 &rarr; 50 km</strong> if needed.
        </p>

        <form className="auth-form" onSubmit={(e) => void handleCreateRequest(e)}>
          <div className="field-grid">
            <div className="field">
              <label htmlFor="reqPatientName">Patient Name</label>
              <input
                id="reqPatientName"
                type="text"
                required
                placeholder="e.g., Priya Nair"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reqBloodGroup">Blood Group Needed</label>
              <select
                id="reqBloodGroup"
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
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="reqUnits">Units Needed</label>
              <input
                id="reqUnits"
                type="number"
                min={1}
                max={20}
                required
                value={unitsNeeded}
                onChange={(e) =>
                  setUnitsNeeded(Math.max(1, parseInt(e.target.value || "1", 10)))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="reqUrgency">Urgency Level</label>
              <select
                id="reqUrgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as RequestUrgency)}
              >
                <option value="emergency">Emergency (Immediate)</option>
                <option value="urgent">Urgent (Within hours)</option>
                <option value="normal">Normal (Scheduled)</option>
              </select>
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="reqHospital">Hospital Name</label>
              <input
                id="reqHospital"
                type="text"
                required
                placeholder="e.g., Apollo Hospital"
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reqCity">City</label>
              <input
                id="reqCity"
                type="text"
                placeholder="e.g., Bengaluru"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>GPS Coordinates (optional for exact km distance)</label>
            <div className="inline-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={handleUseLocation}
              >
                Use My Current Location
              </button>
              {locationHint && <small className="hint">{locationHint}</small>}
              {!locationHint && latitude !== null && longitude !== null && (
                <small className="hint">
                  Using profile coordinates ({latitude.toFixed(4)},{" "}
                  {longitude.toFixed(4)})
                </small>
              )}
            </div>
          </div>

          {message && <p className="success-banner">{message}</p>}
          {error && <p className="error-banner">{error}</p>}

          <button type="submit" className="primary-btn" disabled={submitting}>
            {submitting
              ? "Searching & Sending Alerts..."
              : "Submit Emergency Request & Notify Matches"}
          </button>
        </form>
      </section>

      {selectedRequest && tracking && (
        <RequestTrackerCard
          request={selectedRequest}
          tracking={tracking}
          onRefresh={() => void handleInspectMatches(selectedRequest.id)}
        />
      )}

      {selectedRequest && matches && (
        <section className="card">
          <div className="directory-card-header">
            <div>
              <h2>
                Matches for Request #{selectedRequest.id} (
                {selectedRequest.patientName} &middot;{" "}
                {selectedRequest.bloodGroup})
              </h2>
              <p className="muted">
                {selectedRequest.hospitalName}
                {selectedRequest.city ? ` · ${selectedRequest.city}` : ""} &middot;{" "}
                Search radius: {selectedRequest.searchRadiusKm} km
              </p>
            </div>
            <span className={`urgency-pill ${selectedRequest.urgency}`}>
              {selectedRequest.urgency.toUpperCase()}
            </span>
          </div>

          <div className="compat-row">
            <strong>Compatible Donor Blood Groups:</strong>
            {matches.compatibleBloodGroups.map((g) => (
              <span key={g} className="blood-pill">
                {g}
              </span>
            ))}
          </div>

          <div className="match-columns">
            <div className="match-column">
              <h3>Matching Donors ({matches.matchingDonors.length})</h3>
              {matches.matchingDonors.length === 0 ? (
                <p className="muted">
                  No available matching donors within{" "}
                  {selectedRequest.searchRadiusKm} km yet. Try expanding the
                  search radius!
                </p>
              ) : (
                <div className="directory-list">
                  {matches.matchingDonors.map((d) => (
                    <div key={d.userId} className="directory-card">
                      <div className="directory-card-header">
                        <strong>{d.fullName}</strong>
                        <span className="blood-pill">{d.bloodGroup}</span>
                      </div>
                      <p className="muted">
                        {d.distanceKm !== null
                          ? `${d.distanceKm} km away`
                          : d.city || "Location matched"}{" "}
                        &middot; {d.phone}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="match-column">
              <h3>
                Matching Blood Banks ({matches.matchingBloodBanks.length})
              </h3>
              {matches.matchingBloodBanks.length === 0 ? (
                <p className="muted">
                  No blood banks with compatible stock found within{" "}
                  {selectedRequest.searchRadiusKm} km yet.
                </p>
              ) : (
                <div className="directory-list">
                  {matches.matchingBloodBanks.map((b) => (
                    <div key={b.userId} className="directory-card">
                      <strong>{b.bankName}</strong>
                      <p className="muted">
                        {b.distanceKm !== null
                          ? `${b.distanceKm} km away`
                          : b.city || "City matched"}
                        {b.contactPhone ? ` · ${b.contactPhone}` : ""}
                      </p>
                      <div className="stock-badges">
                        {b.compatibleStock.map((s) => (
                          <span
                            key={s.bloodGroup}
                            className="stock-badge in-stock"
                          >
                            {s.bloodGroup}: {s.unitsAvailable} units
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="card">
        <div className="directory-card-header" style={{ marginBottom: "0.75rem" }}>
          <h2>Blood Requests ({filteredRequests.length})</h2>
          <select
            aria-label="Filter requests by status"
            className="status-filter-select"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | RequestStatus)
            }
          >
            <option value="all">All Statuses</option>
            <option value="searching">Searching</option>
            <option value="matched">Matched</option>
            <option value="fulfilled">Fulfilled</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loadingList && <p>Loading requests...</p>}
        {!loadingList && filteredRequests.length === 0 && (
          <p className="muted">No blood requests match this filter.</p>
        )}

        <div className="directory-list">
          {filteredRequests.map((reqItem) => {
            const canEdit =
              reqItem.requesterId === user.id || user.role === "hospital";
            const isSearching =
              reqItem.status === "searching" || reqItem.status === "pending";
            const nextRadius = getNextRadius(reqItem.searchRadiusKm);
            const canDonorRespond =
              user.role === "donor" &&
              isSearching &&
              reqItem.requesterId !== user.id;

            return (
              <article key={reqItem.id} className="directory-card">
                <div className="directory-card-header">
                  <div>
                    <h3>
                      #{reqItem.id} &middot; {reqItem.patientName} (
                      {reqItem.bloodGroup}, {reqItem.unitsNeeded} unit
                      {reqItem.unitsNeeded > 1 ? "s" : ""})
                    </h3>
                    <p className="muted">
                      {reqItem.hospitalName}
                      {reqItem.city ? ` · ${reqItem.city}` : ""} &middot;
                      Radius: {reqItem.searchRadiusKm} km
                    </p>
                    {reqItem.matchedDonorName && (
                      <p className="matched-note">
                        Matched Donor: {reqItem.matchedDonorName}
                        {reqItem.matchedDonorPhone
                          ? ` (${reqItem.matchedDonorPhone})`
                          : ""}
                      </p>
                    )}
                  </div>
                  <div className="badge-row">
                    <span className={`urgency-pill ${reqItem.urgency}`}>
                      {reqItem.urgency}
                    </span>
                    <span className="pill ok">{reqItem.status}</span>
                  </div>
                </div>

                <div className="inline-actions" style={{ marginTop: "0.75rem" }}>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => void handleInspectMatches(reqItem.id)}
                  >
                    Track &amp; View Matches
                  </button>

                  {canEdit && isSearching && nextRadius !== null && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => void handleExpandRadius(reqItem.id)}
                    >
                      Expand Search ({nextRadius} km)
                    </button>
                  )}

                  {canDonorRespond && (
                    <>
                      <button
                        type="button"
                        className="accept-btn"
                        onClick={() =>
                          void handleDonorRespond(reqItem.id, "accept")
                        }
                      >
                        Accept &amp; Donate
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() =>
                          void handleDonorRespond(reqItem.id, "decline")
                        }
                      >
                        Decline
                      </button>
                    </>
                  )}

                  {canEdit &&
                    reqItem.status !== "fulfilled" &&
                    reqItem.status !== "cancelled" && (
                      <>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() =>
                            void handleUpdateStatus(reqItem.id, "fulfilled")
                          }
                        >
                          Mark Fulfilled
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() =>
                            void handleUpdateStatus(reqItem.id, "cancelled")
                          }
                        >
                          Cancel
                        </button>
                      </>
                    )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
