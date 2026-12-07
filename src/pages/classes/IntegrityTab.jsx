import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Select, Space, Switch, Table, Tag, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { getApiError } from '../../api/response'
import StatusTag from '../../components/ui/StatusTag'
import IntegrityTimelineDrawer from '../../components/integrity/IntegrityTimelineDrawer'
import { getClassIntegrity } from '../../services/integrityService'
import { flagLabel, securityLabel } from '../../services/integrityView'
import { formatVnMoment } from '../../utils/duration'

const stateTone = { inProgress: 'info', submitted: 'success', timedOut: 'warning', voided: 'danger' }
const stateLabel = { inProgress: 'Đang làm', submitted: 'Đã nộp', timedOut: 'Hết giờ', voided: 'Đã hủy' }

/** To-be T25 (Q25-7 a): giám sát & liêm chính theo lịch thi của lớp — "Cần xem" là dấu hiệu để xem, không phải kết luận. */
export default function IntegrityTab({ classId }) {
  const [scheduleId, setScheduleId] = useState(null)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const [timeline, setTimeline] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setData(await getClassIntegrity(classId, scheduleId)) }
    catch (failure) { setError(getApiError(failure)) }
    finally { setLoading(false) }
  }, [classId, scheduleId])
  useEffect(() => { load() }, [load])

  const items = (data?.items || []).filter((x) => !onlyFlagged || x.needsReview)
  const t = data?.thresholds
  return <div>
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    <Space wrap style={{ marginBottom: 12 }}>
      <Select allowClear placeholder="Tất cả lịch thi của lớp" aria-label="Chọn lịch thi" style={{ minWidth: 280 }}
        popupMatchSelectWidth={false} value={scheduleId} onChange={(value) => setScheduleId(value ?? null)}
        options={(data?.schedules || []).map((s) => ({ value: s.id,
          label: `${s.title || `Lịch #${s.id}`} · ${securityLabel(s.securityLevel)}${s.roomName ? ` · ${s.roomName}` : ''}` }))} />
      <span><Switch size="small" checked={onlyFlagged} onChange={setOnlyFlagged} aria-label="Chỉ lượt cần xem" /> Chỉ lượt cần xem</span>
      <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Làm mới</Button>
    </Space>
    {t && <Typography.Paragraph type="secondary">
      &ldquo;Cần xem&rdquo; khi: rời tab ≥ {t.tabSwitches} lần, rời màn hình ≥ {t.hiddenSeconds} giây, mở ở thiết bị/trình duyệt khác, IP ngoài phòng máy,
      đổi IP ≥ {t.ipChanges ?? 2} lần, dán ≥ {t.pastes} lần. Đây chỉ là dấu hiệu để xem lại, không tự động hủy bài.
    </Typography.Paragraph>}
    <Table rowKey="attemptId" size="small" loading={loading} dataSource={items} scroll={{ x: 900 }}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      locale={{ emptyText: onlyFlagged ? 'Không có lượt cần xem' : 'Chưa có lượt thi' }}
      columns={[
        { title: 'Học viên', dataIndex: 'fullName', render: (value, row) => <span className="cell-stack"><strong>{value}</strong><small>{row.userName}</small></span> },
        { title: 'Lịch thi', dataIndex: 'scheduleId', width: 180,
          render: (value) => data?.schedules.find((s) => s.id === value)?.title || `#${value}` },
        { title: 'Bắt đầu', dataIndex: 'startedAt', width: 150, render: (value) => formatVnMoment(value) },
        { title: 'Trạng thái', dataIndex: 'state', width: 130, render: (value, row) => <Space size={4} wrap>
          <StatusTag tone={stateTone[value]}>{stateLabel[value] || value}</StatusTag>
          {/* To-be T26: gia hạn theo hồ sơ / giờ đã cộng */}
          {(row.extraTimePercent > 0 || row.extraMinutesGranted > 0) && <Tag color="blue" data-testid="integrity-extra">
            {[row.extraTimePercent > 0 && `+${row.extraTimePercent}%`, row.extraMinutesGranted > 0 && `+${row.extraMinutesGranted} phút`].filter(Boolean).join(' ')}</Tag>}</Space> },
        { title: 'Rời tab', dataIndex: 'visibilityCount', width: 80, align: 'right' },
        { title: 'Cần xem', key: 'flags', render: (_, row) => row.needsReview || row.voidRequested
          ? <Space size={4} wrap>{row.integrityFlags.map((f) => <Tag key={f} color="orange">{flagLabel(f)}</Tag>)}
            {row.voidRequested && <Tag color="red">Đã đề nghị hủy</Tag>}</Space>
          : <span>—</span> },
        { title: 'Thao tác', key: 'actions', width: 110, render: (_, row) =>
          <Button size="small" onClick={() => setTimeline(row.attemptId)}>Nhật ký</Button> },
      ]} />
    <IntegrityTimelineDrawer open={Boolean(timeline)} attemptId={timeline} onClose={() => setTimeline(null)} onChanged={load} />
  </div>
}
