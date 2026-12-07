// To-be T26 (WCAG 2.2): nhắc thời gian còn lại cho trình đọc màn hình — chỉ ở các mốc, không đọc từng giây
export const MILESTONES = [600, 300, 60]

// Trả { milestone, announced } khi vừa qua một mốc chưa nhắc; nhiều mốc cùng lúc (vd. tải trang khi còn 4 phút) → chỉ nhắc mốc gần nhất
export function nextMilestone(remainingSeconds, announced = new Set()) {
  if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0) return { milestone: null, announced }
  const crossed = MILESTONES.filter((m) => remainingSeconds <= m && !announced.has(m))
  if (crossed.length === 0) return { milestone: null, announced }
  const next = new Set(announced)
  crossed.forEach((m) => next.add(m))
  return { milestone: Math.min(...crossed), announced: next }
}

export const milestoneMessage = (milestone) => `Còn ${Math.round(milestone / 60)} phút làm bài.`

// Giảng viên cộng giờ giữa chừng → thông báo phần tăng thêm
export function extraNotice(previousMinutes, nextMinutes) {
  const added = (Number(nextMinutes) || 0) - (Number(previousMinutes) || 0)
  return added > 0 ? `Bạn được cộng thêm ${added} phút.` : ''
}

// Nhãn gia hạn theo hồ sơ học viên (0 → không hiện)
export const extraTimeLabel = (percent) => (Number(percent) > 0 ? `Gia hạn +${Number(percent)}%` : '')
