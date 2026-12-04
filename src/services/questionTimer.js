// T21 (QT21-5): đo thời gian từng câu đang hiện trên màn hình — hàm thuần (không DOM) để chạy bằng node --test.
// Trạng thái: { current: id câu đang xem | null, since: mốc bắt đầu đếm (ms, performance.now) | null khi tạm dừng, totals: { id: ms } }.
// Chỉ đếm khi tab đang hiện. Số liệu chỉ để phân tích; server kẹp lại theo thời gian thực, không ảnh hưởng điểm.

/** Bắt đầu từ thời gian đã lưu trên server (tải lại trang vẫn cộng dồn tiếp). */
export function createTimer(saved = []) {
  const totals = {}
  for (const answer of saved || []) {
    if (answer?.questionId && Number.isFinite(answer.timeMs) && answer.timeMs > 0) totals[answer.questionId] = answer.timeMs
  }
  return { current: null, since: null, totals }
}

function settle(state, now) {
  if (state.current == null || state.since == null) return state
  const spent = Math.max(0, now - state.since)
  return { ...state, since: now, totals: { ...state.totals, [state.current]: (state.totals[state.current] || 0) + spent } }
}

/** Chuyển sang câu khác (hoặc null khi rời bài): chốt thời gian câu cũ, bắt đầu đếm câu mới nếu tab đang hiện. */
export function focusQuestion(state, questionId, now, visible = true) {
  const settled = settle(state, now)
  return { ...settled, current: questionId ?? null, since: questionId != null && visible ? now : null }
}

/** Tab ẩn → tạm dừng; tab hiện lại → đếm tiếp câu đang xem. */
export function setVisible(state, visible, now) {
  if (!visible) return { ...settle(state, now), since: null }
  return state.current != null && state.since == null ? { ...state, since: now } : state
}

/** Tổng thời gian (ms, số nguyên) tại thời điểm `now`, gồm cả đoạn đang đếm. */
export function totalsAt(state, now) {
  const totals = settle(state, now).totals
  return Object.fromEntries(Object.entries(totals).map(([id, ms]) => [id, Math.round(ms)]))
}

/** Gắn timeMs vào payload lưu bài (câu chưa từng xem: không gửi, server giữ giá trị cũ). */
export function withTimes(payload, totals) {
  return (payload || []).map((answer) => (totals?.[answer.questionId] > 0 ? { ...answer, timeMs: totals[answer.questionId] } : answer))
}

/** Tổng thời gian chưa gửi lên server (so với lần lưu gần nhất) — để quyết định có cần lưu dù đáp án không đổi. */
export function unsentMs(totals, sent) {
  return Object.entries(totals || {}).reduce((sum, [id, ms]) => sum + Math.max(0, ms - (sent?.[id] || 0)), 0)
}

/** Hiển thị thời gian làm câu: "45 giây", "2 phút 5 giây"; không có số liệu → null. */
export function formatQuestionTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return null
  const seconds = Math.max(1, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes} phút ${seconds % 60} giây` : `${seconds} giây`
}

/** Nhãn kết quả câu khi xem lại: đúng / đúng một phần / sai (scoreFraction 0–1 do server tính). */
export function partialLabel(isCorrect, scoreFraction) {
  if (isCorrect) return { tone: 'success', text: 'Đúng' }
  if (Number(scoreFraction) > 0) return { tone: 'warning', text: 'Đúng một phần' }
  return { tone: 'error', text: 'Sai' }
}

/** Điểm hiển thị kiểu Việt Nam: 0,5 / 1,25 (tối đa 2 chữ số thập phân). */
export function formatPoints(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return number.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
}
