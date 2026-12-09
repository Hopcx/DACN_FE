import { useEffect, useState } from 'react'
import { Alert, Form, Input, InputNumber, Modal, Select, Typography } from 'antd'
import { generateQuestionDrafts, getAiStatus } from '../../services/aiService'
import { quotaText } from '../../services/aiView'
import { DRAFT_MAX_COUNT, DRAFT_NOTE_MAX, draftErrorMessage, draftPayload, draftRequestProblem, draftResultText } from '../../services/blueprintView'

const TYPE_OPTIONS = [{ value: 2, label: 'Một đáp án' }, { value: 3, label: 'Nhiều đáp án' }, { value: 1, label: 'Đúng/Sai' }]

// To-be T29 (Q29-9/10): AI soạn nháp câu cho một ô (môn × chương × mức độ). Câu tạo ra ở trạng thái nháp (Status 0) — chỉ vào
// ngân hàng/đề sau khi giảng viên duyệt ở mục "Câu AI chờ duyệt". Mount lại theo key mỗi lần mở (không giữ kết quả cũ).
export default function AiQuestionDraftModal({ open, subjectId, subjectName, chapters, levels, initial, onClose, onDone }) {
  const [form] = Form.useForm()
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!open) return undefined
    let alive = true
    getAiStatus().then((value) => { if (alive) setStatus(value) }).catch(() => { if (alive) setStatus(null) })
    return () => { alive = false }
  }, [open])

  async function submit(values) {
    const problem = draftRequestProblem(values)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      const value = await generateQuestionDrafts(subjectId, draftPayload(values))
      setResult(value); onDone?.(value)
      getAiStatus().then(setStatus).catch(() => {})
    } catch (failure) { setError(draftErrorMessage(failure)) }
    finally { setBusy(false) }
  }

  const disabled = status && !status.enabled
  return <Modal title={`AI soạn nháp câu hỏi — ${subjectName || `môn #${subjectId}`}`} open={open} onCancel={onClose} width={640} destroyOnHidden className="t29-contrast"
    okText={result ? 'Soạn thêm' : 'Soạn nháp'} cancelText="Đóng" confirmLoading={busy} okButtonProps={{ disabled: Boolean(disabled) }}
    onOk={() => { if (result) setResult(null); else form.submit() }}>
    {disabled && <Alert type="warning" showIcon title="Trợ lý AI đang tắt trên máy chủ." className="page-alert" />}
    {error && <Alert type="error" showIcon title={error} className="page-alert" data-testid="ai-draft-error" />}
    {result ? <div data-testid="ai-draft-result">
      <Alert type={result.created?.length ? 'success' : 'info'} showIcon title={draftResultText(result)} className="page-alert" />
      {result.created?.length > 0 && <ol className="ai-draft__created">{result.created.map((x) => <li key={x.questionId}>{x.content}</li>)}</ol>}
      <Typography.Paragraph type="secondary">Câu nháp chưa vào đề hay luyện tập. Hãy xem, sửa và duyệt ở Ngân hàng câu hỏi → “Câu AI chờ duyệt”.</Typography.Paragraph>
    </div> : <Form form={form} layout="vertical" onFinish={submit} disabled={Boolean(disabled)}
      initialValues={{ questionTypeId: 2, count: 3, ...initial }}>
      <Form.Item name="chapterId" label="Chương">
        <Select allowClear placeholder="Mọi chương" options={(chapters || []).map((c) => ({ value: c.id, label: c.name }))} />
      </Form.Item>
      <Form.Item name="questionLevelId" label="Mức độ" rules={[{ required: true, message: 'Chọn mức độ' }]}>
        <Select options={(levels || []).map((l) => ({ value: l.id, label: l.name }))} />
      </Form.Item>
      <Form.Item name="questionTypeId" label="Loại câu" rules={[{ required: true, message: 'Chọn loại câu' }]}><Select options={TYPE_OPTIONS} /></Form.Item>
      <Form.Item name="count" label={`Số câu (1–${DRAFT_MAX_COUNT})`} rules={[{ required: true, message: 'Nhập số câu' }]}>
        <InputNumber min={1} max={DRAFT_MAX_COUNT} precision={0} />
      </Form.Item>
      <Form.Item name="note" label="Ghi chú cho AI (chủ đề, kỹ năng, lưu ý)">
        <Input.TextArea rows={3} maxLength={DRAFT_NOTE_MAX} showCount placeholder="Ví dụ: đạo hàm hàm hợp, tránh số quá lớn" />
      </Form.Item>
      <Typography.Paragraph type="secondary">
        AI nhận tên môn/chương/mức độ, ghi chú này, tối đa 3 câu mẫu của ô và danh mục hiểu sai — không nhận dữ liệu học viên.
        Câu trùng với ngân hàng bị bỏ. {quotaText(status)}
      </Typography.Paragraph>
    </Form>}
  </Modal>
}
