import { getApiError } from '../api/response.js'

// To-be T29: hàm thuần cho ma trận đề (chương × mức độ), xem trước mã đề, đổi câu trong ô và nháp câu AI — chạy bằng node --test.
// Contract 07-tobe-endpoints.md mục T29.
export const MAX_VARIANTS = 10
export const MAX_CELLS = 200
export const MAX_CODE = 50
export const DRAFT_TYPES = [1, 2, 3]
export const DRAFT_MAX_COUNT = 5
export const DRAFT_NOTE_MAX = 2000
export const ANY_CHAPTER = 'any'

/** Khóa ô: "chương:mức độ"; chương null = "any" (mọi chương). */
export const cellKey = (chapterId, levelId) => `${chapterId ?? ANY_CHAPTER}:${levelId}`

/** [{ chapterId, questionLevelId, count }] → { [khóa]: số câu }. */
export function countsFromCells(cells) {
  const counts = {}
  for (const c of cells || []) if (Number(c?.count) > 0) counts[cellKey(c.chapterId, c.questionLevelId)] = Number(c.count)
  return counts
}

/** { [khóa]: số câu } → danh sách ô có số câu > 0 (thứ tự ổn định: chương có tên trước, "mọi chương" sau). */
export function cellsFromCounts(counts) {
  return Object.entries(counts || {})
    .filter(([, n]) => Number(n) > 0)
    .map(([key, n]) => {
      const [chapter, level] = key.split(':')
      return { chapterId: chapter === ANY_CHAPTER ? null : Number(chapter), questionLevelId: Number(level), count: Number(n) }
    })
    .sort((a, b) => (a.chapterId == null) - (b.chapterId == null) || (a.chapterId ?? 0) - (b.chapterId ?? 0) || a.questionLevelId - b.questionLevelId)
}

export const countsTotal = (counts) => Object.values(counts || {}).reduce((sum, n) => sum + (Number(n) || 0), 0)

/** Kiểm tra trước khi lưu; hợp lệ → null. */
export function blueprintProblem(counts, numberOfQuestions, params = {}) {
  const total = countsTotal(counts)
  if (total === 0) return 'Ma trận chưa có câu nào.'
  if (cellsFromCounts(counts).length > MAX_CELLS) return `Ma trận tối đa ${MAX_CELLS} ô.`
  if (total !== Number(numberOfQuestions)) return `Tổng ma trận ${total} câu, bài thi cần đúng ${numberOfQuestions} câu.`
  const variants = Number(params.variantCount ?? 1)
  if (!Number.isInteger(variants) || variants < 1 || variants > MAX_VARIANTS) return `Số mã đề từ 1 đến ${MAX_VARIANTS}.`
  if (params.targetP != null && (Number(params.targetP) < 0 || Number(params.targetP) > 1)) return 'p mục tiêu phải từ 0 đến 1.'
  if (params.exposureDays != null && (Number(params.exposureDays) < 0 || Number(params.exposureDays) > 3650)) return 'Số ngày lộ đề từ 0 đến 3650.'
  if (params.maxOverlapPercent != null && (Number(params.maxOverlapPercent) < 0 || Number(params.maxOverlapPercent) > 100))
    return '% trùng tối đa từ 0 đến 100.'
  return null
}

/** Body PUT ma trận. */
export function blueprintPayload(counts, params = {}) {
  const orNull = (v) => (v === undefined || v === '' ? null : v)
  return {
    cells: cellsFromCounts(counts), targetP: orNull(params.targetP), exposureDays: orNull(params.exposureDays) ?? 365,
    allowExposed: Boolean(params.allowExposed), variantCount: orNull(params.variantCount) ?? 1, maxOverlapPercent: orNull(params.maxOverlapPercent),
  }
}

/** Số liệu khả dụng của một ô từ GET /cells. */
export function cellStat(cellsView, chapterId, levelId) {
  return (cellsView?.cells || []).find((c) => (c.chapterId ?? null) === (chapterId ?? null) && c.questionLevelId === levelId) || null
}

