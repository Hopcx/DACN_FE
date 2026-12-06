import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Input, Modal, Select, Space, Spin, Tag, Typography } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { createMisconception, getAnswerMisconceptions, getMisconceptions, saveAnswerMisconceptions } from '../../services/misconceptionService'
import { linkChanges, linkPayload, linkValues, misconceptionBody, misconceptionErrorMessage, misconceptionOptions,
  validateMisconception } from '../../services/misconceptionView'

const LETTERS = 'ABCDEFGHIJKLMNOPQRST'

// To-be T24 (Q24-2/3 a): gắn mỗi phương án SAI (câu loại 1–3) với tối đa một hiểu sai của môn. Dùng được cả với câu đã có trong đề
// (không đổi điểm). Tạo nhanh hiểu sai mới ngay trong hộp thoại.
export default function AnswerMisconceptionModal({ question, onClose, onSaved }) {
  const [data, setData] = useState(null)
  const [list, setList] = useState([])
  const [values, setValues] = useState({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [quickName, setQuickName] = useState('')
  const [quickBusy, setQuickBusy] = useState(false)
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    if (!question) return
    const requestId = ++requestRef.current
    setLoading(true); setError(''); setData(null)
    try {
      const links = await getAnswerMisconceptions(question.id)
      const catalog = await getMisconceptions(links.subjectId, { includeHidden: true })
      if (requestId !== requestRef.current) return
      setData(links); setList(catalog); setValues(linkValues(links.options))
    } catch (failure) {
      if (requestId === requestRef.current) setError(misconceptionErrorMessage(failure))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [question])
  useEffect(() => { load() }, [load])

  async function quickCreate() {
    const problem = validateMisconception({ name: quickName })
    if (problem) { setError(problem); return }
    setQuickBusy(true); setError('')
    try {
      const created = await createMisconception(misconceptionBody({ subjectId: data.subjectId, name: quickName }))
      setList((old) => [...old, created]); setQuickName('')
    } catch (failure) { setError(misconceptionErrorMessage(failure)) }
    finally { setQuickBusy(false) }
  }

  async function save() {
    setSaving(true); setError('')
    try {
      const saved = await saveAnswerMisconceptions(question.id, linkPayload(data.options, values))
      setData(saved); setValues(linkValues(saved.options)); onSaved?.(saved)
      onClose?.()
    } catch (failure) { setError(misconceptionErrorMessage(failure)) }
    finally { setSaving(false) }
  }

  const choices = misconceptionOptions(list, data?.options)
  const changes = data ? linkChanges(data.options, values) : 0
  return <Modal title={question ? `Hiểu sai theo phương án — câu #${question.id}` : 'Hiểu sai theo phương án'} open={Boolean(question)}
    onCancel={onClose} width={760} destroyOnHidden
    footer={[<Button key="cancel" onClick={onClose}>Đóng</Button>,
      <Button key="save" type="primary" loading={saving} disabled={!data?.linkableType || changes === 0} onClick={save}>
        Lưu{changes > 0 ? ` (${changes} thay đổi)` : ''}</Button>]}>
    {error && <Alert type="error" showIcon title={error} className="page-alert" closable onClose={() => setError('')} />}
    <Spin spinning={loading}>
      {data && !data.linkableType && <Alert type="info" showIcon
        title="Chỉ gắn hiểu sai cho câu Đúng/Sai, Một đáp án, Nhiều đáp án (phương án sai)." />}
      {data?.linkableType && <>
        <Typography.Paragraph type="secondary">
          Chọn hiểu sai mà học viên có thể đang mắc khi chọn từng phương án sai. Học viên chỉ thấy dòng gợi ý này sau khi được xem đáp án.
          {data.usedInExam && ' Câu đã dùng trong đề: sửa liên kết không đổi điểm.'}
        </Typography.Paragraph>
        <div className="answer-misconceptions" data-testid="answer-misconceptions">
          {data.options.map((option, i) => <div key={option.answerId} className="answer-misconceptions__row">
            <div className="answer-misconceptions__option">
              {LETTERS[i] || i + 1}. {option.content}
              {option.isCorrect && <Tag color="green" className="ml-2">Đáp án đúng</Tag>}
            </div>
            {option.linkable
              ? <Select allowClear showSearch optionFilterProp="label" placeholder="Không gắn hiểu sai" className="answer-misconceptions__select"
                aria-label={`Hiểu sai của phương án ${LETTERS[i] || i + 1}`} value={values[option.answerId] ?? undefined}
                options={choices} onChange={(value) => setValues((old) => ({ ...old, [option.answerId]: value ?? null }))} />
              : <Typography.Text type="secondary" className="answer-misconceptions__select">—</Typography.Text>}
          </div>)}
        </div>
        <Space.Compact className="answer-misconceptions__quick">
          <Input placeholder="Tạo nhanh hiểu sai mới của môn" aria-label="Tên hiểu sai mới" maxLength={200} value={quickName}
            onChange={(event) => setQuickName(event.target.value)} onPressEnter={quickCreate} />
          <Button icon={<PlusOutlined />} loading={quickBusy} disabled={!quickName.trim()} onClick={quickCreate}>Thêm</Button>
        </Space.Compact>
      </>}
    </Spin>
  </Modal>
}
