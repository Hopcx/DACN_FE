// To-be T24: hàm thuần cho "hiểu sai khái niệm theo phương án" (không axios để chạy bằng node --test).
import { getApiError } from '../api/response.js'

export const NAME_MAX = 200
export const DESCRIPTION_MAX = 1000

/** Trạng thái hiểu sai (BE Misconception.Status). */
export const STATUS_LABELS = { 1: 'Đang dùng', 0: 'Tạm ngừng', 255: 'Đã ẩn' }
export const statusLabel = (status) => STATUS_LABELS[status] || `#${status}`

const MESSAGES = {
  MISCONCEPTION_NOT_FOUND: 'Hiểu sai không còn dùng được.',
  PRACTICE_NOT_ENOUGH_QUESTIONS: 'Không còn câu nào dùng được để luyện cho hiểu sai này.',
  PRACTICE_TOO_MANY_OPEN: 'Bạn đang có 3 phiên luyện tập chưa nộp. Hãy hoàn thành một phiên trước.',
  PRACTICE_SUBJECT_FORBIDDEN: 'Bạn không còn được luyện tập môn này.',
  SCHEDULE_NOT_COUNTED: 'Lịch thi này không thuộc các lịch được tính.',
  CLASS_TOO_LARGE: 'Lớp quá lớn để phân tích (quá 500 học viên hoặc 200 lịch).',
  QUESTION_GROUPS_CHANGED: 'Đoạn dùng chung vừa thay đổi, hãy thử lại.',
}

export function misconceptionErrorMessage(error) {
  const code = error?.response?.data?.message
  return (typeof code === 'string' && MESSAGES[code]) || getApiError(error)
}

/** Gợi ý theo phương án từ DTO xem lại: option.misconception (BE chỉ gửi cho phương án SAI đã chọn). */
export function hintsFromOptions(options) {
  return Object.fromEntries((options || []).filter((x) => x?.misconception).map((x) => [x.id, x.misconception]))
}

/** Gợi ý theo phương án từ kết quả "Kiểm tra câu này": result.misconceptions[] { optionId, id, name, description }. */
export function hintsFromCheck(result) {
  return Object.fromEntries((result?.misconceptions || []).map((x) => [x.optionId, { id: x.id, name: x.name, description: x.description }]))
}

/** Dòng gợi ý: "Tên — mô tả" (không có mô tả → chỉ tên). */
export function hintText(hint) {
  if (!hint?.name) return ''
  const description = (hint.description || '').trim()
  return description ? `${hint.name} — ${description}` : hint.name
}

/** Kiểm tra form danh mục: trả lỗi đầu tiên hoặc null. */
export function validateMisconception({ name, description } = {}) {
  const cleaned = (name || '').trim().replace(/\s+/g, ' ')
  if (!cleaned) return 'Nhập tên hiểu sai.'
  if (cleaned.length > NAME_MAX) return `Tên tối đa ${NAME_MAX} ký tự.`
  if ((description || '').trim().length > DESCRIPTION_MAX) return `Mô tả tối đa ${DESCRIPTION_MAX} ký tự.`
  return null
}

/** Body tạo/sửa: tên gộp khoảng trắng, mô tả rỗng → null, chương rỗng → null. */
export function misconceptionBody({ subjectId, chapterId, name, description, status } = {}) {
  return {
    subjectId: subjectId ?? null,
    chapterId: chapterId || null,
    name: (name || '').trim().replace(/\s+/g, ' '),
    description: (description || '').trim() || null,
    ...(status === 0 || status === 1 ? { status } : {}),
  }
}

/** Giá trị ban đầu của panel liên kết: { [answerId]: misconceptionId | null } chỉ với phương án gắn được. */
export function linkValues(options) {
  return Object.fromEntries((options || []).filter((x) => x.linkable).map((x) => [x.answerId, x.misconceptionId ?? null]))
}

/** Body PUT liên kết: thay toàn bộ, chỉ phương án gắn được có hiểu sai. */
export function linkPayload(options, values) {
  return {
    links: (options || []).filter((x) => x.linkable && values?.[x.answerId])
      .map((x) => ({ answerId: x.answerId, misconceptionId: Number(values[x.answerId]) })),
  }
}

/** Số phương án đổi liên kết so với ban đầu (để bật/tắt nút lưu). */
export function linkChanges(options, values) {
  return (options || []).filter((x) => x.linkable && (x.misconceptionId ?? null) !== (values?.[x.answerId] ?? null)).length
}

/** Lựa chọn Select: hiểu sai đang dùng + hiểu sai đang gắn (dù đã tạm ngừng/ẩn) để không mất giá trị đang chọn. */
export function misconceptionOptions(list, options) {
  const linked = new Map((options || []).filter((x) => x.misconceptionId)
    .map((x) => [x.misconceptionId, { id: x.misconceptionId, name: x.misconceptionName, status: x.misconceptionStatus }]))
  const result = (list || []).filter((x) => x.status === 1 || linked.has(x.id))
    .map((x) => ({ value: x.id, label: x.status === 1 ? x.name : `${x.name} (${statusLabel(x.status)})` }))
  for (const [id, item] of linked) if (!result.some((x) => x.value === id))
    result.push({ value: id, label: `${item.name || `#${id}`} (${statusLabel(item.status)})` })
  return result.sort((a, b) => a.label.localeCompare(b.label, 'vi'))
}

/** Học viên mắc: "Tên (tk) · 2 lần", rút gọn sau max người. */
export function studentSummary(students, max = 5) {
  const list = students || []
  const shown = list.slice(0, max).map((x) => `${x.fullName}${x.userName ? ` (${x.userName})` : ''}${x.picks > 1 ? ` · ${x.picks} lần` : ''}`)
  return list.length > max ? `${shown.join('; ')} và ${list.length - max} học viên khác` : shown.join('; ')
}

/** Tỉ lệ "1/3 học viên (33,3%)". */
export function rateText(item) {
  if (!item) return '—'
  const rate = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(Number(item.rate) || 0)
  return `${item.studentCount}/${item.exposedStudents} học viên (${rate}%)`
}
