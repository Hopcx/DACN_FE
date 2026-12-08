import { useEffect, useState } from 'react'
import PageCard from '../ui/PageCard'
import { getTutorUsage } from '../../services/aiService'
import { formatUsd } from '../../services/aiView'
import { formatRate } from '../../services/tutorView'

const number = (value) => new Intl.NumberFormat('vi-VN').format(value ?? 0)

/**
 * To-be T28 (Q28-8 a): mức dùng gia sư AI 30 ngày — tỷ lệ mở / hiện sau câu sai, nấc sâu, hữu ích, báo sai (theo môn, không theo
 * học viên). Chi phí chỉ có khi máy chủ trả (Admin). Lỗi / không có quyền / AI tắt và chưa có dữ liệu → không hiện.
 */
export default function TutorUsageCard() {
  const [usage, setUsage] = useState(null)
  useEffect(() => {
    let alive = true
    getTutorUsage().then((value) => { if (alive) setUsage(value) }).catch(() => {})
    return () => { alive = false }
  }, [])
  if (!usage || (!usage.enabled && usage.total.shown === 0)) return null
  const t = usage.total
  return <PageCard>
    <h2 className="page-section-title">Gia sư AI — {usage.days} ngày gần nhất {!usage.enabled && <small>(đang tắt)</small>}</h2>
    <div className="ai-usage" data-testid="tutor-usage">
      <span><strong>{formatRate(t.openRate)}</strong><small>mở / {number(t.shown)} lần hiện sau câu sai</small></span>
      <span><strong>{number(t.level3)}</strong><small>lần xem giải thích đầy đủ</small></span>
      <span><strong>{number(t.helpful)}</strong><small>hữu ích ({number(t.notHelpful)} chưa hữu ích)</small></span>
      <span><strong>{number(t.reports)}</strong><small>báo sai ({number(usage.flaggedWaiting)} chờ xem)</small></span>
      <span><strong>{number(usage.generated)}</strong><small>lượt sinh mới</small></span>
      {usage.costUsd != null && <span><strong>{formatUsd(usage.costUsd)}</strong><small>chi phí</small></span>}
    </div>
    {usage.bySubject.length > 1 && <ul className="dash-note">
      {usage.bySubject.map((s) => <li key={s.subjectId}>{s.subjectName}: mở {formatRate(s.usage.openRate)} / {number(s.usage.shown)} lần hiện</li>)}
    </ul>}
    <p className="dash-note">Mô hình: {usage.model}. Tỷ lệ mở là tiêu chí đo của giai đoạn 3; bản bị báo sai xem trong ngân hàng câu hỏi (nút Gia sư AI).</p>
  </PageCard>
}
