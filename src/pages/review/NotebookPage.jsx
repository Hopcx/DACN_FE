import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Button, Col, Input, Popconfirm, Row, Select, Space, Table, Tag, Typography } from 'antd'
import { DeleteOutlined, PlayCircleOutlined, ReloadOutlined, SaveOutlined } from '@ant-design/icons'
import PageHeader from '../../components/ui/PageHeader'
import PageCard from '../../components/ui/PageCard'
import { PageLoading } from '../../components/ui/PageState'
import QuestionMediaView from '../../components/media/QuestionMediaView'
import GroupPassage from '../../components/question/GroupPassage'
import { getNotebook, getNotebookItem, getReviewOverview, removeNotebookItem, updateNotebookItem } from '../../services/reviewService'
import { dueLabel, formatDay, MAX_NOTE, notebookFilters, notebookUpdateBody, ORIGIN_LABELS, REASON_LABELS, REASON_OPTIONS, reviewErrorMessage,
  SOURCE_LABELS } from '../../services/reviewView'
import { groupOf } from '../../services/questionGroupView'
import { hasItems, reviewRows } from '../../services/itemAnswerView'
import { isShortAnswer } from '../../services/shortAnswerView'
import { ROUTES } from '../../data/constants'
import OptionExplanation from '../../components/question/OptionExplanation'   // To-be T27
import TutorCard from '../../components/question/TutorCard'   // To-be T28

const LETTERS = 'ABCDEFGHIJ'
const PAGE_SIZE = 20

// Chi tiết một câu trong sổ: nội dung, đáp án đúng, lời giải (theo ngân hàng hiện tại) + sửa lý do/ghi chú, bỏ khỏi sổ.
function NotebookDetail({ questionId, onChanged, onRemoved }) {
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState('')
  const [reason, setReason] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const value = await getNotebookItem(questionId)
      setDetail(value); setReason(value.card.reasonCode || null); setNote(value.card.note || '')
    } catch (failure) { setError(reviewErrorMessage(failure)) }
  }, [questionId])
  useEffect(() => { load() }, [load])

  async function save() {
    setBusy(true); setError(''); setSaved(false)
    try {
      const result = await updateNotebookItem(questionId, notebookUpdateBody(reason, note))
      setSaved(true); onChanged?.(questionId, result)
    } catch (failure) { setError(reviewErrorMessage(failure)) }
    finally { setBusy(false) }
  }
  async function remove() {
    setBusy(true); setError('')
    try { await removeNotebookItem(questionId); onRemoved?.(questionId) }
    catch (failure) { setError(reviewErrorMessage(failure)); setBusy(false) }
  }

  if (error && !detail) return <Alert type="error" showIcon title={error} action={<Button size="small" onClick={load}>Thử lại</Button>} />
  if (!detail) return <PageLoading label="Đang tải câu hỏi..." />
  const q = detail.question
  return <div className="notebook-detail">
    {error && <Alert type="error" showIcon title={error} className="page-alert" closable onClose={() => setError('')} />}
    <GroupPassage group={groupOf(detail.groups, q)} />
    <Typography.Paragraph className="attempt-question__content">{q.content}</Typography.Paragraph>
    <QuestionMediaView media={q.media} />
    {isShortAnswer(q) && <div className="review-option is-correct">
      Đáp án chấp nhận: {(q.acceptedAnswers || []).map((text) => <Tag color="green" key={text}>{text}</Tag>)}</div>}
    {hasItems(q) && reviewRows(q, [], q.correctItems).map((row, i) => <div key={row.id} className="review-option item-answer__row is-correct">
      <span className="item-answer__label">{LETTERS[i] || i + 1}. {row.content}</span>
      {row.expected && <Tag color="green">Đáp án: {row.expected}</Tag>}
    </div>)}
    {!isShortAnswer(q) && !hasItems(q) && q.options.map((option, i) => <div key={option.id} className={`review-option ${option.isCorrect ? 'is-correct' : ''}`}>
      {LETTERS[i] || i + 1}. {option.content}
      {option.isCorrect && <Tag color="green" className="ml-2">Đáp án đúng</Tag>}
      {/* To-be T27: sổ lỗi sai là của chính học viên, câu đã được xem đáp án → hiện lời giải mọi phương án */}
      <OptionExplanation text={option.explanation} />
    </div>)}
    {q.explanation && <div className="review-explanation">
      <Typography.Text strong>Lời giải</Typography.Text>
      <Typography.Paragraph className="review-explanation__text">{q.explanation}</Typography.Paragraph>
    </div>}
    {/* To-be T24 (Q24-6 a): hiểu sai của phương án đã chọn ở lần sai gần nhất */}
    {detail.card.lastMisconception && <div className="misconception-hint" role="note" data-testid="notebook-misconception">
      Lần sai gần nhất bạn chọn phương án ứng với hiểu sai: <strong>{detail.card.lastMisconception.name}</strong>
      {detail.card.lastMisconception.description ? <span> — {detail.card.lastMisconception.description}</span> : null}
    </div>}
    {/* To-be T28: gia sư AI trong sổ lỗi sai (lựa chọn lấy từ lần sai gần nhất phía máy chủ) */}
    <TutorCard key={`notebook-${questionId}`} source="notebook" contextId={null} id={questionId} question={q} isCorrect={false} />
    <Typography.Text type="secondary" className="notebook-detail__meta">
      {ORIGIN_LABELS[detail.card.origin] || detail.card.origin} · sai {detail.card.wrongCount} lần
      {detail.card.lastWrongAtUtc && ` · lần sai gần nhất ${formatDay(detail.card.lastWrongAtUtc)} (${SOURCE_LABELS[detail.card.lastWrongSourceKind] || '—'})`}
      {` · đúng liên tiếp ${detail.card.correctStreak}/2 (hai ngày khác nhau) để rời sổ`}
    </Typography.Text>
    <Row gutter={12} className="notebook-detail__form">
      <Col xs={24} md={8}>
        <Select allowClear placeholder="Lý do sai" aria-label="Lý do sai" value={reason} onChange={(value) => { setReason(value ?? null); setSaved(false) }}
          options={REASON_OPTIONS} className="w-full" />
      </Col>
      <Col xs={24} md={16}>
        <Input.TextArea aria-label="Ghi chú" placeholder="Ghi chú cho bản thân (tối đa 200 ký tự)" maxLength={MAX_NOTE} showCount
          autoSize={{ minRows: 1, maxRows: 3 }} value={note} onChange={(event) => { setNote(event.target.value); setSaved(false) }} />
      </Col>
    </Row>
    <Space wrap>
      <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>Lưu lý do & ghi chú</Button>
      <Popconfirm title="Bỏ câu này khỏi sổ lỗi sai?" description="Câu vẫn được lên lịch ôn nhưng không còn trong sổ." okText="Bỏ khỏi sổ"
        cancelText="Không" onConfirm={remove}>
        <Button danger icon={<DeleteOutlined />} disabled={busy}>Bỏ khỏi sổ</Button>
      </Popconfirm>
      {saved && <Typography.Text type="success">Đã lưu.</Typography.Text>}
      {!reason && detail.card.suggestedReasonCode && <Button size="small" type="dashed" data-testid="use-suggested-reason"
        onClick={() => { setReason(detail.card.suggestedReasonCode); setSaved(false) }}>
        Gợi ý lý do: {REASON_LABELS[detail.card.suggestedReasonCode] || detail.card.suggestedReasonCode}
      </Button>}
    </Space>
  </div>
}

