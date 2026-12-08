import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";
import { BLOOD_GROUPS, BloodGroup, DonorProfileInfo } from "../types";

export function AvailableDonorsPanel() {
  const [donors, setDonors] = useState<DonorProfileInfo[]>([]);
  const [cityFilter, setCityFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState<BloodGroup | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDonors = useCallback(async (city: string, group: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (city.trim()) params.set("city", city.trim());
      if (group) params.set("bloodGroup", group);
      const query = params.toString() ? `?${params.toString()}` : "";
      const res = await apiRequest<{ donors: DonorProfileInfo[] }>(
        `/api/donors/available${query}`
      );
      setDonors(res.donors);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load available donors."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDonors("", "");
  }, [loadDonors]);

  const handleFilter = (e: FormEvent) => {
    e.preventDefault();
    void loadDonors(cityFilter, groupFilter);
  };

  return (
    <section className="card">
      <h2>Available Blood Donors</h2>
      <p className="muted" style={{ marginBottom: "1rem" }}>
        Donors currently marked as Available to Donate.
      </p>

      <form className="filter-bar" onSubmit={handleFilter}>
        <input
          type="text"
          placeholder="Filter by city..."
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
        />
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value as BloodGroup | "")}
        >
          <option value="">All Blood Groups</option>
          {BLOOD_GROUPS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <button type="submit" className="primary-btn">
          Search
        </button>
      </form>

      {loading && <p>Loading available donors...</p>}
      {error && <p className="error-banner">{error}</p>}

      {!loading && !error && donors.length === 0 && (
        <p className="muted">No available donors match your filter right now.</p>
      )}

      <div className="directory-list">
        {donors.map((d) => (
          <article key={d.userId} className="directory-card">
            <div className="directory-card-header">
              <div>
                <h3>{d.fullName}</h3>
                <p className="muted">
                  {d.city || "City not set"}
                  {d.lastDonatedAt
                    ? ` · Last donated: ${d.lastDonatedAt}`
                    : ""}
                </p>
              </div>
              <div className="badge-row">
                <span className="blood-pill">{d.bloodGroup}</span>
                <span className="pill ok">Available</span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
