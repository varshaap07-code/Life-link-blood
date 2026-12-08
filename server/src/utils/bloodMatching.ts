import { BloodGroup } from "../types/auth";

/**
 * Maps a recipient's needed blood group to all donor blood groups
 * that can safely donate red blood cells to them.
 */
export const COMPATIBLE_DONOR_GROUPS: Record<BloodGroup, BloodGroup[]> = {
  "O-": ["O-"],
  "O+": ["O-", "O+"],
  "A-": ["O-", "A-"],
  "A+": ["O-", "O+", "A-", "A+"],
  "B-": ["O-", "B-"],
  "B+": ["O-", "O+", "B-", "B+"],
  "AB-": ["O-", "A-", "B-", "AB-"],
  "AB+": ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"],
};

export function getCompatibleDonorGroups(neededGroup: BloodGroup): BloodGroup[] {
  return COMPATIBLE_DONOR_GROUPS[neededGroup];
}

/**
 * Calculates great-circle distance in kilometers between two GPS points
 * using the Haversine formula.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 10) / 10;
}

export const RADIUS_STEPS_KM = [5, 15, 30, 50] as const;

/**
 * Returns the next progressive search radius tier (5 -> 15 -> 30 -> 50),
 * or null if already at the maximum radius.
 */
export function getNextSearchRadiusKm(currentRadiusKm: number): number | null {
  for (const step of RADIUS_STEPS_KM) {
    if (step > currentRadiusKm) {
      return step;
    }
  }
  return null;
}
