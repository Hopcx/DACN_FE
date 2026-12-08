import { getApiError } from '../api/response.js'

// To-be T28: gia sư AI "Vì sao em sai?" — hàm thuần (test bằng node --test). Contract 07-tobe-endpoints.md mục T28.
export const TUTOR_TYPES = [1, 2, 3]
export const TUTOR_LIMITS = { hint: 500, misconception: 800, explanation: 2500, selfCheck: 500 }

/** Thẻ chỉ hiện cho câu loại 1–3 làm SAI (không chọn gì cũng tính là sai). */
export function canShowTutor(question, isCorrect) {
  return !!question && TUTOR_TYPES.includes(question.questionTypeId) && isCorrect === false
}

/** Đích hỏi gia sư: practice / practiceReview / examReview dùng Id câu trong snapshot; notebook dùng Id câu ngân hàng. */
export function tutorTarget(source, contextId, id) {
  return source === 'notebook'
    ? { source, contextId: null, itemId: null, questionId: id }
    : { source, contextId, itemId: id, questionId: null }
}

export const targetKey = (t) => `${t.source}|${t.contextId ?? ''}|${t.itemId ?? ''}|${t.questionId ?? ''}`

/** Body POST /ai/tutor/events cho một câu. */
export function tutorEventBody(target, action, artifactId = null) {
  return { source: target.source, contextId: target.contextId, action, artifactId,
    items: [{ itemId: target.itemId, questionId: target.questionId }] }
}

/** Gom các sự kiện "shown" theo (nguồn, ngữ cảnh) thành lô ≤ 100 câu, bỏ trùng. */
export function groupShown(targets) {
  const groups = new Map()
  for (const t of targets) {
    const key = `${t.source}|${t.contextId ?? ''}`
    if (!groups.has(key)) groups.set(key, { source: t.source, contextId: t.contextId, action: 'shown', artifactId: null, items: [], seen: new Set() })
    const g = groups.get(key)
    const itemKey = `${t.itemId ?? ''}|${t.questionId ?? ''}`
    if (g.seen.has(itemKey)) continue
    g.seen.add(itemKey)
    g.items.push({ itemId: t.itemId, questionId: t.questionId })
  }
  const bodies = []
  for (const g of groups.values()) {
    for (let i = 0; i < g.items.length; i += 100) {
      bodies.push({ source: g.source, contextId: g.contextId, action: g.action, artifactId: null, items: g.items.slice(i, i + 100) })
    }
  }
  return bodies
}

/** Các nấc hiện được: nấc 2 bỏ qua khi AI không có nội dung "chỗ hiểu sai". */
export function tutorLevels(content) {
  if (!content) return []
  const levels = [{ level: 1, key: 'hint', title: 'Gợi ý hướng nghĩ', text: content.hint }]
  if (content.misconception?.trim()) levels.push({ level: 2, key: 'misconception', title: 'Chỗ bạn có thể đã hiểu sai', text: content.misconception })
  levels.push({ level: 3, key: 'explanation', title: 'Giải thích từng bước', text: content.explanation })
  return levels.filter((x) => x.text?.trim())
}

/** Nấc kế tiếp sau nấc đang mở (null = đã mở hết). */
export function nextTutorLevel(content, shown) {
  const levels = tutorLevels(content)
  const i = levels.findIndex((x) => x.level === shown)
  return i >= 0 && i + 1 < levels.length ? levels[i + 1] : null
}

/** Hành động ghi nhận khi mở một nấc. */
export const levelAction = (level) => (level === 1 ? 'opened' : level === 2 ? 'level2' : 'level3')

const FALLBACK = {
  AI_TUTOR_HIDDEN: 'Gợi ý AI cho lựa chọn này đang chờ giảng viên kiểm tra.',
  AI_DAILY_LIMIT: 'Bạn đã dùng hết lượt hỏi gia sư AI hôm nay.',
  AI_BUDGET_EXCEEDED: 'Gia sư AI tạm dừng vì đã hết ngân sách tháng này.',
  AI_RATE_LIMITED: 'Bạn hỏi hơi nhanh. Thử lại sau một phút.',
}

/** Lý do không có nội dung AI (fallback) → câu hiển thị; luôn hướng về lời giải tĩnh của giảng viên. */
export function tutorFallbackText(reason) {
  const head = FALLBACK[reason] || 'Gia sư AI tạm thời không trả lời được.'
  return `${head} Bạn xem lời giải của giảng viên ở phía trên nhé.`
}

const ERRORS = {
  AI_DISABLED: 'Gia sư AI đang tắt.',
  AI_TUTOR_LOCKED_EXAM: 'Gia sư AI tạm khóa khi bạn đang có bài thi chưa nộp.',
  AI_TUTOR_NOT_REVEALED: 'Chưa thể hỏi gia sư cho câu này.',
  AI_TUTOR_NOT_WRONG: 'Gia sư chỉ hỗ trợ câu bạn làm sai.',
  AI_UNSUPPORTED_TYPE: 'Gia sư chỉ hỗ trợ câu Đúng/Sai, Một đáp án, Nhiều đáp án.',
  AI_TUTOR_CONTEXT_NOT_FOUND: 'Không tìm thấy bài làm.',
  AI_TUTOR_QUESTION_NOT_FOUND: 'Không tìm thấy câu hỏi.',
  AI_ARTIFACT_NOT_FOUND: 'Không tìm thấy nội dung gia sư.',
  AI_RATE_LIMITED: 'Bạn thao tác hơi nhanh. Thử lại sau một phút.',
  TUTOR_HINT_INVALID: 'Nấc 1 và nấc 3 bắt buộc, và không vượt giới hạn ký tự.',
  QUESTION_NOT_FOUND: 'Câu hỏi không còn tồn tại hoặc đã bị ẩn.',
}

export function tutorErrorMessage(error) {
  const code = error?.response?.data?.message
  return (typeof code === 'string' && ERRORS[code]) || getApiError(error)
}

/** Dòng thống kê một bản gợi ý cho giảng viên; chi phí chỉ có khi máy chủ trả (Admin) — review R2. */
export function tutorHintMeta(item, formatCost) {
  const parts = [item.model]
  if (item.costUsd !== null && item.costUsd !== undefined) parts.push(formatCost(item.costUsd))
  parts.push(`mở ${item.opened}`, `hữu ích ${item.helpful}`, `chưa hữu ích ${item.notHelpful}`, `báo sai ${item.reports}`)
  return parts.join(' · ') + (item.edited ? ' · đã sửa' : '')
}

export const TUTOR_STATUS_LABELS = {
  draft: 'Chưa kiểm duyệt', approved: 'Đã duyệt', flagged: 'Bị báo sai', hidden: 'Đã ẩn',
}

/** Bản sửa của giảng viên: cắt khoảng trắng; lỗi = nấc 1/3 trống hoặc quá dài. */
export function tutorEdit(values) {
  const v = Object.fromEntries(Object.keys(TUTOR_LIMITS).map((k) => [k, (values?.[k] ?? '').trim()]))
  const tooLong = Object.entries(TUTOR_LIMITS).some(([k, max]) => v[k].length > max)
  return { body: v, valid: !!v.hint && !!v.explanation && !tooLong }
}

/** Tỷ lệ dạng "42%" (null → "—"). */
export const formatRate = (value) => (value == null ? '—' : `${Math.round(value * 100)}%`)
