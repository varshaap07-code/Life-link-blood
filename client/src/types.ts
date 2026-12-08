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

export const ROLE_LABELS: Record<UserRole, string> = {
  patient: "Patient",
  donor: "Blood Donor",
  hospital: "Hospital",
  blood_bank: "Blood Bank",
};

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

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface HealthResponse {
  status: string;
  backend: string;
  smsMode: string;
  database: {
    connected: boolean;
    message: string;
  };
}

export interface DonorProfileInfo {
  userId: number;
  fullName: string;
  phone?: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  bloodGroup: BloodGroup;
  isAvailable: boolean;
  lastDonatedAt: string | null;
  updatedAt: string;
}

export interface BloodInventoryItem {
  bloodGroup: BloodGroup;
  unitsAvailable: number;
  updatedAt: string;
}

export interface BloodBankInfo {
  userId: number;
  bankName: string;
  address: string | null;
  contactPhone: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  inventory: BloodInventoryItem[];
}

export type RequestUrgency = "emergency" | "urgent" | "normal";
export type RequestStatus =
  | "pending"
  | "searching"
  | "matched"
  | "fulfilled"
  | "cancelled";

export interface BloodRequest {
  id: number;
  requesterId: number;
  requesterName: string | null;
  patientName: string;
  bloodGroup: BloodGroup;
  unitsNeeded: number;
  urgency: RequestUrgency;
  hospitalName: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  searchRadiusKm: number;
  status: RequestStatus;
  matchedDonorId: number | null;
  matchedDonorName: string | null;
  matchedDonorPhone?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MatchedDonor {
  userId: number;
  fullName: string;
  phone: string;
  city: string | null;
  bloodGroup: BloodGroup;
  distanceKm: number | null;
}

export interface MatchedBloodBank {
  userId: number;
  bankName: string;
  address: string | null;
  contactPhone: string | null;
  city: string | null;
  distanceKm: number | null;
  compatibleStock: Array<{ bloodGroup: BloodGroup; unitsAvailable: number }>;
}

export interface RequestMatches {
  compatibleBloodGroups: BloodGroup[];
  matchingDonors: MatchedDonor[];
  matchingBloodBanks: MatchedBloodBank[];
}

export interface NotificationItem {
  id: number;
  userId: number;
  requestId: number | null;
  channel: "in_app" | "sms";
  message: string;
  isRead: boolean;
  createdAt: string;
  recipientName: string | null;
  recipientPhone: string | null;
}

export interface RequestTracking {
  currentStageIndex: number;
  isCancelled: boolean;
  radiusSteps: Array<{
    km: number;
    reached: boolean;
    isCurrent: boolean;
  }>;
  responseSummary: {
    notifiedDonorsCount: number;
    acceptedCount: number;
    declinedCount: number;
  };
  events: Array<{
    label: string;
    timestamp: string;
    type: string;
  }>;
}

export interface RequestSummary {
  total: number;
  searching: number;
  matched: number;
  fulfilled: number;
}
