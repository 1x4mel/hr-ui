/**
 * HR-UI domain constants.
 * Source: plan v5 §8.5 + §8.6 (CheckInButton 12-state machine) + GPS config.
 */

// 12-state machine for the Check-in button (driven by backend today_status.button_state).
export const CHECKIN_STATES = {
  NO_SHIFT_TODAY: 'NO_SHIFT_TODAY',
  BEFORE_CHECKIN_WINDOW: 'BEFORE_CHECKIN_WINDOW',
  CAN_CHECK_IN: 'CAN_CHECK_IN',
  CHECKED_IN: 'CHECKED_IN',
  CAN_CHECK_OUT: 'CAN_CHECK_OUT',
  CHECKED_OUT: 'CHECKED_OUT',
  MISSING_CHECKOUT: 'MISSING_CHECKOUT',
  OUTSIDE_GEOFENCE: 'OUTSIDE_GEOFENCE',
  GPS_LOW_ACCURACY: 'GPS_LOW_ACCURACY',
  PENDING_SYNC: 'PENDING_SYNC',
  LOCKED_PERIOD: 'LOCKED_PERIOD',
}

// Per-state button presentation (label, color, enabled, animation hint).
// Color values are Tailwind utility fragments consistent with hrStatus semantic mapping.
export const CHECKIN_STATE_META = {
  [CHECKIN_STATES.NO_SHIFT_TODAY]: { label: 'Không có ca hôm nay', color: 'gray', enabled: false, animation: '' },
  [CHECKIN_STATES.BEFORE_CHECKIN_WINDOW]: { label: 'Chưa đến giờ chấm công', color: 'gray', enabled: false, animation: '' },
  [CHECKIN_STATES.CAN_CHECK_IN]: { label: 'CHẤM CÔNG VÀO', color: 'emerald', enabled: true, animation: 'pulse' },
  [CHECKIN_STATES.CHECKED_IN]: { label: 'Đã chấm vào', color: 'sky', enabled: false, animation: '' },
  [CHECKIN_STATES.CAN_CHECK_OUT]: { label: 'CHẤM CÔNG RA', color: 'indigo', enabled: true, animation: 'pulse' },
  [CHECKIN_STATES.CHECKED_OUT]: { label: 'Đã chấm ra', color: 'emerald', enabled: false, animation: '' },
  [CHECKIN_STATES.MISSING_CHECKOUT]: { label: 'Thiếu chấm công ra', color: 'amber', enabled: false, animation: '' },
  [CHECKIN_STATES.OUTSIDE_GEOFENCE]: { label: 'Ngoài phạm vi', color: 'red', enabled: false, animation: '' },
  [CHECKIN_STATES.GPS_LOW_ACCURACY]: { label: 'Tín hiệu GPS yếu', color: 'amber', enabled: false, animation: '' },
  [CHECKIN_STATES.PENDING_SYNC]: { label: 'Đang đồng bộ…', color: 'sky', enabled: false, animation: 'spin' },
  [CHECKIN_STATES.LOCKED_PERIOD]: { label: 'Kỳ công đã khóa', color: 'red', enabled: false, animation: '' },
}

// Browser Geolocation config (plan v5 §8.5 / §19.2)
export const GPS_CONFIG = {
  TIMEOUT: 15000,          // ms — max time to acquire position
  MAX_AGE: 30000,          // ms — accept cached position up to this old
  GEOFENCE_RADIUS: 50,     // meters — default allowed radius around work location
  RATE_LIMIT_MS: 3000,     // client-side button debounce after each tap
}

// Shift family types (for reference; backend Shift Type drives real config).
export const SHIFT_TYPES = {
  DAY: 'day',
  NIGHT: 'night',
  OVERNIGHT: 'overnight',
}

// Portal timezone default (plan v5 §2.7). Can be overridden per-portal via VN HR Portal Setting.
export const DEFAULT_PORTAL_TIMEZONE = 'Asia/Ho_Chi_Minh'

// ── Device Sync (plan v5 §10.10 / doctype-design §4 VN Attendance Device) ──
// `device_type` select options on VN Attendance Device.
export const DEVICE_TYPES = ['Biometric', 'Face Recognition', 'Mobile', 'Card Reader', 'Other']

// `sync_method` select options on VN Attendance Device.
export const DEVICE_SYNC_METHODS = [
  'Real-time API', 'Manual Upload', 'Scheduled Pull', 'Push Notification',
]

// Vietnamese labels for device_type values.
export const DEVICE_TYPE_LABELS = {
  'Biometric': 'Vân tay',
  'Face Recognition': 'Nhận diện khuôn mặt',
  'Mobile': 'Điện thoại',
  'Card Reader': 'Quẹt thẻ',
  'Other': 'Khác',
}

// Vietnamese labels for sync_method values.
export const DEVICE_SYNC_METHOD_LABELS = {
  'Real-time API': 'API thời gian thực',
  'Manual Upload': 'Tải lên thủ công',
  'Scheduled Pull': 'Kéo định kỳ',
  'Push Notification': 'Đẩy thông báo',
}

// `punch_type` values accepted by device.upload_logs (raw punch direction).
export const DEVICE_PUNCH_TYPES = ['IN', 'OUT']
