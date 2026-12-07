import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Input, Modal, Popconfirm, Space, Spin, Tag, Typography } from 'antd'
import { RobotOutlined } from '@ant-design/icons'
import { approveDraft, generateOptionExplanations, getAiStatus, getLatestDraft, getOptionExplanations, rejectDraft,
  saveOptionExplanations } from '../../services/aiService'
import { aiErrorMessage, approvePayload, draftValues, isDraft, explanationChanges, explanationPayload, explanationProblem, explanationValues,
  OPTION_EXPLANATION_MAX, quotaText } from '../../services/aiView'

const LETTERS = 'ABCDEFGHIJKLMNOPQRST'

// To-be T27 (Q27 a): lời giải từng phương án cho câu loại 1–3 — viết tay, hoặc nhờ AI soạn nháp rồi giảng viên sửa/duyệt.
// Nháp AI không đến học viên; chỉ khi bấm "Duyệt" lời giải mới được lưu. Dùng được cả với câu đã có trong đề (không đổi điểm;
// bài đã nộp giữ lời giải trong snapshot).
// Review R2: trang cha đặt key theo câu → đổi câu là mount lại, kết quả về muộn của câu trước không lẫn vào câu mới.
export default function OptionExplanationModal({ question, onClose, onSaved }) {
  const [options, setOptions] = useState(null)
  const [status, setStatus] = useState(null)
  const [draft, setDraft] = useState(null)
  const [values, setValues] = useState({})
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    if (!question) return
    const requestId = ++requestRef.current
    setLoading(true); setError(''); setNotice(''); setOptions(null); setDraft(null)
    try {
      const [list, latest, ai] = await Promise.all([getOptionExplanations(question.id), getLatestDraft(question.id),
        getAiStatus().catch(() => null)])
      if (requestId !== requestRef.current) return
      const pending = isDraft(latest) ? latest : null
      setOptions(list); setDraft(pending); setStatus(ai)
      setValues(pending ? draftValues(pending, list) : explanationValues(list))
    } catch (failure) {
      if (requestId === requestRef.current) setError(aiErrorMessage(failure))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [question])
  useEffect(() => { load() }, [load])

  async function run(kind, job) {
    setBusy(kind); setError(''); setNotice('')
    try { await job() } catch (failure) { setError(aiErrorMessage(failure)) } finally { setBusy('') }
  }

  const generate = () => run('generate', async () => {
    const created = await generateOptionExplanations(question.id)
    // Review R1: chỉ coi là nháp khi còn trạng thái draft; khác thì tải lại trạng thái thật
    if (!isDraft(created)) { await load(); return }
    setDraft(created); setValues(draftValues(created, options))
    setNotice(created.cached ? 'Dùng lại bản nháp đã có cho nội dung câu này (không tốn thêm lượt).' : '')
    getAiStatus().then(setStatus).catch(() => {})
  })

  const approve = () => run('approve', async () => {
    const problem = explanationProblem(values)
    if (problem) { setError(problem); return }
    const saved = await approveDraft(draft.id, approvePayload(draft, options, values))
    setOptions(saved); setDraft(null); setValues(explanationValues(saved)); setNotice('Đã duyệt và lưu lời giải.')
    onSaved?.(saved)
  })

  const reject = () => run('reject', async () => {
    await rejectDraft(draft.id)
    setDraft(null); setValues(explanationValues(options)); setNotice('Đã bỏ bản nháp AI.')
  })

  const save = () => run('save', async () => {
    const problem = explanationProblem(values)
    if (problem) { setError(problem); return }
    const saved = await saveOptionExplanations(question.id, explanationPayload(options, values))
    setOptions(saved); setValues(explanationValues(saved)); setNotice('Đã lưu lời giải phương án.')
    onSaved?.(saved)
  })

  const changes = options && !draft ? explanationChanges(options, values) : 0
  const aiReady = Boolean(status?.enabled) && !status?.budgetExhausted && !draft
  const footer = draft
    ? [<Button key="close" onClick={onClose}>Đóng</Button>,
      <Popconfirm key="reject" title="Bỏ bản nháp AI này?" okText="Bỏ nháp" cancelText="Không" onConfirm={reject}>
        <Button danger loading={busy === 'reject'} disabled={Boolean(busy)}>Bỏ nháp</Button></Popconfirm>,
      <Button key="approve" type="primary" loading={busy === 'approve'} disabled={Boolean(busy)} onClick={approve}>Duyệt và lưu</Button>]
    : [<Button key="close" onClick={onClose}>Đóng</Button>,
      <Button key="save" type="primary" loading={busy === 'save'} disabled={Boolean(busy) || changes === 0} onClick={save}>
        Lưu{changes > 0 ? ` (${changes} thay đổi)` : ''}</Button>]

  return <Modal title={question ? `Lời giải từng phương án — câu #${question.id}` : 'Lời giải từng phương án'} open={Boolean(question)}
    onCancel={onClose} width={820} destroyOnHidden footer={footer} className="option-explanation-modal">
    {error && <Alert type="error" showIcon title={error} className="page-alert" closable onClose={() => setError('')} />}
    {notice && <Alert type="success" showIcon title={notice} className="page-alert" closable onClose={() => setNotice('')} />}
    <Spin spinning={loading || busy === 'generate'} tip={busy === 'generate' ? 'AI đang soạn nháp…' : undefined}>
      <Typography.Paragraph type="secondary">
        Học viên thấy lời giải của đáp án đúng và của phương án họ đã chọn, sau khi được xem đáp án.
        {question?.isUsedInExam && ' Câu đã dùng trong đề: sửa lời giải không đổi điểm; bài đã nộp giữ lời giải cũ.'}
      </Typography.Paragraph>
      {status?.enabled && <div className="ai-assist" data-testid="ai-assist">
        <Space wrap>
          <Button icon={<RobotOutlined />} loading={busy === 'generate'} disabled={!aiReady || Boolean(busy)} onClick={generate}>
            Gợi ý giải thích bằng AI</Button>
          <Typography.Text type="secondary">{quotaText(status)}</Typography.Text>
        </Space>
        <Typography.Paragraph type="secondary" className="ai-assist__warning">
          Nội dung chữ của câu hỏi và các phương án sẽ được gửi tới dịch vụ AI bên ngoài (Anthropic Claude); hình ảnh, tệp và
          thông tin học viên không được gửi. Nháp AI có thể sai — hãy đọc kỹ trước khi duyệt.
        </Typography.Paragraph>
      </div>}
      {draft && <Alert type="warning" showIcon className="page-alert" data-testid="ai-draft-banner"
        title={<span><Tag color="orange">AI – chưa duyệt</Tag>Bản nháp do AI soạn ({draft.model}). Sửa nếu cần rồi bấm “Duyệt và lưu”,
          hoặc “Bỏ nháp”.</span>} />}
      {options && <div className="option-explanations" data-testid="option-explanations">
        {options.map((option, i) => {
          const label = LETTERS[i] || i + 1
          return <div key={option.answerId} className="option-explanations__row">
            <div className="option-explanations__option">
              {label}. {option.content}
              {option.isCorrect ? <Tag color="green" className="ml-2">Đáp án đúng</Tag> : <Tag className="ml-2">Phương án sai</Tag>}
            </div>
            <Input.TextArea aria-label={`Lời giải phương án ${label}`} maxLength={OPTION_EXPLANATION_MAX} showCount
              autoSize={{ minRows: 2, maxRows: 6 }} disabled={Boolean(busy)}
              placeholder={option.isCorrect ? 'Vì sao phương án này đúng (không bắt buộc)' : 'Vì sao phương án này sai (không bắt buộc)'}
              value={values[option.answerId] ?? ''}
              onChange={(event) => setValues((old) => ({ ...old, [option.answerId]: event.target.value }))} />
          </div>
        })}
      </div>}
    </Spin>
  </Modal>
}
