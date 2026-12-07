import { CommentOutlined } from '@ant-design/icons'

// To-be T27: lời giải của một phương án ("Vì sao…"). BE chỉ gửi cho đáp án đúng và phương án học viên đã chọn.
export default function OptionExplanation({ text }) {
  if (!text) return null
  return <div className="option-explanation" role="note" data-testid="option-explanation">
    <CommentOutlined aria-hidden="true" /> <strong>Vì sao:</strong> {text}
  </div>
}
