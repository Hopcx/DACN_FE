import { BulbOutlined } from '@ant-design/icons'

// To-be T24 (Q24-5 a): dòng gợi ý dưới phương án SAI học viên đã chọn — chỉ hiện khi đã được xem đáp án (BE chỉ gửi lúc đó).
export default function MisconceptionHint({ hint }) {
  if (!hint?.name) return null
  return <div className="misconception-hint" role="note" data-testid="misconception-hint">
    <BulbOutlined aria-hidden="true" /> Có thể bạn đang hiểu sai: <strong>{hint.name}</strong>
    {hint.description ? <span> — {hint.description}</span> : null}
  </div>
}
