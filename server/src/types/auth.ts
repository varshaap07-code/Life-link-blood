export const USER_ROLES = ["patient", "donor", "hospital", "blood_bank"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export interface JwtPayload {
  userId: number;
  role: UserRole;
  email: string;
}

export interface PublicUser {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  donorProfile?: {
    bloodGroup: BloodGroup;
    isAvailable: boolean;
    lastDonatedAt: string | null;
  } | null;
  hospitalProfile?: {
    hospitalName: string;
    address: string | null;
  } | null;
  bloodBankProfile?: {
    bankName: string;
    address: string | null;
    contactPhone: string | null;
  } | null;
}
