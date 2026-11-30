export type SchoolCluster = 'C1' | 'C2' | 'C3' | 'C4';
export type SchoolType = 'REGULAR' | 'SNE' | 'INTEGRATED';
export type AccommodationType = 'BOARDING' | 'DAY' | 'HYBRID';
export type SchoolGender = 'BOYS' | 'GIRLS' | 'MIXED';

export interface SchoolRecord {
  serialNo: number;
  region: string;
  county: string;
  subCounty: string;
  uic: string;
  knecCode: string;
  schoolName: string;
  cluster: SchoolCluster | string;
  schoolCategory: string;
  schoolType: SchoolType | string;
  disabilityType: string;
  accommodationType: AccommodationType | string;
  gender: SchoolGender | string;
  revision?: number;
  updatedAt?: string;
  isOverride?: boolean;
}

export interface CountyStat {
  county: string;
  region: string;
  count: number;
  subCounties: string[];
}

export interface DirectoryMeta {
  totalSchools: number;
  totalCounties: number;
  counties: CountyStat[];
  regions: string[];
  clusters: string[];
  accommodations: string[];
  genders: string[];
  schoolTypes: string[];
  overrideCount: number;
  lastSyncedAt: string;
}

export interface PaginatedSchoolsResponse {
  data: SchoolRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
  sync: {
    overrideCount: number;
    lastSyncedAt: string;
  };
}

export type UpdateField =
  | 'schoolName'
  | 'county'
  | 'subCounty'
  | 'cluster'
  | 'schoolType'
  | 'accommodationType'
  | 'gender'
  | 'disabilityType'
  | 'other';

export interface UpdateRequestItem {
  requestId: string;
  knecCode: string;
  schoolName: string;
  county: string;
  fieldToUpdate: UpdateField;
  proposedValue: string;
  reason: string;
  contactName: string;
  contactEmail: string;
  submitterUid: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApiKeyItem {
  keyId: string;
  ownerUid: string;
  label: string;
  keyPrefix: string;
  keyHash: string;
  tier: 'standard' | 'partner';
  rateLimitPerMinute: number;
  status: 'active' | 'revoked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ManagedUserItem {
  uid: string;
  displayName: string;
  providerId: string;
  role: 'developer';
  apiAccess: 'enabled' | 'suspended';
  email?: string;
  organization?: string;
  createdAt?: unknown;
}

export interface EmbedWidgetItem {
  widgetId: string;
  ownerUid: string;
  siteName: string;
  siteDomain: string;
  platform: 'wordpress' | 'html' | 'other';
  theme: 'light' | 'dark' | 'auto';
  county?: string;
  status: 'active' | 'paused';
  createdAt?: unknown;
  updatedAt?: unknown;
}

