// To-be T25: nhật ký liêm chính + khóa phiên lượt thi — phần thuần (không gọi API), dùng chung học viên / giáo viên / admin.

export const SESSION_HEADER = 'X-Attempt-Session'
export const MAX_BATCH = 50
export const MAX_QUEUE = 300

export const SECURITY_LEVELS = [
  { value: 0, label: 'Thường', description: 'Chỉ ghi nhận, không chặn' },
  { value: 1, label: 'Phòng máy', description: 'Khóa một thiết bị; chặn IP ngoài dải mạng của phòng' },
]
export const securityLabel = (level) => SECURITY_LEVELS.find((x) => x.value === Number(level))?.label || 'Thường'

// Lý do "Cần xem" — luôn trung tính, không bao giờ là "gian lận"
export const FLAG_LABELS = {
  tabSwitches: 'Rời tab nhiều lần',
  hiddenTime: 'Rời màn hình lâu',
  otherDevice: 'Mở ở thiết bị/trình duyệt khác',
  ipOutside: 'IP ngoài phòng máy',
  ipChanged: 'Đổi địa chỉ IP',
  paste: 'Có dán nội dung',
}
export const flagLabel = (flag) => FLAG_LABELS[flag] || flag
export const flagText = (flags = []) => flags.map(flagLabel).join(', ')

export const KIND_LABELS = {
  start: 'Bắt đầu / mở lại bài', save: 'Lưu bài', submitted: 'Nộp bài', timedOut: 'Hết giờ (tự nộp)',
  hidden: 'Rời tab / ẩn màn hình', visible: 'Quay lại tab', blur: 'Cửa sổ mất tiêu điểm', focus: 'Cửa sổ có tiêu điểm',
  fullscreenExit: 'Thoát toàn màn hình', copy: 'Sao chép', cut: 'Cắt', paste: 'Dán',
  offline: 'Mất mạng', online: 'Có mạng lại',
  otherDevice: 'Thiết bị/tab khác', rebound: 'Cho làm tiếp trên thiết bị mới', ipChanged: 'Đổi IP', ipBlocked: 'Bị chặn: IP ngoài phòng máy',
  voided: 'Admin hủy kết quả', voidRequested: 'Giáo viên đề nghị hủy',
  timeExtended: 'Cộng thêm giờ làm bài',
}
export const kindLabel = (kind) => KIND_LABELS[kind] || kind
// Sự kiện đáng chú ý (tô màu trên dòng thời gian)
export const WARN_KINDS = new Set(['hidden', 'paste', 'otherDevice', 'ipChanged', 'ipBlocked', 'fullscreenExit', 'voidRequested', 'voided'])

const parse = (detail) => {
  if (!detail) return null
  try { const value = JSON.parse(detail); return value && typeof value === 'object' ? value : null } catch { return null }
}

/** Mô tả ngắn phần chi tiết của một sự kiện (độ dài, thời gian rời, IP cũ, lý do...). */
export function describeEvent(event) {
  const d = parse(event?.detail)
  if (!d) return ''
  const parts = []
  // To-be T26: cộng giờ — số phút lần này, tổng đã cộng, lý do (không in thời điểm thô)
  if (event.kind === 'timeExtended') {
    if (Number.isFinite(d.minutes)) parts.push(`+${d.minutes} phút`)
    if (Number.isFinite(d.total)) parts.push(`tổng ${d.total} phút`)
    if (typeof d.reason === 'string' && d.reason) parts.push(`lý do: ${d.reason}`)
    return parts.join(' · ')
  }
  if (Number.isFinite(d.durationMs)) parts.push(`rời ${Math.round(d.durationMs / 1000)} giây`)
  if (Number.isFinite(d.length)) parts.push(`${d.length} ký tự`)
  if (d.from) parts.push(`từ ${d.from}`)
  if (Number.isFinite(d.revision)) parts.push(`bản ${d.revision}`)
  if (d.resumed) parts.push('mở lại')
  if (d.noticeAcknowledged === true) parts.push('đã đọc thông báo')
  if (d.locked === true) parts.push('bị chặn')
  if (d.counted === false) parts.push('không tính (trùng)')
  if (typeof d.reason === 'string' && d.reason) parts.push(`lý do: ${d.reason}`)
  return parts.join(' · ')
}

// ===== Khóa phiên (localStorage theo trình duyệt: đóng tab rồi mở lại không bị khóa oan; tab khác cùng trình duyệt dùng chung) =====
const attemptKey = (attemptId) => `attempt-session:${attemptId}`
const scheduleKey = (scheduleId) => `attempt-session-schedule:${scheduleId}`

