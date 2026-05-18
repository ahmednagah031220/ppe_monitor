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

/** Ingestion-reported stream health (orthogonal to admin `status`). */
export type CameraConnectionStatus = "connected" | "disconnected" | "unreachable" | "unknown";

/** UI-facing combined state. */
export type CameraDisplayStatus = "inactive" | "connected" | "disconnected" | "error";

export type CameraDto = {
  id: string;
  zone_id: string | null;
  zone_name?: string | null;
  name: string;
  rtsp_url: string | null;
  inference_fps: number;
  detection_confidence: number | null;
  status: CameraStatus;
  connection_status?: CameraConnectionStatus;
  connection_checked_at?: string | null;
  connection_error?: string | null;
  last_frame_at?: string | null;
  display_status?: CameraDisplayStatus;
  created_at?: string;
};

export type ZoneDto = {
  id: string;
  name: string;
  description: string | null;
  required_ppe: string[];
  is_active: boolean;
  dedupe_group_key?: string | null;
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
  resolved_by?: string | null;
  snapshot_url: string;
  video_url: string | null;
  thumbnail_url: string | null;
  event_id?: string | null;
  snapshot_locked?: boolean;
  identity_fingerprint?: string | null;
  identity_fp_anchors?: string[];
  last_seen_at?: string;
};

export type LoginResponseDto = {
  token: string;
  user: ManagedUserDto;
};
