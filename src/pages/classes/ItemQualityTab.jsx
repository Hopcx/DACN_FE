import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Segmented, Select, Space, Table, Tag, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import ItemQualityDetail, { ItemFlags } from '../../components/analysis/ItemQualityDetail'
import StatusTag from '../../components/ui/StatusTag'
import { getApiError } from '../../api/response'
import { getTeacherClassItemAnalysis } from '../../services/classService'
import { rankingErrorMessage } from '../../services/classRanking'
import { discriminationTone, filterItems, flagCounts, formatComputedAt, formatDifficulty, formatIndex } from '../../services/itemAnalysis'

const FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'flagged', label: 'Có cảnh báo' },
  { value: 'suspectKey', label: 'Có thể sai đáp án' },
  { value: 'ai', label: 'Câu AI' },   // To-be T29
]

// To-be T22 (Q22-3/4): chất lượng câu hỏi của lớp — chỉ bài thi, lượt được tính như báo cáo lớp. Đổi lớp thì tạo lại (key).
export default function ItemQualityTab({ classId }) {
  const [scheduleId, setScheduleId] = useState(undefined)
  const [schedules, setSchedules] = useState([])
  const [data, setData] = useState(null)
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true); setError('')
    try {
      const result = await getTeacherClassItemAnalysis(classId, scheduleId)
      if (requestId !== requestRef.current) return
      setData(result)
      if (!scheduleId) setSchedules(result.schedules || [])
    } catch (failure) {
      if (requestId !== requestRef.current) return
      setData(null); setError(rankingErrorMessage(failure, getApiError(failure)))
      // Review T22 (6): lịch vừa bị bỏ tính → quay về "Mọi lịch" (thông báo vẫn giữ để giải thích)
      if (failure?.response?.data?.message === 'SCHEDULE_NOT_COUNTED') setScheduleId(undefined)
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [classId, scheduleId])
  useEffect(() => { load() }, [load])

  const t = data?.thresholds
  const counts = flagCounts(data?.items)
  const items = filterItems(data?.items, filter)
  return <div className="item-quality">
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    <div className="page-toolbar">
      <Space wrap>
        <Select aria-label="Lịch thi" style={{ minWidth: 260 }} value={scheduleId ?? 'all'}
          onChange={(value) => setScheduleId(value === 'all' ? undefined : value)}
          options={[{ value: 'all', label: 'Mọi lịch được tính' }, ...schedules.map((s) => ({ value: s.id, label: s.label }))]} />
        <Segmented aria-label="Lọc câu" value={filter} onChange={setFilter} options={FILTERS} />
      </Space>
      <div className="page-toolbar__end">
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Tải lại</Button>
      </div>
    </div>
    {data && <Typography.Paragraph className="item-quality__summary" data-testid="item-quality-summary">
      {data.attemptCount} lượt thi · {data.items.length} câu
      {counts.suspectKey > 0 && <> · <StatusTag tone="danger">{counts.suspectKey} câu có thể sai đáp án</StatusTag></>}
      {counts.weakDiscrimination > 0 && <> · <StatusTag tone="warning">{counts.weakDiscrimination} câu phân biệt kém</StatusTag></>}
      {counts.aiReview > 0 && <> · <StatusTag tone="purple">{counts.aiReview} câu AI cần xem lại</StatusTag></>}
      {data.truncated && <span className="muted"> · chỉ hiện 500 câu đầu</span>}
      <span className="muted"> · tính lúc {formatComputedAt(data.computedAtUtc)} (số liệu cập nhật sau tối đa 5 phút)</span>
    </Typography.Paragraph>}
    {t && <Typography.Paragraph type="secondary">
      Độ khó p là điểm trung bình của câu (0–1, tính cả đúng một phần), kèm khoảng tin cậy 95%. Độ phân biệt r so điểm câu với điểm phần còn lại
      của bài: r &lt; {formatIndex(t.weakDiscriminationBelow)} là phân biệt kém, r âm nghĩa là học viên giỏi làm sai nhiều hơn — hãy kiểm tra đáp án.
      Cờ độ khó cần ít nhất {t.minAnswers} lượt; cờ độ phân biệt cần ít nhất {t.minDiscrimination} lượt. Nhóm trên/dưới là 27% lượt có điểm
      phần còn lại cao nhất/thấp nhất; lượt đồng điểm ở ranh giới được chia cố định nên lớp nhỏ, đề ngắn có thể làm D dao động. Chỉ bài thi; không hiện đáp án đúng.
    </Typography.Paragraph>}
    <Table rowKey="questionId" size="small" loading={loading} dataSource={items} pagination={{ pageSize: 20, showSizeChanger: false }}
      scroll={{ x: 980 }} locale={{ emptyText: 'Chưa có dữ liệu bài thi được tính' }}
      expandable={{ expandedRowRender: (row) => <ItemQualityDetail item={row} thresholds={t} /> }}
      columns={[
        { title: 'Mã câu', dataIndex: 'questionId', width: 80 },
        { title: 'Nội dung', dataIndex: 'content', render: (value, row) => <span className="class-report__content">{value}
          {row.hidden && <span className="muted"> (đã ẩn)</span>}{row.aiOrigin && <Tag color="purple" className="ml-2">AI</Tag>}</span> },
        { title: 'Chương', dataIndex: 'chapterName', width: 140, render: (value) => value || '—' },
        { title: 'Số lượt', dataIndex: 'answers', width: 80, align: 'right' },
        { title: 'Độ khó p', key: 'p', width: 140, align: 'right', render: (_, row) => formatDifficulty(row) },
        { title: 'Độ phân biệt r', dataIndex: 'discrimination', width: 120, align: 'right',
          render: (value) => <StatusTag tone={discriminationTone(value, t?.weakDiscriminationBelow)}>{formatIndex(value)}</StatusTag> },
        { title: 'Cảnh báo', key: 'flags', width: 240, render: (_, row) => <ItemFlags item={row} /> },
      ]} />
  </div>
}