/** Chú thích dưới ô: "còn 6 · lộ 2 · p 0,55". */
export function cellHint(stat) {
  if (!stat) return 'còn 0'
  const parts = [`còn ${stat.available}`]
  if (stat.exposed > 0) parts.push(`lộ ${stat.exposed}`)
  if (stat.meanP != null) parts.push(`p ${formatP(stat.meanP)}`)
  return parts.join(' · ')
}

const decimal2 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function formatP(value) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  return Number.isFinite(n) ? decimal2.format(n) : '—'
}
export const formatShare = (value) => (value == null ? '—' : `${Math.round(Number(value) * 100)}%`)

export const BLUEPRINT_WARNINGS = {
  P_SPREAD: 'Độ khó trung bình giữa các mã đề chênh nhau hơn 0,03 — thử seed khác, thêm câu hoặc bớt số mã đề.',
  EXPOSED_USED: 'Một số ô thiếu câu chưa lộ nên phải dùng câu đã xuất hiện trong bài thi gần đây.',
  OVERLAP_LIMIT: 'Tỉ lệ câu trùng giữa hai mã đề vượt ngưỡng đã đặt.',
}
export const warningText = (code) => BLUEPRINT_WARNINGS[code] || code

/** Dòng ô thiếu câu. */
export function shortageText(s) {
  return `${s.chapterName || 'Mọi chương'} / ${s.levelName || `mức #${s.questionLevelId}`}: còn ${s.available}/${s.needed} câu`
}

const FALLBACK = {
  EXAM_NOT_FOUND: 'Bài thi không tồn tại.',
  BLUEPRINT_NOT_FOUND: 'Bài thi chưa có ma trận. Hãy lưu ma trận trước.',
  BLUEPRINT_LOCKED: 'Bài thi đã công khai; không sửa ma trận.',
}

/** Thông điệp lỗi ma trận: server trả "MÃ: diễn giải" → hiện phần diễn giải. */
export function blueprintErrorMessage(error) {
  const message = error?.response?.data?.message
  if (typeof message === 'string') {
    const match = /^([A-Z_]+)(?::\s*(.+))?$/s.exec(message)
    if (match) return match[2] ? match[2].charAt(0).toUpperCase() + match[2].slice(1) : FALLBACK[match[1]] || getApiError(error)
  }
  return getApiError(error)
}

/** Câu có khớp ô (chương null = mọi chương). */
export const matchesCell = (candidate, cell) =>
  candidate?.levelId === cell?.questionLevelId && (cell?.chapterId == null || candidate?.chapterId === cell.chapterId)

/** Chỉ số của một mã đề từ danh sách câu: p trung bình, tỉ lệ câu có dữ liệu, câu đã lộ. */
export function variantStats(questionIds, byId) {
  const items = (questionIds || []).map((id) => byId.get(id)).filter(Boolean)
  if (!items.length) return { meanP: null, dataShare: null, exposedIds: [] }
  const round3 = (v) => Math.round(v * 1000) / 1000
  return {
    meanP: round3(items.reduce((s, x) => s + Number(x.p), 0) / items.length),
    dataShare: round3(items.filter((x) => x.hasData).length / items.length),
    exposedIds: items.filter((x) => x.exposed).map((x) => x.id),
  }
}

export const candidateMap = (candidates) => new Map((candidates || []).map((c) => [c.id, c]))

/**
 * Câu có thể thay cho một câu LẺ trong ô (Q29 — chỉ đổi câu lẻ; câu thuộc đoạn đổi bằng seed khác): cùng ô, không thuộc đoạn,
 * chưa có trong mã đề. Ưu tiên câu chưa lộ, rồi p gần câu cũ.
 */
export function swapChoices(variant, cell, questionId, candidates) {
  const byId = candidateMap(candidates)
  const current = byId.get(questionId)
  if (!current || current.groupId != null) return []
  const used = new Set(variant?.questionIds || [])
  return (candidates || [])
    .filter((c) => c.groupId == null && !used.has(c.id) && matchesCell(c, cell))
    .sort((a, b) => Number(a.exposed) - Number(b.exposed) || Math.abs(a.p - current.p) - Math.abs(b.p - current.p) || a.id - b.id)
}

