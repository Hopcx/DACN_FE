// To-be T23: hàm thuần cho "Ôn tập hôm nay", "Sổ lỗi sai" và CBM (không axios để chạy bằng node --test).
import { getApiError } from '../api/response.js'

/** Lý do sai (khớp BE ReviewRules.Reasons). */
export const REASON_LABELS = {
  notLearned: 'Chưa học',
  misconception: 'Hiểu sai khái niệm',
  misread: 'Đọc sai đề',
  calculation: 'Tính nhầm',
  guess: 'Hết giờ / đoán',
}
export const REASON_OPTIONS = Object.entries(REASON_LABELS).map(([value, label]) => ({ value, label }))

/** Nguồn lần sai gần nhất. */
export const SOURCE_LABELS = { exam: 'Bài thi', practice: 'Luyện tập', mock: 'Thi thử', review: 'Ôn tập' }
export const ORIGIN_LABELS = { wrong: 'Tự gom (làm sai)', manual: 'Tự thêm' }

/** Độ chắc chắn CBM và điểm LAPT tương ứng (đúng / sai). */
export const CONFIDENCE_OPTIONS = [
  { value: 1, label: 'Không chắc', hint: 'Đúng +1, sai 0' },
  { value: 2, label: 'Khá chắc', hint: 'Đúng +2, sai −2' },
  { value: 3, label: 'Rất chắc', hint: 'Đúng +3, sai −6' },
]
export const confidenceLabel = (value) => CONFIDENCE_OPTIONS.find((x) => x.value === Number(value))?.label || ''

export const MAX_NOTE = 200

const MESSAGES = {
  REVIEW_NOTHING_DUE: 'Môn này chưa có thẻ nào đến hạn ôn hôm nay. Bạn có thể "Ôn trước" các thẻ sắp đến hạn.',
  REVIEW_NOTHING_AHEAD: 'Môn này không còn thẻ nào để ôn trước.',
  CBM_CONFIDENCE_REQUIRED: 'Hãy chọn độ chắc chắn trước khi kiểm tra câu này.',
  NOTEBOOK_ITEM_NOT_FOUND: 'Câu này không còn trong sổ lỗi sai (có thể câu đã bị ẩn khỏi ngân hàng).',
  NOTEBOOK_SOURCE_NOT_FOUND: 'Chưa thể thêm câu từ bài này vào sổ (bài chưa được xem lại).',
  NOTEBOOK_QUESTION_INVALID: 'Câu hỏi không thuộc bài này.',
  NOTEBOOK_QUESTION_UNAVAILABLE: 'Câu này đã bị ẩn khỏi ngân hàng hoặc môn không còn được luyện tập.',
  PRACTICE_TOO_MANY_OPEN: 'Bạn đang có 3 phiên luyện tập/ôn tập chưa nộp. Hãy làm tiếp hoặc bỏ bớt phiên trong lịch sử luyện tập.',
  PRACTICE_SUBJECT_FORBIDDEN: 'Bạn chỉ ôn tập được môn của lớp đã tham gia.',
}

/** Thông báo tiếng Việt theo mã lỗi; mã khác → getApiError. */
export function reviewErrorMessage(error) {
  const code = error?.response?.data?.message
  return (typeof code === 'string' && MESSAGES[code]) || getApiError(error)
}

const dayFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })
const dayKey = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })

/** Ngày (giờ VN) "dd/mm/yyyy"; không hợp lệ → "—". */
export function formatDay(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dayFormat.format(date)
}

/** Số ngày lịch (giờ VN) từ "bây giờ" tới một thời điểm: 0 = hôm nay, âm = đã qua. */
export function daysFrom(value, now) {
  const a = new Date(value); const b = new Date(now)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null
  return Math.round((Date.parse(dayKey.format(a)) - Date.parse(dayKey.format(b))) / 86400000)
}

/** Hạn ôn dạng chữ: "Đến hạn" (hôm nay hoặc đã quá), "Ngày mai", "Sau N ngày". */
export function dueLabel(dueAtUtc, now) {
  const days = daysFrom(dueAtUtc, now)
  if (days == null) return '—'
  if (days <= 0) return 'Đến hạn'
  return days === 1 ? 'Ngày mai' : `Sau ${days} ngày`
}

/** Lịch thi gần nhất: "Thi ngày dd/mm/yyyy (còn N ngày)"; không có → ''. */
export function examLabel(nextExamAtUtc, now) {
  if (!nextExamAtUtc) return ''
  const days = daysFrom(nextExamAtUtc, now)
  return `Thi ngày ${formatDay(nextExamAtUtc)}${days != null && days >= 0 ? (days === 0 ? ' (hôm nay)' : ` (còn ${days} ngày)`) : ''}`
}

/** Nhãn 7 ngày dự báo: "Hôm nay", "Mai", rồi "T2"… theo giờ VN. */
export function forecastDays(now, count = 7) {
  const base = new Date(now)
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
  return Array.from({ length: count }, (_, i) => i === 0 ? 'Hôm nay' : i === 1 ? 'Mai'
    : weekday.format(new Date(base.getTime() + i * 86400000)))
}

/** Điểm CBM dạng chữ: "+5" / "−3" / "0"; không có → ''. */
export function cbmLabel(score) {
  if (score == null || score === '') return ''
  const value = Number(score)
  if (!Number.isFinite(value)) return ''
  const text = Math.abs(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : '0'
}

/** Body sửa câu trong sổ: lý do rỗng → null, ghi chú cắt khoảng trắng (≤ 200). */
export function notebookUpdateBody(reasonCode, note) {
  const text = typeof note === 'string' ? note.trim().slice(0, MAX_NOTE) : ''
  return { reasonCode: reasonCode || null, note: text || null }
}

/** Tham số lọc sổ lỗi (bỏ giá trị rỗng). */
export function notebookParams({ subjectId, chapterId, reason, source, page = 1, pageSize = 20 } = {}) {
  const params = { page, pageSize }
  if (subjectId) params.subjectId = subjectId
  if (chapterId) params.chapterId = chapterId
  if (reason) params.reason = reason
  if (source) params.source = source
  return params
}

/** Thêm độ chắc chắn vào payload lưu nháp (chỉ phiên CBM, chỉ câu đã chọn). */
export function withConfidence(payload, confidences, cbm) {
  if (!cbm) return payload
  return payload.map((answer) => {
    const value = Number(confidences?.[answer.questionId])
    return value >= 1 && value <= 3 ? { ...answer, confidence: value } : answer
  })
}

/** Độ chắc chắn đã lưu trong nháp → map questionId → 1..3. */
export const toConfidences = (answers = []) =>
  Object.fromEntries(answers.filter((x) => x.confidence >= 1 && x.confidence <= 3).map((x) => [x.questionId, x.confidence]))

const positiveInt = (value) => { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : undefined }
/** Review T23: đọc bộ lọc sổ lỗi từ URL, bỏ giá trị không hợp lệ (tránh lỗi 400 thô khi URL bị sửa tay). */
export function notebookFilters(params) {
  const get = (name) => (typeof params?.get === 'function' ? params.get(name) : params?.[name]) ?? null
  const reason = get('reason'); const source = get('source')
  return {
    subjectId: positiveInt(get('subjectId')), chapterId: positiveInt(get('chapterId')),
    reason: reason === 'none' || Object.hasOwn(REASON_LABELS, reason ?? '') ? reason : undefined,
    source: source === 'exam' || source === 'practice' ? source : undefined,
    page: positiveInt(get('page')) || 1,
  }
}
