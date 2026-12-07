import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Descriptions, Drawer, Input, Modal, Space, Spin, Tag, Timeline, Typography } from 'antd'
import { getApiError } from '../../api/response'
import { getAttemptTimeline, rebindAttempt, requestVoid } from '../../services/integrityService'
import { describeEvent, flagLabel, kindLabel, securityLabel, WARN_KINDS } from '../../services/integrityView'
import { formatVnMoment } from '../../utils/duration'

const stateLabel = { inProgress: 'Đang làm', submitted: 'Đã nộp', timedOut: 'Hết giờ', voided: 'Đã hủy' }

/**
 * To-be T25 (Q25-7 a): dòng thời gian liêm chính của một lượt — dùng cho giáo viên lớp và admin.
 * Giáo viên/admin: "Cho làm tiếp trên thiết bị mới" (lượt đang làm), "Đề nghị hủy" (chỉ ghi nhận; hủy kết quả vẫn ở admin).
 */
export default function IntegrityTimelineDrawer({ attemptId, open, onClose, onChanged }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState(null)   // 'rebind' | 'voidRequest'
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!attemptId) return
    setLoading(true); setError('')
    try { setData(await getAttemptTimeline(attemptId)) }
    catch (failure) { setData(null); setError(getApiError(failure)) }
    finally { setLoading(false) }
  }, [attemptId])
  useEffect(() => { if (open) { setNotice(''); load() } }, [open, load])

  const confirm = async () => {
    setBusy(true); setError('')
    try {
      if (action === 'rebind') { await rebindAttempt(attemptId, reason.trim()); setNotice('Đã cho làm tiếp: lần mở bài kế tiếp sẽ được cấp phiên mới.') }
      else { await requestVoid(attemptId, reason.trim()); setNotice('Đã ghi nhận đề nghị hủy; admin xem và quyết định.') }
      setAction(null); setReason('')
      await load(); onChanged?.()
    } catch (failure) { setError(getApiError(failure)) }
    finally { setBusy(false) }
  }

  const a = data?.attempt
  const s = data?.summary
  return <Drawer open={open} onClose={onClose} width={720} destroyOnHidden title="Nhật ký liêm chính">
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    {notice && <Alert type="success" showIcon title={notice} className="page-alert" />}
    <Spin spinning={loading}>
      {a && <>
        <Descriptions size="small" column={2} bordered items={[
          { key: 'student', label: 'Học viên', children: `${a.fullName} (${a.userName})` },
          { key: 'schedule', label: 'Lịch thi', children: a.scheduleTitle || `#${a.scheduleId}` },
          { key: 'level', label: 'Mức bảo mật', children: `${securityLabel(a.securityLevel)}${a.roomName ? ` · ${a.roomName}` : ''}` },
          { key: 'state', label: 'Trạng thái', children: stateLabel[a.state] || a.state },
          { key: 'start', label: 'Bắt đầu', children: formatVnMoment(a.startedAt) },
          { key: 'ip', label: 'IP gần nhất', children: a.lastIp || '—' },
        ]} />
        <div className="integrity-summary">
          <Space wrap>
            {s.flags.length === 0 ? <Tag color="green">Không có dấu hiệu cần xem</Tag>
              : s.flags.map((flag) => <Tag key={flag} color="orange">{flagLabel(flag)}</Tag>)}
            {s.voidRequested && <Tag color="red">Đã đề nghị hủy</Tag>}
          </Space>
          <Typography.Paragraph type="secondary" className="integrity-summary__numbers">
            Rời tab {s.tabSwitches} lần · rời màn hình {s.hiddenSeconds} giây · dán {s.pastes} lần · thiết bị/trình duyệt khác {s.otherDevices} ·
            đổi IP {s.ipChanges} · bị chặn IP {s.ipBlocked}
            {a.clientEventOverflow > 0 && ` · ${a.clientEventOverflow} sự kiện vượt giới hạn chỉ được đếm`}
          </Typography.Paragraph>
          <Space wrap>
            {a.state === 'inProgress' && <Button onClick={() => { setAction('rebind'); setReason('') }}>Cho làm tiếp trên thiết bị mới</Button>}
            {a.state !== 'voided' && <Button danger onClick={() => { setAction('voidRequest'); setReason('') }}>Đề nghị hủy</Button>}
          </Space>
        </div>
        {data.truncated && <Alert type="info" showIcon title={`Chỉ hiện ${data.events.length}/${data.totalEvents} sự kiện đầu tiên.`} className="page-alert" />}
        <Timeline className="integrity-timeline" items={data.events.map((event) => ({
          key: event.id,
          color: WARN_KINDS.has(event.kind) ? 'orange' : event.source === 'server' ? 'blue' : 'gray',
          content: <div>
            <strong>{kindLabel(event.kind)}</strong> <small className="integrity-timeline__time">{formatVnMoment(event.recordedAt)}</small>
            <div className="integrity-timeline__meta">
              {[describeEvent(event), event.ip && `IP ${event.ip}`, event.actorName && `bởi ${event.actorName}`,
                event.source === 'client' ? 'trình duyệt' : 'máy chủ'].filter(Boolean).join(' · ')}
            </div>
          </div>,
        }))} />
      </>}
    </Spin>
    <Modal open={Boolean(action)} title={action === 'rebind' ? 'Cho làm tiếp trên thiết bị mới' : 'Đề nghị admin hủy kết quả'}
      okText="Xác nhận" cancelText="Hủy" onCancel={() => setAction(null)} onOk={confirm}
      okButtonProps={{ loading: busy, disabled: action === 'voidRequest' && !reason.trim(), danger: action === 'voidRequest' }}>
      <Typography.Paragraph type="secondary">{action === 'rebind'
        ? 'Gỡ khóa phiên: thiết bị mở bài kế tiếp sẽ được cấp phiên mới; thiết bị cũ không lưu/nộp được nữa (mức Phòng máy).'
        : 'Chỉ ghi nhận đề nghị (kèm lý do) vào nhật ký và audit. Điểm không đổi cho tới khi admin hủy.'}</Typography.Paragraph>
      <Input.TextArea aria-label="Lý do" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)}
        placeholder={action === 'rebind' ? 'Lý do (không bắt buộc), vd. máy hỏng' : 'Lý do (bắt buộc)'} />
    </Modal>
  </Drawer>
}
