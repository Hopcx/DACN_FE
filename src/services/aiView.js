import { getApiError } from '../api/response.js'

// To-be T27: lời giải từng phương án (giảng viên viết tay hoặc duyệt nháp AI). Contract 07-tobe-endpoints.md mục T27.
export const OPTION_EXPLANATION_MAX = 2000
export const OPTION_EXPLANATION_TYPES = [1, 2, 3]

const MESSAGES = {
  AI_DISABLED: 'Trợ lý AI đang tắt trên máy chủ.',
  AI_BUDGET_EXCEEDED: 'Đã hết ngân sách AI của tháng này. Bạn vẫn có thể viết lời giải bằng tay.',
  AI_DAILY_LIMIT: 'Bạn đã dùng hết lượt gợi ý AI hôm nay.',
  AI_RATE_LIMITED: 'Bạn bấm quá nhanh. Thử lại sau một phút.',
  AI_REFUSED: 'AI từ chối soạn lời giải cho câu này. Hãy viết bằng tay.',
  AI_BAD_OUTPUT: 'AI trả kết quả không dùng được. Thử lại sau.',
  AI_TRUNCATED: 'Kết quả AI bị cắt ngang. Thử lại sau.',
  AI_UPSTREAM: 'Dịch vụ AI đang lỗi. Thử lại sau.',
  AI_TIMEOUT: 'Dịch vụ AI phản hồi quá lâu. Thử lại sau.',
  AI_UNSUPPORTED_TYPE: 'Chỉ câu Đúng/Sai, Một đáp án, Nhiều đáp án có lời giải theo phương án.',
  AI_TOO_FEW_OPTIONS: 'Câu cần ít nhất hai phương án.',
  AI_ARTIFACT_NOT_FOUND: 'Không tìm thấy bản nháp AI.',
  AI_ARTIFACT_NOT_DRAFT: 'Bản nháp này đã được duyệt hoặc bỏ. Tải lại để xem trạng thái mới.',
  AI_ARTIFACT_STALE: 'Phương án của câu đã đổi sau khi AI soạn nháp. Hãy bỏ nháp và gợi ý lại.',
  EXPLANATIONS_REQUIRED: 'Chưa có lời giải nào để lưu.',
  EXPLANATIONS_INVALID: 'Danh sách lời giải không hợp lệ.',
  EXPLANATIONS_STALE: 'Phương án của câu đã đổi. Tải lại rồi sửa tiếp.',
  EXPLANATION_TOO_LONG: `Mỗi lời giải tối đa ${OPTION_EXPLANATION_MAX} ký tự.`,
  QUESTION_NOT_FOUND: 'Câu hỏi không còn tồn tại hoặc đã bị ẩn.',
}

export function aiErrorMessage(error) {
  const code = error?.response?.data?.message
  return (typeof code === 'string' && MESSAGES[code]) || getApiError(error)
}

/** { [answerId]: text } từ danh sách phương án (GET /questions/{id}/explanations). */
export function explanationValues(options) {
  return Object.fromEntries((options || []).map((x) => [x.answerId, x.explanation ?? '']))
}

/** Giá trị soạn từ nháp AI: phương án có trong nháp lấy lời giải của nháp, còn lại giữ lời giải hiện có. */
export function draftValues(draft, options) {
  const base = explanationValues(options)
  for (const item of draft?.items || []) if (item.answerId in base) base[item.answerId] = item.explanation ?? ''
  return base
}

const clean = (text) => (text ?? '').trim()

/** Số phương án có lời giải khác hiện tại (so sau khi cắt khoảng trắng). */
export function explanationChanges(options, values) {
  return (options || []).filter((x) => clean(values?.[x.answerId]) !== clean(x.explanation)).length
}

/** Body PUT: chỉ phương án đã đổi; chuỗi rỗng = xóa lời giải. */
export function explanationPayload(options, values) {
  return { items: (options || []).filter((x) => clean(values?.[x.answerId]) !== clean(x.explanation))
    .map((x) => ({ answerId: x.answerId, explanation: clean(values?.[x.answerId]) })) }
}

/**
 * Body duyệt nháp: mọi phương án có trong nháp + phương án ngoài nháp mà giảng viên đã sửa tay (review N2 — AI có thể bỏ sót
 * phương án), theo thứ tự phương án của câu.
 */
export function approvePayload(draft, options, values) {
  const inDraft = new Set((draft?.items || []).map((x) => x.answerId))
  const ids = (options || []).map((x) => x.answerId)
    .filter((id) => inDraft.has(id) || clean(values?.[id]) !== clean(options.find((x) => x.answerId === id)?.explanation))
  for (const id of inDraft) if (!ids.includes(id)) ids.push(id)
  return { items: ids.map((answerId) => ({ answerId, explanation: clean(values?.[answerId]) })) }
}

/** Kết quả sinh nháp chỉ là nháp khi còn trạng thái draft (review R1). */
export const isDraft = (artifact) => artifact?.status === 'draft'

/** Lời giải quá dài → thông báo; hợp lệ → null. */
export function explanationProblem(values) {
  return Object.values(values || {}).some((text) => clean(text).length > OPTION_EXPLANATION_MAX) ? MESSAGES.EXPLANATION_TOO_LONG : null
}

/** Kết quả "Kiểm tra câu này": result.optionExplanations[] { optionId, explanation } → { [optionId]: text }. */
export function explanationsFromCheck(result) {
  return Object.fromEntries((result?.optionExplanations || []).filter((x) => x?.explanation).map((x) => [x.optionId, x.explanation]))
}

/** Lời giải trong DTO xem lại: option.explanation (BE chỉ gửi cho đáp án đúng + phương án đã chọn). */
export function explanationsFromOptions(options) {
  return Object.fromEntries((options || []).filter((x) => x?.explanation).map((x) => [x.id, x.explanation]))
}

export function formatUsd(value) {
  if (value == null || Number.isNaN(Number(value))) return '—'
  return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
}

/** Dòng trạng thái lượt dùng cho giảng viên. */
export function quotaText(status) {
  if (!status?.enabled) return ''
  const left = Math.max(0, (status.dailyLimit ?? 0) - (status.todayUsed ?? 0))
  return status.budgetExhausted ? 'Đã hết ngân sách AI tháng này.' : `Còn ${left}/${status.dailyLimit} lượt gợi ý hôm nay.`
}
