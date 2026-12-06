import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Select, Space, Table, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import StatusTag from '../../components/ui/StatusTag'
import { getClassMisconceptions } from '../../services/misconceptionService'
import { misconceptionErrorMessage, rateText, studentSummary } from '../../services/misconceptionView'
import { formatComputedAt } from '../../services/itemAnalysis'

// To-be T24 (Q24-4 a): "Hiểu sai thường gặp" của lớp — cùng lượt được tính với báo cáo lớp, lọc theo lịch. Không có đáp án đúng.
export default function MisconceptionTab({ classId }) {
  const [scheduleId, setScheduleId] = useState(undefined)
  const [schedules, setSchedules] = useState([])
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')   // lịch vừa chọn không được tính → quay về mọi lịch, giữ lý do
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true); setError('')
    try {
      const result = await getClassMisconceptions(classId, scheduleId)
      if (requestId !== requestRef.current) return
      setData(result)
      if (!scheduleId) setSchedules(result.schedules || [])
    } catch (failure) {
      if (requestId !== requestRef.current) return
      setData(null); setError(misconceptionErrorMessage(failure))
      if (failure?.response?.data?.message === 'SCHEDULE_NOT_COUNTED') {
        setError(''); setNotice(misconceptionErrorMessage(failure)); setScheduleId(undefined)
      }
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [classId, scheduleId])
  useEffect(() => { load() }, [load])

  return <div className="class-misconceptions">
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    {notice && <Alert type="warning" showIcon title={notice} className="page-alert" closable onClose={() => setNotice('')} />}
    <div className="page-toolbar">
      <Space wrap>
        <Select aria-label="Lịch thi" style={{ minWidth: 260 }} value={scheduleId ?? 'all'}
          onChange={(value) => { setNotice(''); setScheduleId(value === 'all' ? undefined : value) }}
          options={[{ value: 'all', label: 'Mọi lịch được tính' }, ...schedules.map((s) => ({ value: s.id, label: s.label }))]} />
      </Space>
      <div className="page-toolbar__end">
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Tải lại</Button>
      </div>
    </div>
    {data && <Typography.Paragraph data-testid="class-misconceptions-summary">
      {data.attemptCount} lượt thi · {data.items.length} hiểu sai được chọn
      <span className="muted"> · tính lúc {formatComputedAt(data.computedAtUtc)}</span>
    </Typography.Paragraph>}
    <Typography.Paragraph type="secondary">
      Tính trên các phương án sai đã được gắn hiểu sai trong ngân hàng câu (liên kết hiện tại). Tỉ lệ = số học viên đã chọn ít nhất một phương án
      gắn hiểu sai / số học viên có làm câu chứa phương án đó. Chỉ bài thi có lượt được tính như báo cáo lớp.
    </Typography.Paragraph>
    <Table rowKey="id" size="small" loading={loading} dataSource={data?.items || []} pagination={{ pageSize: 20, showSizeChanger: false }}
      scroll={{ x: 900 }} locale={{ emptyText: 'Chưa có học viên nào chọn phương án đã gắn hiểu sai' }}
      expandable={{ expandedRowRender: (row) => <div className="class-misconception__detail">
        {row.description && <Typography.Paragraph><strong>Cách sửa:</strong> {row.description}</Typography.Paragraph>}
        <Table rowKey="answerId" size="small" pagination={false} dataSource={row.options} columns={[
          { title: 'Câu', dataIndex: 'questionId', width: 80, render: (value) => `#${value}` },
          { title: 'Nội dung câu', dataIndex: 'questionContent', render: (value, option) => <span className="class-report__content">{value}
            {option.questionHidden && <span className="muted"> (đã ẩn)</span>}</span> },
          { title: 'Phương án sai', dataIndex: 'answerContent', width: 240 },
          { title: 'Số lần chọn', dataIndex: 'picks', width: 110, align: 'right' },
        ]} />
        <Typography.Paragraph className="mt-2" data-testid="class-misconception-students">
          <strong>Học viên mắc:</strong> {studentSummary(row.students, 20) || '—'}
        </Typography.Paragraph>
      </div> }}
      columns={[
        { title: 'Hiểu sai', dataIndex: 'name', render: (value, row) => <span><strong>{value}</strong>
          {row.hidden && <> <StatusTag tone="default">Đã ẩn/tạm ngừng</StatusTag></>}</span> },
        { title: 'Chương', dataIndex: 'chapterName', width: 160, render: (value) => value || '—' },
        { title: 'Học viên mắc', key: 'rate', width: 220, render: (_, row) => rateText(row) },
        { title: 'Số lượt chọn', dataIndex: 'picks', width: 110, align: 'right' },
        { title: 'Số câu', key: 'questions', width: 80, align: 'right', render: (_, row) => new Set(row.options.map((x) => x.questionId)).size },
      ]} />
  </div>
}
