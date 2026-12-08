import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Empty, Input, Modal, Popconfirm, Space, Spin, Typography } from 'antd'
import { approveTutorHint, getTutorHints, hideTutorHint } from '../../services/aiService'
import { formatUsd } from '../../services/aiView'
import { TUTOR_LIMITS, TUTOR_STATUS_LABELS, tutorEdit, tutorErrorMessage, tutorHintMeta } from '../../services/tutorView'

const FIELDS = [
  { key: 'hint', label: 'Nấc 1 — Gợi ý hướng nghĩ', rows: 2 },
  { key: 'misconception', label: 'Nấc 2 — Chỗ hiểu sai (có thể để trống)', rows: 2 },
  { key: 'explanation', label: 'Nấc 3 — Giải thích từng bước', rows: 5 },
  { key: 'selfCheck', label: 'Câu tự kiểm tra (có thể để trống)', rows: 2 },
]

/**
 * To-be T28 (Q28-5 a): hậu kiểm gia sư AI của một câu. Mỗi bản ứng với một kiểu chọn sai (dùng chung cho mọi học viên chọn giống vậy).
 * Duyệt (có thể sửa) → bỏ nhãn "chưa kiểm duyệt"; Ẩn → học viên thấy lời giải tĩnh. Bản bị học viên báo sai nằm ở đầu danh sách.
 * Trang cha đặt key theo câu (như T27 R2).
 */
export default function TutorHintsModal({ question, onClose }) {
  const [items, setItems] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)   // { id, values }
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    if (!question) return
    const requestId = ++requestRef.current
    setLoading(true); setError('')
    try {
      const list = await getTutorHints(question.id)
      if (requestId !== requestRef.current) return
      const order = { flagged: 0, draft: 1, approved: 2, hidden: 3 }
      setItems([...list].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9)))
    } catch (failure) { if (requestId === requestRef.current) setError(tutorErrorMessage(failure)) }
    finally { if (requestId === requestRef.current) setLoading(false) }
  }, [question])
  useEffect(() => { load() }, [load])

  const run = async (key, action) => {
    setBusy(key); setError('')
    try { await action(); setEditing(null); await load() }
    catch (failure) { setError(tutorErrorMessage(failure)) }
    finally { setBusy('') }
  }
  const edit = editing ? tutorEdit(editing.values) : null

  return <Modal title={question ? `Gia sư AI — câu #${question.id}` : 'Gia sư AI'} open={Boolean(question)} onCancel={onClose}
    width={860} destroyOnHidden footer={<Button onClick={onClose}>Đóng</Button>} className="tutor-hints-modal">
    {error && <Alert type="error" showIcon title={error} className="page-alert" closable onClose={() => setError('')} />}
    <Typography.Paragraph type="secondary">
      Học viên làm sai câu này sẽ thấy gợi ý AI theo đúng lựa chọn của họ. Bản chưa kiểm duyệt vẫn hiện kèm nhãn; bản bị báo sai
      được ẩn ngay cho tới khi bạn duyệt hoặc ẩn hẳn.
    </Typography.Paragraph>
    <Spin spinning={loading}>
      {items && items.length === 0 && <Empty description="Chưa có học viên nào hỏi gia sư cho câu này." />}
      {(items || []).map((item) => <div key={item.id} className="tutor-hint-item" data-testid="tutor-hint-item">
        <Space wrap align="center">
          <span className={`tutor-badge ${item.status === 'approved' ? 'is-reviewed' : ''}`}>{TUTOR_STATUS_LABELS[item.status] || item.status}</span>
          <strong>Lựa chọn: {item.selected.length ? item.selected.join('; ') : '(không rõ / không chọn)'}</strong>
        </Space>
        <div className="tutor-hint-item__meta">
          {tutorHintMeta(item, formatUsd)}
        </div>
        {editing?.id === item.id
          ? <div className="mt-2">
            {FIELDS.map((f) => <label key={f.key} className="block mb-2">
              <span>{f.label}</span>
              <Input.TextArea rows={f.rows} maxLength={TUTOR_LIMITS[f.key]} showCount value={editing.values[f.key]}
                onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [f.key]: e.target.value } })} />
            </label>)}
            <Space>
              <Button type="primary" disabled={!edit?.valid} loading={busy === `approve-${item.id}`}
                onClick={() => run(`approve-${item.id}`, () => approveTutorHint(item.id, edit.body))}>Lưu và duyệt</Button>
              <Button onClick={() => setEditing(null)}>Hủy</Button>
            </Space>
          </div>
          : <div className="mt-2">
            {FIELDS.filter((f) => item.content[f.key]).map((f) => <p key={f.key} className="mb-1"><strong>{f.label.split(' (')[0]}:</strong> {item.content[f.key]}</p>)}
            <Space wrap>
              {item.status !== 'approved' && <Button type="primary" loading={busy === `approve-${item.id}`}
                onClick={() => run(`approve-${item.id}`, () => approveTutorHint(item.id))}>Duyệt</Button>}
              <Button onClick={() => setEditing({ id: item.id, values: { ...item.content } })}>Sửa rồi duyệt</Button>
              {item.status !== 'hidden' && <Popconfirm title="Ẩn gợi ý này? Học viên chọn giống vậy sẽ chỉ thấy lời giải tĩnh."
                onConfirm={() => run(`hide-${item.id}`, () => hideTutorHint(item.id))}>
                <Button danger loading={busy === `hide-${item.id}`}>Ẩn</Button></Popconfirm>}
            </Space>
          </div>}
      </div>)}
    </Spin>
  </Modal>
}