/** Thay câu trong một mã đề (giữ vị trí), tính lại chỉ số. */
export function swapQuestion(variant, cellIndex, oldId, newId, candidates) {
  const questionIds = variant.questionIds.map((id) => (id === oldId ? newId : id))
  const cells = variant.cells.map((ids, i) => (i === cellIndex ? ids.map((id) => (id === oldId ? newId : id)) : ids))
  return { ...variant, questionIds, cells, ...variantStats(questionIds, candidateMap(candidates)), edited: true }
}

/** Câu trùng giữa từng cặp mã đề, tính lại từ danh sách câu hiện tại (sau khi đổi tay) — % theo số câu của mã đề. */
export function variantOverlaps(variants) {
  const list = variants || []
  const result = []
  for (let a = 0; a < list.length; a += 1) {
    const ids = new Set(list[a].questionIds)
    for (let b = a + 1; b < list.length; b += 1) {
      const shared = list[b].questionIds.filter((id) => ids.has(id)).length
      const size = list[a].questionIds.length || 1
      result.push({ a, b, shared, percent: Math.round((1000 * shared) / size) / 10 })
    }
  }
  return result
}

/** Chênh p giữa các mã đề (max − min). */
export function planSpread(variants) {
  const values = (variants || []).map((v) => Number(v.meanP)).filter(Number.isFinite)
  return values.length ? Math.round((Math.max(...values) - Math.min(...values)) * 1000) / 1000 : 0
}

/** Kiểm tra mã đề trước khi tạo: trống, quá dài, trùng (không phân biệt hoa thường), trùng mã đã có của bài. */
export function codesProblem(codes, existingCodes = []) {
  const clean = (codes || []).map((c) => (c ?? '').trim())
  if (clean.some((c) => !c)) return 'Nhập mã cho mọi mã đề.'
  if (clean.some((c) => c.length > MAX_CODE)) return `Mã đề tối đa ${MAX_CODE} ký tự.`
  const keys = clean.map((c) => c.toLowerCase())
  if (new Set(keys).size !== keys.length) return 'Mã đề bị trùng.'
  const existing = new Set((existingCodes || []).map((c) => String(c).trim().toLowerCase()))
  const taken = clean.find((c) => existing.has(c.toLowerCase()))
  return taken ? `Mã đề ${taken} đã có trong bài thi.` : null
}

/** Body POST variants. */
export const variantsPayload = (variants, codes) =>
  ({ variants: (variants || []).map((v, i) => ({ code: (codes?.[i] ?? v.suggestedCode).trim(), questionIds: v.questionIds })) })

// --- Nháp câu AI ---
export const AI_ORIGIN = {
  aiDraft: { label: 'AI – chưa duyệt', color: 'orange', hint: 'Câu do AI soạn nháp, chưa được giảng viên duyệt: không vào đề/luyện tập.' },
  ai: { label: 'AI', color: 'purple', hint: 'Câu do AI soạn nháp, đã được giảng viên duyệt.' },
}
export const aiOriginView = (origin) => AI_ORIGIN[origin] || null

/** Kiểm tra form "AI soạn nháp"; hợp lệ → null. */
export function draftRequestProblem(values) {
  if (!values?.questionLevelId) return 'Chọn mức độ.'
  if (!DRAFT_TYPES.includes(Number(values.questionTypeId))) return 'AI chỉ soạn câu Đúng/Sai, Một đáp án, Nhiều đáp án.'
  const count = Number(values.count)
  if (!Number.isInteger(count) || count < 1 || count > DRAFT_MAX_COUNT) return `Mỗi lần soạn 1–${DRAFT_MAX_COUNT} câu.`
  if ((values.note ?? '').trim().length > DRAFT_NOTE_MAX) return `Ghi chú tối đa ${DRAFT_NOTE_MAX} ký tự.`
  return null
}

export const draftPayload = (values) => ({
  chapterId: values.chapterId ?? null, questionLevelId: values.questionLevelId, questionTypeId: values.questionTypeId,
  count: values.count, note: (values.note ?? '').trim() || null,
})

