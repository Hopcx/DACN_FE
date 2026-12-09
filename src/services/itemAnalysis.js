// To-be T22: hàm thuần cho chất lượng câu hỏi (Q22-3/4) và mức thành thạo có khoảng tin cậy (Q22-5) — chạy bằng node --test.
import { levelView } from './analysisView.js'

// Cờ do server tính (ItemAnalysis): nhãn, màu và giải thích ngắn cho giảng viên
export const ITEM_FLAGS = {
  suspectKey: { label: 'Có thể sai đáp án', tone: 'danger', hint: 'Học viên giỏi làm sai nhiều hơn học viên yếu, hoặc nhóm giỏi chọn một phương án sai nhiều hơn đáp án. Hãy kiểm tra lại đáp án.' },
  weakDiscrimination: { label: 'Phân biệt kém', tone: 'warning', hint: 'Câu không tách được học viên giỏi và yếu (độ phân biệt thấp).' },
  tooHard: { label: 'Quá khó', tone: 'warning', hint: 'Rất ít học viên làm đúng.' },
  tooEasy: { label: 'Quá dễ', tone: 'info', hint: 'Hầu hết học viên làm đúng.' },
  ineffectiveDistractor: { label: 'Phương án không hiệu quả', tone: 'info', hint: 'Có phương án sai gần như không ai chọn.' },
  lowData: { label: 'Ít dữ liệu', tone: 'default', hint: 'Chưa đủ lượt làm để kết luận về độ phân biệt.' },
  // To-be T29 (Q29-11): câu do AI soạn (đã duyệt) bị gắn cờ chất lượng → giảng viên xem lại
  aiReview: { label: 'Câu AI cần xem lại', tone: 'purple', hint: 'Câu do AI soạn nháp bị gắn cờ chất lượng. Hãy xem lại nội dung và đáp án.' },
}
export const flagView = (flag) => ITEM_FLAGS[flag] || { label: flag, tone: 'default', hint: '' }

const decimal2 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percent1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

/** Chỉ số 0–1 hoặc −1–1 hiển thị 2 chữ số: 0,45 / −0,20; không có → "—". */
export function formatIndex(value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  return Number.isFinite(number) ? decimal2.format(number) : '—'
}

/** Phần trăm 1 chữ số: 33,3%. */
export function formatPct(value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  return Number.isFinite(number) ? `${percent1.format(number)}%` : '—'
}

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })

/** Review T22 (7): thời điểm tính (UTC từ BE) theo giờ máy: "14:05 04/12/2026"; không hợp lệ → "—". */
export function formatComputedAt(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : timeFormat.format(date)
}

/** Độ khó kèm khoảng tin cậy: "0,50 (0,33–0,67)". */
export const formatDifficulty = (item) => item ? `${formatIndex(item.p)} (${formatIndex(item.pLow)}–${formatIndex(item.pHigh)})` : '—'

/** Màu của độ phân biệt r: âm → đỏ, dưới ngưỡng → cam, còn lại xanh; không có → mặc định. */
export function discriminationTone(r, threshold = 0.2) {
  if (r === null || r === undefined) return 'default'
  const number = Number(r)
  if (number < 0) return 'danger'
  return number < threshold ? 'warning' : 'success'
}

/** Cờ hiển thị: bỏ "Ít dữ liệu" khi đã có cờ khác (đã có nhãn riêng ở cột số lượt). */
export const visibleFlags = (flags) => (flags || []).filter((f) => f !== 'lowData')

/** Bộ lọc nhanh của bảng: tất cả / có cảnh báo / nghi sai đáp án. */
export function filterItems(items, mode) {
  const list = items || []
  if (mode === 'flagged') return list.filter((x) => visibleFlags(x.flags).length > 0)
  if (mode === 'suspectKey') return list.filter((x) => (x.flags || []).includes('suspectKey'))
  if (mode === 'ai') return list.filter((x) => x.aiOrigin)   // To-be T29
  return list
}

/** Đếm số câu theo cờ (cho dòng tóm tắt). */
export function flagCounts(items) {
  const counts = {}
  for (const item of items || []) for (const flag of item.flags || []) counts[flag] = (counts[flag] || 0) + 1
  return counts
}

/**
 * Thanh thành thạo: vị trí (0–100, đã kẹp) của khoảng tin cậy và giá trị trung bình, nhãn mức và mô tả cho trình đọc màn hình.
 * mastery = { mean, low, high, effectiveN, level, uncertain } do server tính.
 */
export function masteryView(mastery) {
  if (!mastery) return null
  const clamp = (v) => Math.min(100, Math.max(0, Number(v) || 0))
  const low = clamp(mastery.low), high = clamp(mastery.high), mean = clamp(mastery.mean)
  const level = levelView(mastery.level)
  return {
    low, high, mean, width: Math.max(0, high - low), level, uncertain: Boolean(mastery.uncertain),
    text: `${formatPct(mean)} (khoảng ${formatPct(low)}–${formatPct(high)})`,
    aria: `Thành thạo ước tính ${formatPct(mean)}, khoảng tin cậy 95% từ ${formatPct(low)} đến ${formatPct(high)}, ${level.label}` +
      `${mastery.uncertain ? ', chưa chắc chắn' : ''}`,
  }
}

/** Câu giải thích cách tính thành thạo (dưới bảng). */
export function masteryNote(t) {
  const halfLife = t?.halfLifeDays ?? 30
  return `Thành thạo ước tính từ các câu đã làm (đúng một phần được tính một phần); câu làm cách đây ${halfLife} ngày có trọng số bằng một nửa. ` +
    'Vạch đậm là giá trị ước tính, dải mờ là khoảng tin cậy 95%: dải càng rộng thì càng ít dữ liệu.'
}
