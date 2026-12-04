import { Tag } from 'antd'
import { formatPoints, formatQuestionTime, partialLabel } from '../../services/questionTimer'

// T21: nhãn kết quả câu khi xem lại / kiểm tra từng câu — Đúng / Đúng một phần / Sai, điểm đạt được (nếu có) và thời gian làm câu.
// Số liệu do server tính theo cách chấm chụp trong snapshot; bài làm trước T21 không có scoreFraction/timeMs → chỉ Đúng/Sai.
export default function ReviewScore({ isCorrect, scoreFraction, earnedPoints, point, timeMs }) {
  const label = partialLabel(isCorrect, scoreFraction)
  const hasPoints = point != null && earnedPoints != null
  const time = formatQuestionTime(timeMs)
  return <span className="review-score">
    <Tag className="ml-2" color={label.tone} data-testid="review-score-label">
      {label.text}{hasPoints ? ` · ${formatPoints(earnedPoints)}/${formatPoints(point)} điểm` : ''}
    </Tag>
    {time && <Tag className="ml-1" data-testid="review-score-time">Thời gian: {time}</Tag>}
  </span>
}
