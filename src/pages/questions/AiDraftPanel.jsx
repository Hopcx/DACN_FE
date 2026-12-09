import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Popconfirm, Table, Tag, Tooltip, Typography } from 'antd'
import { CheckOutlined, DeleteOutlined, EditOutlined, ReloadOutlined, RobotOutlined } from '@ant-design/icons'
import { approveQuestionDraft, discardQuestionDraft, getQuestionAudit, getQuestionDrafts } from '../../services/aiService'
import { auditVerdict, draftErrorMessage, formatP, formatRate } from '../../services/blueprintView'
import { flagView } from '../../services/itemAnalysis'
import AiQuestionDraftModal from './AiQuestionDraftModal'

const TYPE_LABELS = { 1: 'Đúng/Sai', 2: 'Một đáp án', 3: 'Nhiều đáp án' }
const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })

// To-be T29 (Q29-10/11): câu AI chờ duyệt của một môn (sửa → duyệt / bỏ) và hậu kiểm câu AI theo số liệu bài thi.
// Mount lại theo môn (key) để không lẫn dữ liệu môn trước.
export default function AiDraftPanel({ subjectId, subjectName, chapters, levels, onEdit, onChanged }) {
  const [items, setItems] = useState([])
  const [audit, setAudit] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [drafting, setDrafting] = useState(false)
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    const id = ++requestRef.current
    setLoading(true); setError('')
    try {
      const [pending, report] = await Promise.all([getQuestionDrafts(subjectId), getQuestionAudit(subjectId)])
      if (id !== requestRef.current) return
      setItems(pending); setAudit(report)
    } catch (failure) { if (id === requestRef.current) setError(draftErrorMessage(failure)) }
    finally { if (id === requestRef.current) setLoading(false) }
  }, [subjectId])
  useEffect(() => { load() }, [load])

  async function act(questionId, action) {
    setBusyId(questionId); setError(''); setNotice('')
    try {
      if (action === 'approve') {
        const result = await approveQuestionDraft(questionId)
        setNotice(`Đã duyệt câu #${questionId}${result.linkedMisconceptions ? `, gắn ${result.linkedMisconceptions} hiểu sai gợi ý` : ''}. Câu đã vào ngân hàng.`)
      } else {
        await discardQuestionDraft(questionId)
        setNotice(`Đã bỏ câu nháp #${questionId}.`)
      }
      await load(); onChanged?.()
    } catch (failure) { setError(draftErrorMessage(failure)); load() }
    finally { setBusyId(null) }
  }

  const flaggedAi = (audit?.items || []).filter((x) => x.flags?.length)
  return <div className="ai-draft-panel t29-contrast" data-testid="ai-draft-panel">
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    {notice && <Alert type="success" showIcon title={notice} className="page-alert" data-testid="ai-draft-notice" />}
    <div className="page-toolbar">
      <Button type="primary" icon={<RobotOutlined />} onClick={() => setDrafting(true)}>AI soạn nháp</Button>
      <Button icon={<ReloadOutlined />} loading={loading} onClick={load}>Tải lại</Button>
      {audit && <span className="muted" data-testid="ai-draft-counts">{audit.aiPending} câu chờ duyệt · {audit.aiApproved} câu AI đã duyệt</span>}
    </div>
    <Table rowKey="questionId" size="small" loading={loading} dataSource={items} pagination={{ pageSize: 10, showSizeChanger: false }}
      locale={{ emptyText: 'Không có câu AI chờ duyệt' }} scroll={{ x: 900 }} columns={[
        { title: 'Mã câu', dataIndex: 'questionId', width: 80 },
        { title: 'Nội dung', dataIndex: 'content', ellipsis: { showTitle: true }, render: (v) => <><Tag color="orange">AI – chưa duyệt</Tag>{v}</> },
        { title: 'Chương / mức độ', key: 'cell', width: 200, render: (_, x) => `${x.chapterName || 'Mọi chương'} / ${x.levelName || '—'}` },
        { title: 'Loại', dataIndex: 'questionTypeId', width: 110, render: (v) => TYPE_LABELS[v] || v },
        { title: 'Hiểu sai gợi ý', dataIndex: 'suggestedMisconceptions', width: 110, align: 'right',
          render: (v) => v ? <Tooltip title="Gắn vào phương án sai khi duyệt (nếu nội dung phương án còn giữ nguyên)">{v}</Tooltip> : '—' },
        { title: 'Tạo lúc', dataIndex: 'createdAtUtc', width: 110, render: (v) => timeFormat.format(new Date(v)) },
        { title: 'Thao tác', key: 'actions', width: 230, render: (_, x) => <div className="page-actions">
          <Button size="small" icon={<EditOutlined />} onClick={() => onEdit(x.questionId)}>Sửa</Button>
          <Popconfirm title="Duyệt câu này? Câu sẽ được dùng cho đề và luyện tập." okText="Duyệt" cancelText="Hủy" onConfirm={() => act(x.questionId, 'approve')}>
            <Button size="small" type="primary" icon={<CheckOutlined />} loading={busyId === x.questionId} aria-label={`Duyệt câu ${x.questionId}`}>Duyệt</Button>
          </Popconfirm>
          <Popconfirm title="Bỏ câu nháp này?" okText="Bỏ" cancelText="Hủy" okButtonProps={{ danger: true }} onConfirm={() => act(x.questionId, 'discard')}>
            <Button size="small" danger icon={<DeleteOutlined />} disabled={busyId === x.questionId} aria-label={`Bỏ câu ${x.questionId}`}>Bỏ</Button>
          </Popconfirm>
        </div> },
      ]} />
    {audit && <div className="ai-audit" data-testid="ai-audit">
      <Typography.Title level={5}>Hậu kiểm câu AI (số liệu bài thi)</Typography.Title>
      <Typography.Paragraph>
        {auditVerdict(audit)} Chỉ tính câu có ít nhất {audit.minDiscrimination} lượt thi; cờ xét: {audit.reviewFlags.map((f) => flagView(f).label).join(', ')}.
        <span className="muted"> ({audit.aiWithData} câu AI và {audit.humanWithData} câu giảng viên đủ dữ liệu · tỉ lệ AI {formatRate(audit.aiFlagRate)} / giảng viên {formatRate(audit.humanFlagRate)})</span>
      </Typography.Paragraph>
      {flaggedAi.length > 0 && <Table rowKey="questionId" size="small" pagination={false} dataSource={flaggedAi} columns={[
        { title: 'Mã câu', dataIndex: 'questionId', width: 80 },
        { title: 'Nội dung', dataIndex: 'content', ellipsis: true },
        { title: 'Số lượt', dataIndex: 'answers', width: 80, align: 'right' },
        { title: 'p', dataIndex: 'p', width: 70, align: 'right', render: formatP },
        { title: 'r', dataIndex: 'discrimination', width: 70, align: 'right', render: formatP },
        { title: 'Cờ', dataIndex: 'flags', width: 240, render: (flags) => flags.map((f) => <Tag key={f}>{flagView(f).label}</Tag>) },
      ]} />}
    </div>}
    {drafting && <AiQuestionDraftModal open subjectId={subjectId} subjectName={subjectName} chapters={chapters} levels={levels}
      onClose={() => setDrafting(false)} onDone={() => { load(); onChanged?.() }} />}
  </div>
}
