export type UserRole = "admin" | "supervisor";

export type ManagedUserDto = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  force_password_change?: boolean;
  email_verified?: boolean;
  created_at: string;
};

export type CameraStatus = "active" | "inactive" | "error";

export type CameraDto = {
  id: string;
  zone_id: string | null;
  zone_name?: string | null;
  name: string;
  rtsp_url: string | null;
  inference_fps: number;
  status: CameraStatus;
  created_at?: string;
};

export type ZoneDto = {
  id: string;
  name: string;
  description: string | null;
  required_ppe: string[];
  is_active: boolean;
  created_at?: string;
};

export type WebhookDto = {
  id: string;
  name: string;
  url: string;
  is_active: boolean;
  created_at: string;
};

export type ViolationDto = {
  id: string;
  camera_id: string | null;
  zone_id: string | null;
  camera_name: string | null;
  zone_name: string | null;
  missing_ppe: string[];
  confidence: number | null;
  detected_at: string;
  resolved_at: string | null;
  snapshot_url: string | null;
  snapshot_locked?: boolean;
};

export type LoginResponseDto = {
  token: string;
  user: ManagedUserDto;
};

export type AuthMeResponseDto = {
  user: ManagedUserDto;
};

export type ViolationAnalyticsDto = {
  days: number;
  by_day: Array<{ date: string; day: string; violations: number }>;
  by_ppe: Array<{ type: string; count: number }>;
  summary: {
    total: number;
    resolved: number;
    unresolved: number;
    compliance_rate: number;
  };
};
