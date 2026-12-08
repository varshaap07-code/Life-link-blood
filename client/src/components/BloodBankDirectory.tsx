import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";
import { BLOOD_GROUPS, BloodBankInfo, BloodGroup } from "../types";

export function BloodBankDirectory() {
  const [bloodBanks, setBloodBanks] = useState<BloodBankInfo[]>([]);
  const [cityFilter, setCityFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState<BloodGroup | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBloodBanks = useCallback(async (city: string, group: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (city.trim()) params.set("city", city.trim());
      if (group) params.set("bloodGroup", group);
      const query = params.toString() ? `?${params.toString()}` : "";
      const res = await apiRequest<{ bloodBanks: BloodBankInfo[] }>(
        `/api/blood-banks${query}`
      );
      setBloodBanks(res.bloodBanks);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load blood banks."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBloodBanks("", "");
  }, [loadBloodBanks]);

  const handleFilter = (e: FormEvent) => {
    e.preventDefault();
    void loadBloodBanks(cityFilter, groupFilter);
  };

  return (
    <section className="card">
      <h2>Blood Bank Directory &amp; Live Stock</h2>
      <p className="muted" style={{ marginBottom: "1rem" }}>
        Find registered blood banks, contact numbers, and available blood units.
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
              Has {g} in stock
            </option>
          ))}
        </select>
        <button type="submit" className="primary-btn">
          Search
        </button>
      </form>

      {loading && <p>Loading blood banks...</p>}
      {error && <p className="error-banner">{error}</p>}

      {!loading && !error && bloodBanks.length === 0 && (
        <p className="muted">
          No matching blood banks found yet. Register a Blood Bank account to
          publish inventory here.
        </p>
      )}

      <div className="directory-list">
        {bloodBanks.map((bank) => (
          <article key={bank.userId} className="directory-card">
            <div className="directory-card-header">
              <div>
                <h3>{bank.bankName}</h3>
                <p className="muted">
                  {bank.address || "Address not provided"}
                  {bank.city ? ` · ${bank.city}` : ""}
                </p>
              </div>
              {bank.contactPhone && (
                <span className="pill ok">{bank.contactPhone}</span>
              )}
            </div>

            <div className="stock-badges">
              {bank.inventory.map((item) => (
                <span
                  key={item.bloodGroup}
                  className={`stock-badge ${item.unitsAvailable > 0 ? "in-stock" : "empty"}`}
                >
                  {item.bloodGroup}: {item.unitsAvailable}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
