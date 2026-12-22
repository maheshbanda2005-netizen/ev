export type Role = 'customer' | 'center_owner' | 'technician' | 'station_operator' | 'super_admin' | 'spare_parts_supplier' | 'support_agent';

export type BusinessType = 'service_center' | 'charging_operator';

export type VehicleCategory = 'two_wheeler' | 'three_wheeler' | 'car' | 'bus' | 'commercial' | 'fleet';

export type ReadingSource = 'REAL_BMS' | 'TEST_DEVICE' | 'TECHNICIAN' | 'SIMULATED';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface OrganizationRow {
  id: string;
  name: string;
  business_type: BusinessType;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  gstin: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  description: string | null;
  created_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
