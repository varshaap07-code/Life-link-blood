import { useEffect } from "react";
import { BloodRequest, RequestTracking } from "../types";

interface RequestTrackerCardProps {
  request: BloodRequest;
  tracking: RequestTracking;
  onRefresh: () => void;
}

const STAGES = [
  "Request Created",
  "Searching Nearby",
  "Donor Matched",
  "Fulfilled",
];

export function RequestTrackerCard({
  request,
  tracking,
  onRefresh,
}: RequestTrackerCardProps) {
  const isActive =
    request.status === "searching" || request.status === "pending";

  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => {
      onRefresh();
    }, 15_000);
    return () => clearInterval(timer);
  }, [isActive, onRefresh]);

  return (
    <section className="card">
      <div className="directory-card-header">
        <div>
          <h2>
            Live Tracking — Request #{request.id} ({request.patientName})
          </h2>
          <p className="muted">
            {request.bloodGroup} ({request.unitsNeeded} unit
            {request.unitsNeeded > 1 ? "s" : ""}) &middot; {request.hospitalName}
            {request.city ? ` · ${request.city}` : ""}
          </p>
        </div>
        <button
          type="button"
          className="secondary-btn"
          onClick={onRefresh}
        >
          Refresh Status
        </button>
      </div>

      {tracking.isCancelled ? (
        <p className="error-banner" style={{ marginTop: "1rem" }}>
          This blood request was cancelled.
        </p>
      ) : (
        <div className="stepper" style={{ marginTop: "1.1rem" }}>
          {STAGES.map((label, idx) => {
            const done = idx <= tracking.currentStageIndex;
            const current = idx === tracking.currentStageIndex;
            return (
              <div
                key={label}
                className={`step-item ${done ? "done" : ""} ${current ? "current" : ""}`}
              >
                <span className="step-dot">{idx + 1}</span>
                <span className="step-label">{label}</span>
              </div>
            );
          })}
        </div>
      )}

      <div className="tracker-meta-grid">
        <div className="tracker-box">
          <strong>Progressive Search Radius</strong>
          <div className="radius-pills">
            {tracking.radiusSteps.map((step) => (
              <span
                key={step.km}
                className={`radius-pill ${
                  step.isCurrent
                    ? "current"
                    : step.reached
                      ? "reached"
                      : "pending"
                }`}
              >
                {step.km} km
              </span>
            ))}
          </div>
        </div>

        <div className="tracker-box">
          <strong>Donor Responses</strong>
          <p className="muted" style={{ marginTop: "0.35rem" }}>
            Notified: <strong>{tracking.responseSummary.notifiedDonorsCount}</strong>{" "}
            &middot; Accepted:{" "}
            <strong>{tracking.responseSummary.acceptedCount}</strong> &middot;
            Declined: <strong>{tracking.responseSummary.declinedCount}</strong>
          </p>
          {request.matchedDonorName && (
            <p className="matched-note">
              Matched: {request.matchedDonorName}
              {request.matchedDonorPhone
                ? ` (${request.matchedDonorPhone})`
                : ""}
            </p>
          )}
        </div>
      </div>

      <div style={{ marginTop: "1.1rem" }}>
        <strong style={{ fontSize: "0.92rem" }}>Activity Timeline</strong>
        <ul className="timeline-list">
          {tracking.events.map((ev, index) => (
            <li key={`${ev.type}-${index}`} className="timeline-item">
              <span>{ev.label}</span>
              <small className="muted">
                {new Date(ev.timestamp).toLocaleString()}
              </small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