export function rememberSession(storage, state) {
  if (!storage || !state?.sessionKey) return
  storage.setItem(attemptKey(state.attemptId), state.sessionKey)
  if (state.scheduleId != null) storage.setItem(scheduleKey(state.scheduleId), state.sessionKey)
}
export const sessionForAttempt = (storage, attemptId) => storage?.getItem(attemptKey(attemptId)) || null
export const sessionForSchedule = (storage, scheduleId) => storage?.getItem(scheduleKey(scheduleId)) || null
export function forgetSession(storage, attemptId, scheduleId) {
  if (!storage) return
  storage.removeItem(attemptKey(attemptId))
  if (scheduleId != null) storage.removeItem(scheduleKey(scheduleId))
}
// Luôn gửi header: "none" = trình duyệt này chưa có khóa → máy chủ nhận ra thiết bị khác (thiếu hẳn header = client cũ, bỏ qua)
export const NO_SESSION_KEY = 'none'
export const sessionHeaders = (key) => ({ [SESSION_HEADER]: key || NO_SESSION_KEY })

// ===== Lỗi khóa phiên / IP =====
export const LOCK_CODES = { ATTEMPT_SESSION_LOCKED: 'locked', IP_NOT_ALLOWED: 'ip' }
export function lockKind(failure) {
  const code = failure?.response?.data?.message
  return LOCK_CODES[code] || null
}
export const LOCK_MESSAGES = {
  locked: 'Bài thi này đang mở trên một thiết bị hoặc trình duyệt khác. Hãy quay lại thiết bị/trình duyệt đã bắt đầu làm bài, hoặc nhờ giáo viên chọn "Cho làm tiếp trên thiết bị mới" rồi bấm Thử lại.',
  ip: 'Máy của bạn không nằm trong mạng của phòng máy dành cho lịch thi này. Hãy làm bài trên máy trong phòng thi hoặc báo giám thị.',
}

// ===== Hàng đợi sự kiện trình duyệt (sessionStorage, gửi theo lô) =====
export const FLUSH_INTERVAL_MS = 30000
export function makeEvent(kind, extra = {}, now = new Date(), id = crypto.randomUUID()) {
  return { eventId: id, kind, at: now.toISOString(), ...extra }
}
export function enqueue(queue, event, max = MAX_QUEUE) {
  const next = [...(Array.isArray(queue) ? queue : []), event]
  return next.length > max ? next.slice(next.length - max) : next
}
export const takeBatch = (queue, size = MAX_BATCH) => (Array.isArray(queue) ? queue.slice(0, size) : [])
export function dropSent(queue, sent) {
  const ids = new Set(sent.map((x) => x.eventId))
  return (Array.isArray(queue) ? queue : []).filter((x) => !ids.has(x.eventId))
}

/** Nội dung thông báo trước khi bắt đầu (Q25-6 a). */
export function noticeLines(securityLevel) {
  const lines = [
    'Hệ thống ghi nhận: thời điểm bắt đầu/lưu/nộp, số lần rời tab và thời gian rời, cửa sổ mất tiêu điểm, thoát toàn màn hình, sao chép/dán (chỉ số ký tự, không lưu nội dung), mất/có mạng, địa chỉ IP.',
    'Giáo viên xem nhật ký để hỗ trợ khi có sự cố; các dấu hiệu chỉ là "Cần xem", không tự động hủy bài.',
    'Nhật ký gắn với lượt làm bài; chỉ giáo viên của lớp và quản trị viên xem được.',
  ]
  if (Number(securityLevel) === 1) lines.unshift('Lịch thi phòng máy: bài chỉ làm được trên thiết bị (trình duyệt) đã bắt đầu, trong mạng của phòng thi.')
  return lines
}

// ===== To-be T26 (Q26-5 a): cộng giờ cho lượt đang làm =====
export const EXTEND_MIN = 1
export const EXTEND_MAX = 60
export const EXTEND_TOTAL_MAX = 120
const EXTEND_ERRORS = {
  REASON_REQUIRED: 'Cần nhập lý do cộng giờ.',
  INVALID_EXTEND_MINUTES: `Số phút cộng mỗi lần từ ${EXTEND_MIN} đến ${EXTEND_MAX}.`,
  ATTEMPT_CLOSED: 'Lượt thi đã kết thúc, không cộng giờ được.',
  EXTEND_LIMIT_REACHED: `Tổng số phút cộng thêm không vượt quá ${EXTEND_TOTAL_MAX} phút.`,
}
export function extendErrorMessage(failure, fallback) {
  const message = failure?.response?.data?.message
  return EXTEND_ERRORS[message] || fallback || message || 'Không cộng giờ được.'
}
// Kiểm tra nhập trước khi gửi: '' = hợp lệ
export function extendInputError(minutes, reason, alreadyGranted = 0) {
  const value = Number(minutes)
  if (!Number.isInteger(value) || value < EXTEND_MIN || value > EXTEND_MAX) return EXTEND_ERRORS.INVALID_EXTEND_MINUTES
  if ((Number(alreadyGranted) || 0) + value > EXTEND_TOTAL_MAX) return EXTEND_ERRORS.EXTEND_LIMIT_REACHED
  if (!String(reason || '').trim()) return EXTEND_ERRORS.REASON_REQUIRED
  return ''
}