// To-be T23 (Q23-1, Q23-2, Q23-6): Sổ lỗi sai — câu tự gom khi làm sai + câu tự thêm, lọc theo môn/chương/lý do/nguồn.
export default function NotebookPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  // Review T23: tham số URL sai bị bỏ qua thay vì gửi lên BE
  const filters = notebookFilters(searchParams)
  const key = searchParams.toString()
  const [subjects, setSubjects] = useState([])
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState([])

  useEffect(() => {
    getReviewOverview().then((value) => setSubjects(value.subjects || [])).catch(() => setSubjects([]))
  }, [])
  // Review T23: chỉ nhận phản hồi của lần tải mới nhất (đổi bộ lọc nhanh không bị phản hồi cũ ghi đè)
  const requestRef = useRef(0)
  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true); setError('')
    try {
      const value = await getNotebook({ ...notebookFilters(new URLSearchParams(key)), pageSize: PAGE_SIZE })
      if (requestId === requestRef.current) setData(value)
    } catch (failure) { if (requestId === requestRef.current) setError(reviewErrorMessage(failure)) }
    finally { if (requestId === requestRef.current) setLoading(false) }
  }, [key])
  useEffect(() => { load() }, [load])

  const setFilter = (name, value) => {
    const next = new URLSearchParams(searchParams)
    if (value == null || value === '') next.delete(name); else next.set(name, String(value))
    if (name === 'subjectId') next.delete('chapterId')
    if (name !== 'page') next.delete('page')
    setExpanded([])
    setSearchParams(next, { replace: true })
  }
  const changed = (questionId, result) => setData((old) => old && ({ ...old,
    items: old.items.map((x) => (x.questionId === questionId ? { ...x, reasonCode: result.reasonCode, note: result.note,
      suggestedReasonCode: result.reasonCode ? null : x.suggestedReasonCode } : x)) }))
  const removed = (questionId) => {
    setExpanded((old) => old.filter((x) => x !== questionId))
    if ((data?.items || []).length === 1 && filters.page > 1) setFilter('page', filters.page - 1)
    else load()
  }

  const chapters = (data?.chapters || []).filter((x) => !filters.subjectId || x.subjectId === filters.subjectId)
  const columns = [
    { title: 'Câu hỏi', dataIndex: 'content', render: (text, row) => <div>
      <Typography.Paragraph ellipsis={{ rows: 2 }} className="notebook-row__content">{text || '(câu không còn trong ngân hàng)'}</Typography.Paragraph>
      <Typography.Text type="secondary">{row.subjectName}{row.chapterName ? ` · ${row.chapterName}` : ''}</Typography.Text>
    </div> },
    { title: 'Lý do', dataIndex: 'reasonCode', width: 170, render: (code, row) => <Space orientation="vertical" size={2}>
      {code ? <Tag color={code === 'misconception' ? 'volcano' : 'blue'}>{REASON_LABELS[code] || code}</Tag>
        : row.suggestedReasonCode
          ? <Tag color="orange" title="Gợi ý từ phương án bạn đã chọn">Gợi ý: {REASON_LABELS[row.suggestedReasonCode] || row.suggestedReasonCode}</Tag>
          : <Typography.Text type="secondary">Chưa ghi</Typography.Text>}
      {row.misconceptionName && <Typography.Text type="secondary" className="notebook-row__misconception">Hiểu sai: {row.misconceptionName}</Typography.Text>}
      {row.origin === 'manual' && <Tag>Tự thêm</Tag>}
    </Space> },
    { title: 'Sai', dataIndex: 'wrongCount', width: 150, render: (count, row) => <div>
      <div>{count} lần</div>
      {row.lastWrongAtUtc && <Typography.Text type="secondary">{SOURCE_LABELS[row.lastWrongSourceKind] || '—'} · {formatDay(row.lastWrongAtUtc)}</Typography.Text>}
    </div> },
    { title: 'Ôn', dataIndex: 'dueAtUtc', width: 130, render: (due, row) => <div>
      <div>{dueLabel(due, data?.serverNow || new Date())}</div>
      <Typography.Text type="secondary">Đúng {row.correctStreak}/2</Typography.Text>
    </div> },
  ]

  return <section className="page-body">
    <PageHeader title="Sổ lỗi sai"
      description="Câu bạn làm sai (luyện tập, thi thử, ôn tập, bài thi đã xem lại) tự vào sổ; trả lời đúng ở hai ngày khác nhau thì câu tự rời sổ."
      extra={<Space>
        <Link to={ROUTES.myReview}><Button type="primary" icon={<PlayCircleOutlined />}>Ôn tập hôm nay</Button></Link>
        <Button icon={<ReloadOutlined />} onClick={load}>Tải lại</Button>
      </Space>} />
    {error && <Alert type="error" showIcon title={error} className="page-alert" action={<Button size="small" onClick={load}>Thử lại</Button>} />}
    <PageCard>
      <Row gutter={[12, 12]} className="notebook-filters">
        <Col xs={24} md={6}>
          <Select allowClear placeholder="Tất cả môn" aria-label="Lọc môn" className="w-full" value={filters.subjectId}
            options={subjects.map((x) => ({ value: x.id, label: `${x.name} (${x.notebookCount})` }))}
            onChange={(value) => setFilter('subjectId', value)} />
        </Col>
        <Col xs={24} md={6}>
          <Select allowClear placeholder="Tất cả chương" aria-label="Lọc chương" className="w-full" value={filters.chapterId}
            options={chapters.map((x) => ({ value: x.id, label: x.name }))} onChange={(value) => setFilter('chapterId', value)} />
        </Col>
        <Col xs={24} md={6}>
          <Select allowClear placeholder="Mọi lý do" aria-label="Lọc lý do" className="w-full" value={filters.reason}
            options={[...REASON_OPTIONS, { value: 'none', label: 'Chưa ghi lý do' }]} onChange={(value) => setFilter('reason', value)} />
        </Col>
        <Col xs={24} md={6}>
          <Select allowClear placeholder="Mọi nguồn" aria-label="Lọc nguồn" className="w-full" value={filters.source}
            options={[{ value: 'exam', label: 'Bài thi' }, { value: 'practice', label: 'Luyện tập / thi thử / ôn tập' }]}
            onChange={(value) => setFilter('source', value)} />
        </Col>
      </Row>
      {!data && loading ? <PageLoading label="Đang tải sổ lỗi sai..." />
        : <Table rowKey="questionId" className="notebook-table" loading={loading} dataSource={data?.items || []} columns={columns}
          locale={{ emptyText: 'Sổ đang trống. Câu làm sai sẽ tự xuất hiện ở đây.' }}
          expandable={{ expandedRowKeys: expanded, onExpandedRowsChange: (keys) => setExpanded([...keys]), expandRowByClick: true,
            expandedRowRender: (row) => <NotebookDetail questionId={row.questionId} onChanged={changed} onRemoved={removed} /> }}
          pagination={{ current: filters.page, pageSize: PAGE_SIZE, total: data?.totalCount || 0, showSizeChanger: false,
            onChange: (page) => setFilter('page', page) }} />}
    </PageCard>
  </section>
}