/** Kết quả một lần soạn: "Đã tạo 2 câu nháp · bỏ 1 câu trùng". */
export function draftResultText(result) {
  const created = result?.created?.length ?? 0
  const parts = [created ? `Đã tạo ${created} câu nháp (chưa dùng được cho tới khi duyệt)` : 'Không tạo được câu mới']
  if (result?.droppedDuplicates) parts.push(`bỏ ${result.droppedDuplicates} câu trùng với ngân hàng`)
  if (result?.droppedInvalid) parts.push(`bỏ ${result.droppedInvalid} câu sai khuôn`)
  return parts.join(' · ')
}

const DRAFT_MESSAGES = {
  AI_DISABLED: 'Trợ lý AI đang tắt trên máy chủ.',
  AI_BUDGET_EXCEEDED: 'Đã hết ngân sách AI của tháng này.',
  AI_DAILY_LIMIT: 'Bạn đã dùng hết lượt gợi ý AI hôm nay.',
  AI_RATE_LIMITED: 'Bạn bấm quá nhanh. Thử lại sau một phút.',
  AI_REFUSED: 'AI từ chối soạn câu với yêu cầu này. Hãy sửa ghi chú hoặc tự soạn.',
  AI_BAD_OUTPUT: 'AI trả kết quả không dùng được. Thử lại sau.',
  AI_TRUNCATED: 'Kết quả AI bị cắt ngang. Thử bớt số câu.',
  AI_UPSTREAM: 'Dịch vụ AI đang lỗi. Thử lại sau.',
  AI_TIMEOUT: 'Dịch vụ AI phản hồi quá lâu. Thử lại sau.',
  AI_UNSUPPORTED_TYPE: 'AI chỉ soạn câu Đúng/Sai, Một đáp án, Nhiều đáp án.',
  AI_DRAFT_INVALID: `Yêu cầu không hợp lệ (mỗi lần 1–${DRAFT_MAX_COUNT} câu).`,
  AI_DRAFT_NOTE_TOO_LONG: `Ghi chú tối đa ${DRAFT_NOTE_MAX} ký tự.`,
  AI_DRAFT_NOT_FOUND: 'Không còn câu nháp này (đã duyệt hoặc bỏ). Tải lại danh sách.',
  AI_DRAFT_NOT_PENDING: 'Câu nháp này đã được xử lý. Tải lại danh sách.',
  AI_DRAFT_NOT_APPROVED: 'Câu do AI soạn phải được duyệt ở mục "Câu AI chờ duyệt" trước khi kích hoạt.',
  AI_DRAFT_DISCARDED: 'Câu do AI soạn đã bị bỏ nên không thể dùng lại. Hãy tạo câu mới.',
  AI_DRAFT_SUBJECT_LOCKED: 'Câu AI đang chờ duyệt không được đổi môn. Hãy duyệt hoặc bỏ trước.',
  CHAPTER_INVALID: 'Chương không thuộc môn học hoặc đã bị ẩn.',
  LEVEL_INVALID: 'Mức độ không tồn tại hoặc đã ngừng.',
  SUBJECT_NOT_FOUND: 'Môn học không tồn tại.',
}

export function draftErrorMessage(error) {
  const message = error?.response?.data?.message
  if (typeof message === 'string') {
    const code = message.split(':')[0].trim()
    if (DRAFT_MESSAGES[code]) return DRAFT_MESSAGES[code]
  }
  return getApiError(error)
}

/** Tỉ lệ bị gắn cờ (0–1) → "12%"; chưa có dữ liệu → "—". */
export const formatRate = (value) => (value == null ? '—' : `${Math.round(Number(value) * 100)}%`)

/** Câu kết luận hậu kiểm. */
export function auditVerdict(audit) {
  if (!audit) return ''
  if (!audit.aiWithData) return 'Chưa có câu AI nào đủ lượt thi để so sánh.'
  if (audit.humanFlagRate == null) return `Câu AI bị gắn cờ ${formatRate(audit.aiFlagRate)}; chưa có câu giảng viên soạn đủ dữ liệu để so.`
  const diff = Number(audit.aiFlagRate) - Number(audit.humanFlagRate)
  const trend = diff > 0.05 ? 'cao hơn rõ' : diff < -0.05 ? 'thấp hơn' : 'tương đương'
  return `Câu AI bị gắn cờ ${formatRate(audit.aiFlagRate)}, câu giảng viên soạn ${formatRate(audit.humanFlagRate)} — ${trend}.`
}
