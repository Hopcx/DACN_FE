import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Col, Empty, Row, Space, Switch, Tag, Tooltip, Typography } from 'antd'
import { BookOutlined, FastForwardOutlined, PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import PageHeader from '../../components/ui/PageHeader'
import PageCard from '../../components/ui/PageCard'
import { PageLoading } from '../../components/ui/PageState'
import { getApiError } from '../../api/response'
import { createReviewSession, getReviewOverview } from '../../services/reviewService'
import { examLabel, forecastDays, reviewErrorMessage } from '../../services/reviewView'
import { ROUTES } from '../../data/constants'

// To-be T23 (Q23-3, Q23-4): "Ôn tập hôm nay" — thẻ FSRS đến hạn theo môn, lịch thi gần nhất, dự báo 7 ngày.
export default function ReviewTodayPage() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const [cbm, setCbm] = useState(false)

  const load = useCallback(() => getReviewOverview()
    .then((value) => { setData(value); setLoadError('') }, (failure) => setLoadError(getApiError(failure))), [])
  useEffect(() => { load() }, [load])

  async function start(subjectId, ahead) {
    setBusy(`${subjectId}:${ahead}`); setError('')
    try {
      const created = await createReviewSession(subjectId, { ahead, cbm })
      navigate(`/student/practice/${created.id}`)
    } catch (failure) { setError(reviewErrorMessage(failure)); setBusy(null) }
  }

  const subjects = data?.subjects || []
  const days = data ? forecastDays(data.serverNow) : []
  return <section className="page-body">
    <PageHeader title="Ôn tập hôm nay"
      description={`Hệ thống lặp lại ngắt quãng (FSRS) chọn các câu bạn từng sai hoặc đã ôn tới hạn; mỗi phiên tối đa ${data?.sessionCards ?? 20} câu, ưu tiên câu trong sổ lỗi sai.`}
      extra={<Space>
        <Link to={ROUTES.myNotebook}><Button icon={<BookOutlined />}>Sổ lỗi sai</Button></Link>
        <Button icon={<ReloadOutlined />} onClick={load}>Tải lại</Button>
      </Space>} />
    {error && <Alert type="error" showIcon title={error} className="page-alert" closable onClose={() => setError('')} />}
    {loadError && <Alert type="error" showIcon title={loadError} className="page-alert"
      action={<Button size="small" onClick={load}>Thử lại</Button>} />}
    {!data && !loadError && <PageLoading label="Đang tải lịch ôn..." />}
    {data && <PageCard>
      <div className="review-today__options">
        <Switch checked={cbm} onChange={setCbm} aria-label="Chấm theo độ chắc chắn" />
        <span>Chấm theo độ chắc chắn (CBM): trước khi kiểm tra mỗi câu, chọn bạn chắc đến đâu — chắc mà sai sẽ bị trừ điểm.</span>
      </div>
      {subjects.length === 0 ? <Empty description="Bạn chưa tham gia lớp nào có môn để ôn tập." />
        : <Row gutter={[12, 12]}>
          {subjects.map((subject) => {
            const exam = examLabel(subject.nextExamAtUtc, data.serverNow)
            const max = Math.max(1, ...subject.forecast)
            return <Col xs={24} md={12} key={subject.id}>
              <div className="review-subject" data-subject={subject.id}>
                <div className="review-subject__head">
                  <Typography.Text strong className="review-subject__name">{subject.name}</Typography.Text>
                  {exam && <Tag color="orange">{exam}</Tag>}
                </div>
                <div className="review-subject__stats">
                  <span><strong className="review-subject__due">{subject.dueCount}</strong> câu đến hạn
                    {subject.dueNotebookCount > 0 && <Typography.Text type="secondary"> ({subject.dueNotebookCount} trong sổ)</Typography.Text>}</span>
                  <span>{subject.notebookCount} câu trong sổ</span>
                  <span>{subject.cardCount} câu đang theo dõi</span>
                </div>
                {subject.cardCount === 0 ? <Typography.Text type="secondary">
                  Chưa có câu để ôn. Câu làm sai khi luyện tập hoặc xem lại bài thi sẽ tự vào đây.</Typography.Text>
                  : <div className="review-forecast" aria-label={`Dự báo 7 ngày môn ${subject.name}`}>
                    {subject.forecast.map((count, i) => <Tooltip key={i} title={`${days[i]}: ${count} câu`}>
                      <div className="review-forecast__day">
                        <div className="review-forecast__bar"><span style={{ height: `${Math.round((count / max) * 100)}%` }} /></div>
                        <span className="review-forecast__count">{count}</span>
                        <span className="review-forecast__label">{days[i]}</span>
                      </div>
                    </Tooltip>)}
                  </div>}
                <Space wrap className="review-subject__actions">
                  <Button type="primary" icon={<PlayCircleOutlined />} disabled={subject.dueCount === 0 || busy != null}
                    loading={busy === `${subject.id}:false`} onClick={() => start(subject.id, false)}>Bắt đầu ôn</Button>
                  <Button icon={<FastForwardOutlined />} disabled={subject.aheadCount === 0 || busy != null}
                    loading={busy === `${subject.id}:true`} onClick={() => start(subject.id, true)}>Ôn trước ({subject.aheadCount})</Button>
                  <Link to={`${ROUTES.myNotebook}?subjectId=${subject.id}`}>Xem sổ môn này →</Link>
                </Space>
              </div>
            </Col>
          })}
        </Row>}
    </PageCard>}
  </section>
}
