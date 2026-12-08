import { useEffect, useState } from 'react'
import { Alert, Button, Popconfirm, Space, Typography } from 'antd'
import { BulbOutlined, DislikeOutlined, FlagOutlined, LikeOutlined, RobotOutlined } from '@ant-design/icons'
import { askTutor, sendTutorEvents } from '../../services/aiService'
import { loadTutorStatus, queueTutorShown, sendTutorAction } from '../../services/tutorClient'
import { canShowTutor, levelAction, nextTutorLevel, tutorErrorMessage, tutorEventBody, tutorFallbackText, tutorLevels,
  tutorTarget } from '../../services/tutorView'

/**
 * To-be T28: thẻ "Vì sao em sai?" — tự hiện (thu gọn) dưới câu làm sai; một cú bấm để hỏi gia sư AI, mở dần 3 nấc.
 * Nội dung chưa kiểm duyệt có nhãn; học viên đánh giá hữu ích / báo sai. Hết hạn mức / lỗi → lùi về lời giải tĩnh.
 * Cha nên đặt key theo câu để thẻ làm mới khi đổi câu.
 */
export default function TutorCard({ source, contextId, id, question, isCorrect }) {
  const [status, setStatus] = useState(null)
  const [state, setState] = useState({ phase: 'idle' })   // idle | loading | ready | fallback | error | reported
  const [level, setLevel] = useState(0)
  const [rating, setRating] = useState(null)
  const [reportError, setReportError] = useState('')
  const visible = canShowTutor(question, isCorrect)
  const target = tutorTarget(source, contextId, id)

  useEffect(() => {
    if (!visible) return undefined
    let alive = true
    loadTutorStatus().then((value) => { if (alive) setStatus(value) })
    return () => { alive = false }
  }, [visible])

  const active = visible && status?.enabled && !status?.locked
  useEffect(() => {
    if (active) queueTutorShown(tutorTarget(source, contextId, id))
  }, [active, source, contextId, id])

  if (!active) return null

  const ask = async () => {
    setState({ phase: 'loading' })
    try {
      const view = await askTutor(target)
      if (view.fallback) { setState({ phase: 'fallback', reason: view.reason }); return }
      setState({ phase: 'ready', view }); setLevel(1)
      sendTutorAction(tutorEventBody(target, 'opened', view.artifactId))
    } catch (failure) { setState({ phase: 'error', message: tutorErrorMessage(failure) }) }
  }

  const view = state.view
  const levels = tutorLevels(view?.content).filter((x) => x.level <= level)
  const next = view ? nextTutorLevel(view.content, level) : null
  const openNext = () => {
    if (!next) return
    setLevel(next.level)
    sendTutorAction(tutorEventBody(target, levelAction(next.level), view.artifactId))
  }
  const rate = (value) => {
    setRating(value)
    sendTutorAction(tutorEventBody(target, value, view.artifactId))
  }
  // Review R3: báo sai ẩn bản gợi ý với mọi học viên → hỏi xác nhận, chỉ báo "đã ẩn" khi máy chủ đã ghi nhận
  const report = async () => {
    setReportError('')
    try {
      await sendTutorEvents(tutorEventBody(target, 'report', view.artifactId))
      setState({ phase: 'reported' })
    } catch (failure) { setReportError(tutorErrorMessage(failure)) }
  }

  return <section className="tutor-card" aria-labelledby={`tutor-title-${id}`} data-testid="tutor-card">
    <div className="tutor-card__head">
      <h4 className="tutor-card__title" id={`tutor-title-${id}`}><RobotOutlined aria-hidden="true" /> Vì sao em sai? — Gia sư AI</h4>
      {state.phase === 'ready' && <span className={`tutor-badge ${view.reviewed ? 'is-reviewed' : ''}`} data-testid="tutor-badge">
        {view.reviewed ? 'Giảng viên đã duyệt' : 'Do AI tạo, chưa được giảng viên kiểm duyệt'}</span>}
    </div>
    {(state.phase === 'idle' || state.phase === 'loading') && <>
      <p className="tutor-card__intro">Gia sư gợi ý từng bước để bạn tự tìm ra chỗ chưa đúng, rồi mới giải thích đầy đủ.</p>
      <Button type="primary" icon={<BulbOutlined />} loading={state.phase === 'loading'} onClick={ask} data-testid="tutor-ask">
        Hỏi gia sư AI</Button>
      <p className="tutor-card__notice">Câu hỏi và lựa chọn của bạn được gửi tới dịch vụ AI bên ngoài, không kèm thông tin cá nhân.</p>
    </>}
    <div aria-live="polite">
      {state.phase === 'fallback' && <Alert type="info" showIcon title={tutorFallbackText(state.reason)} data-testid="tutor-fallback" />}
      {state.phase === 'error' && <Alert type="warning" showIcon title={state.message}
        action={<Button size="small" onClick={ask}>Thử lại</Button>} />}
      {state.phase === 'reported' && <Alert type="success" showIcon data-testid="tutor-reported"
        title="Cảm ơn bạn đã báo. Nội dung này được ẩn để giảng viên kiểm tra; bạn xem lời giải của giảng viên ở phía trên nhé." />}
      {state.phase === 'ready' && reportError && <Alert type="warning" showIcon title={`Chưa gửi được báo sai: ${reportError}`} />}
      {state.phase === 'ready' && <div className="tutor-card__levels">
        {levels.map((x) => <div key={x.key} className="tutor-level" data-testid={`tutor-level-${x.level}`}>
          <strong className="tutor-level__title">Nấc {x.level}: {x.title}</strong>
          <Typography.Paragraph className="tutor-level__text">{x.text}</Typography.Paragraph>
          {x.level === 3 && view.content.selfCheck && <p className="tutor-level__self">
            <strong>Tự kiểm tra:</strong> {view.content.selfCheck}</p>}
        </div>)}
      </div>}
    </div>
    {state.phase === 'ready' && <Space wrap className="tutor-card__actions">
      {next && <Button onClick={openNext} data-testid="tutor-next">
        {next.level === 3 ? 'Xem giải thích đầy đủ' : 'Gợi ý tiếp'}</Button>}
      <Button type="text" icon={<LikeOutlined />} aria-pressed={rating === 'helpful'} onClick={() => rate('helpful')}>Hữu ích</Button>
      <Button type="text" icon={<DislikeOutlined />} aria-pressed={rating === 'notHelpful'} onClick={() => rate('notHelpful')}>Chưa hữu ích</Button>
      {!view.reviewed && <Popconfirm title="Báo gợi ý này sai?" okText="Báo sai" cancelText="Hủy" onConfirm={report}
        description="Gợi ý sẽ được ẩn với mọi học viên cho tới khi giảng viên kiểm tra.">
        <Button type="text" danger icon={<FlagOutlined />} data-testid="tutor-report">Báo sai</Button></Popconfirm>}
    </Space>}
  </section>
}
