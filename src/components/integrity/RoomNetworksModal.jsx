import { useEffect, useState } from 'react'
import { Alert, Input, Modal, Spin, Typography } from 'antd'
import { getApiError } from '../../api/response'
import { getRoomNetworks, saveRoomNetworks } from '../../services/roomService'

// To-be T25 (Q25-5 a): khai báo dải mạng của phòng máy. Rỗng = không giới hạn IP.
export default function RoomNetworksModal({ roomId, roomName, open, onClose }) {
  const [text, setText] = useState('')
  const [yourIp, setYourIp] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  useEffect(() => {
    if (!open || !roomId) return
    let alive = true
    setLoading(true); setError(''); setSaved('')
    getRoomNetworks(roomId)
      .then((data) => { if (alive) { setText((data.allowedNetworks || '').split(', ').join('\n')); setYourIp(data.yourIp) } })
      .catch((failure) => { if (alive) setError(getApiError(failure)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [open, roomId])

  const save = async (force = false) => {
    setSaving(true); setError(''); setSaved('')
    try {
      const data = await saveRoomNetworks(roomId, text, force)
      setText((data.allowedNetworks || '').split(', ').join('\n'))
      setSaved(data.allowedNetworks ? `Đã lưu: ${data.allowedNetworks}` : 'Đã lưu: không giới hạn IP.')
    } catch (failure) {
      // Review T25 #5: đang có lượt Phòng máy làm dở trên phòng này → hỏi lại trước khi đổi (sửa nhầm có thể khóa cả phòng)
      const live = failure?.response?.data?.data?.inProgressAttempts
      if (failure?.response?.status === 409 && failure?.response?.data?.message === 'ROOM_IN_USE_BY_LAB_EXAM') {
        Modal.confirm({
          title: 'Phòng đang có bài thi Phòng máy',
          content: `Có ${live} lượt đang làm bài trên phòng này. Đổi dải mạng ngay có thể chặn học viên đang thi. Vẫn lưu?`,
          okText: 'Vẫn lưu', cancelText: 'Hủy', okButtonProps: { danger: true },
          onOk: () => save(true),
        })
      } else setError(getApiError(failure))
    }
    finally { setSaving(false) }
  }

  return <Modal open={open} title={`Dải mạng phòng máy: ${roomName || `#${roomId}`}`} okText="Lưu dải mạng" cancelText="Đóng"
    onOk={() => save()} onCancel={onClose} confirmLoading={saving} destroyOnHidden>
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    {saved && <Alert type="success" showIcon title={saved} className="page-alert" />}
    <Spin spinning={loading}>
      <Typography.Paragraph type="secondary">
        Mỗi dòng một dải mạng dạng CIDR (vd. 10.10.5.0/24) hoặc một địa chỉ IP; tối đa 20. Để trống = không giới hạn.
        Chỉ áp dụng cho lịch mức <strong>Phòng máy</strong> gắn phòng này.
        {yourIp && <> IP của bạn lúc này: <Typography.Text code>{yourIp}</Typography.Text>.</>}
      </Typography.Paragraph>
      <Input.TextArea aria-label="Dải mạng được phép" rows={6} value={text} onChange={(event) => setText(event.target.value)}
        placeholder={'10.10.5.0/24\n2001:db8:10::/48'} maxLength={4000} />
    </Spin>
  </Modal>
}
