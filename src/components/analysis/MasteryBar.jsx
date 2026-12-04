import StatusTag from '../ui/StatusTag'
import { masteryView } from '../../services/itemAnalysis'

// To-be T22 (Q22-5): thanh thành thạo — dải = khoảng tin cậy 95%, vạch = giá trị ước tính; kèm mức và nhãn "chưa chắc chắn".
export default function MasteryBar({ mastery, compact = false }) {
  const view = masteryView(mastery)
  if (!view) return <span className="muted">—</span>
  return <span className={`mastery${compact ? ' mastery--compact' : ''}`} data-testid="mastery-bar">
    <span className="mastery__track" role="img" aria-label={view.aria}>
      <span className={`mastery__band mastery__band--${view.level.tone}`} style={{ left: `${view.low}%`, width: `${view.width}%` }} />
      <span className="mastery__mean" style={{ left: `${view.mean}%` }} />
    </span>
    <span className="mastery__text">{view.text}</span>
    <StatusTag tone={view.level.tone}>{view.level.label}</StatusTag>
    {view.uncertain && view.level.label !== 'Chưa đủ dữ liệu' && <StatusTag tone="default">Chưa chắc chắn</StatusTag>}
  </span>
}
