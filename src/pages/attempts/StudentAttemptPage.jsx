import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Button, Card, Checkbox, Modal, Radio, Space, Switch, Tag, Typography } from 'antd'
import {
  ArrowLeftOutlined, BookOutlined, CheckCircleFilled, ClockCircleOutlined, EyeOutlined, FlagFilled, FlagOutlined, InfoCircleOutlined,
  LeftOutlined, LockOutlined, ReloadOutlined, RightOutlined, SaveOutlined, SendOutlined,
} from '@ant-design/icons'
import { getApiError } from '../../api/response'
import StatusTag from '../../components/ui/StatusTag'
import QuestionMediaView from '../../components/media/QuestionMediaView'
import { createMediaRetry, mergeMedia } from '../../services/mediaView'
import { answerPayload, draftValue, hasAnswer, isShortAnswer } from '../../services/shortAnswerView'
import { ShortAnswerInput, ShortAnswerReview } from '../../components/question/ShortAnswer'
import { ItemAnswerInput, ItemAnswerReview } from '../../components/question/ItemAnswer'
import GroupPassage from '../../components/question/GroupPassage'
import ReviewScore from '../../components/question/ReviewScore'
import MisconceptionHint from '../../components/question/MisconceptionHint'
import OptionExplanation from '../../components/question/OptionExplanation'   // To-be T27
import TutorCard from '../../components/question/TutorCard'   // To-be T28
import { groupOf, groupRange } from '../../services/questionGroupView'
import { hasItems, isMatching, isStatements } from '../../services/itemAnswerView'
import { formatDuration, reviewErrorMessage, reviewQuestionState } from '../../services/attemptReview'
import { getAttempt, getAttemptReview, getVisibilityCount, recordVisibilityHidden,
  recordIntegrityEvents, saveAttempt, submitAttempt } from '../../services/attemptService'
import { dropSent, enqueue, FLUSH_INTERVAL_MS, LOCK_MESSAGES, lockKind, makeEvent, takeBatch } from '../../services/integrityView'
import { getMySchedules } from '../../services/scheduleService'
import { formatClock, formatVnMoment, formatVnSeconds } from '../../utils/duration'
import { extraNotice, extraTimeLabel, MILESTONES, milestoneMessage, nextMilestone } from '../../services/timerAnnounce'
import useReviewFlags from '../../hooks/useReviewFlags'
import { keptAfterToggle, visibleQuestions } from '../../services/reviewFlags'
import { createTimer, focusQuestion, setVisible, totalsAt, unsentMs, withTimes } from '../../services/questionTimer'
import { addToNotebook } from '../../services/reviewService'
import { reviewErrorMessage as notebookErrorMessage } from '../../services/reviewView'

// To-be T16: câu điền ngắn giữ chuỗi bài làm (text); loại khác giữ mảng Id đáp án
const toDraft = (answers = []) => Object.fromEntries(answers.map((x) => [x.questionId, draftValue(x)]))
const payload = (questions, choices) => questions.map((q) => answerPayload(q, choices[q.id]))
const LETTERS = 'ABCDEFGHIJ'
const AUTOSAVE_MS = 15000
const finishedTitle = { voided: 'Đã hủy', timedOut: 'Đã hết thời gian làm bài', submitted: 'Đã nộp bài' }


export default function StudentAttemptPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const wantsReview = searchParams.get('review') === '1'
  const [attempt, setAttempt] = useState(null)
  const [schedule, setSchedule] = useState(null)
  const [review, setReview] = useState(null)
  const [reviewIndex, setReviewIndex] = useState(0)
  const [choices, setChoices] = useState({})
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // To-be T23 (Q23-7): câu đã thêm vào sổ lỗi sai khi xem lại
  const [noted, setNoted] = useState(() => new Set())
  const note = async (questionId) => {
    setBusy(true); setError('')
    try { await addToNotebook('exam', id, questionId); setNoted((old) => new Set(old).add(questionId)) }
    catch (failure) { setError(notebookErrorMessage(failure)) }
    finally { setBusy(false) }
  }
  const [, setTick] = useState(0)
  const [serverClock, setServerClock] = useState(null)
  const [visibilityCount, setVisibilityCount] = useState(null)
  const [current, setCurrent] = useState(0)
  const [lastSavedAt, setLastSavedAt] = useState(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  // To-be T8: đánh dấu câu lưu ở server (giữ qua tải lại/thiết bị, cả lúc xem lại); đánh dấu cũ trong sessionStorage được đẩy lên một lần
  const [flags, toggleFlag] = useReviewFlags('exam', id, { legacyKey: `attempt-flags:${id}`, onError: setError })
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  // T19 (nợ L3): câu vừa bỏ đánh dấu khi đang lọc — vẫn hiện tới khi bật/tắt lại bộ lọc
  const [kept, setKept] = useState(() => new Set())
  const saveRef = useRef(null)
  // T21 (QT21-5): thời gian từng câu đang hiện trên màn hình; sentTimes = tổng đã gửi ở lần lưu gần nhất
  const timerRef = useRef(createTimer())
  // Review T21 N2: câu đang được đếm — để tải lại phiên (load) vẫn đếm tiếp câu đang xem
  const timedIdRef = useRef(null)
  const sentTimesRef = useRef({})
  // To-be T25: bài bị khóa phiên ('locked') / IP ngoài phòng máy ('ip')
  const [lock, setLock] = useState(null)
  const integrityKey = `attempt-integrity-pending:${id}`
  const integritySending = useRef(false)
  // Gửi hàng đợi sự kiện trình duyệt theo lô; lỗi → giữ lại, gửi lần sau (server nhận tới 5 phút sau khi kết thúc)
  // Review T26 #1: poll = true (chu kỳ 30 giây) → hàng đợi rỗng vẫn gửi lô rỗng để nhận hạn nộp mới khi giáo viên cộng giờ
  const flushIntegrity = useCallback(async (poll = false) => {
    if (integritySending.current) return
    integritySending.current = true
    try {
      for (let round = 0; round < 10; round++) {
        let queue
        try { queue = JSON.parse(sessionStorage.getItem(integrityKey) || '[]') } catch { queue = [] }
        const batch = takeBatch(queue)
        if (batch.length === 0 && !(poll && round === 0)) break
        try {
          const result = await recordIntegrityEvents(id, batch)
          // To-be T26: giảng viên cộng giờ → hạn nộp mới đi kèm phản hồi
          if (result?.deadline) setAttempt((prev) => prev && prev.state === 'inProgress'
            && (prev.deadline !== result.deadline || prev.extraMinutesGranted !== result.extraMinutesGranted)
            ? { ...prev, deadline: result.deadline, extraMinutesGranted: result.extraMinutesGranted ?? prev.extraMinutesGranted } : prev)
        }
        catch (failure) {
          // Lượt đã đóng quá lâu / không còn quyền → bỏ hàng đợi; lỗi mạng → giữ lại
          if ([400, 403, 404, 409].includes(failure?.response?.status)) sessionStorage.removeItem(integrityKey)
          break
        }
        let latest
        try { latest = JSON.parse(sessionStorage.getItem(integrityKey) || '[]') } catch { latest = [] }
        sessionStorage.setItem(integrityKey, JSON.stringify(dropSent(latest, batch)))
        if (batch.length === 0) break
      }
    } finally { integritySending.current = false }
  }, [id, integrityKey])
  const recordEvent = useCallback((kind, extra) => {
    let queue
    try { queue = JSON.parse(sessionStorage.getItem(integrityKey) || '[]') } catch { queue = [] }
    sessionStorage.setItem(integrityKey, JSON.stringify(enqueue(queue, makeEvent(kind, extra))))
  }, [integrityKey])
  const lockOrError = (failure, suffix) => {
    const kind = lockKind(failure)
    if (kind) setLock(kind)
    else setError(`${getApiError(failure)}${suffix}`)
  }

  const load = useCallback(async () => {
    setError('')
    try {
      const data = await getAttempt(id)
      setLock(null)
      void flushIntegrity()
      setAttempt(data)
      if (data.state !== 'inProgress') sessionStorage.removeItem(`attempt-visibility-pending:${id}`)
      setReview(null)
      setChoices(toDraft(data.savedAnswers))
      timerRef.current = focusQuestion(createTimer(data.savedAnswers), data.state === 'inProgress' ? timedIdRef.current : null, performance.now(), document.visibilityState !== 'hidden')
      sentTimesRef.current = { ...timerRef.current.totals }
      setDirty(false)
      setServerClock({ now: Date.parse(data.serverNow), at: performance.now() })
      setVisibilityCount((await getVisibilityCount(id)).count)
      // Thông tin lớp/phòng/giờ kết thúc lấy từ lịch của chính học viên (không bắt buộc).
      getMySchedules().then((rows) => setSchedule(rows.find((row) => row.id === data.scheduleId) || null)).catch(() => {})
    } catch (failure) {
      const kind = lockKind(failure)
      if (kind) { setLock(kind); setAttempt(null) } else setError(getApiError(failure))
    }
  }, [id, flushIntegrity])
  useEffect(() => { load() }, [load])
  // To-be T15: URL media hết hạn → lấy URL mới, chỉ thay media (không đụng đáp án đang chọn)
  const refreshMedia = useCallback(async () => {
    try { const data = await getAttempt(id); setAttempt((prev) => mergeMedia(prev, data.questions, data.groups)) } catch { /* giữ nguyên */ }
  }, [id])
  const refreshReviewMedia = useCallback(async () => {
    try { const data = await getAttemptReview(id); setReview((prev) => mergeMedia(prev, data.questions, data.groups)) } catch { /* giữ nguyên */ }
  }, [id])
  const retryMedia = useMemo(() => createMediaRetry(refreshMedia), [refreshMedia])
  const retryReviewMedia = useMemo(() => createMediaRetry(refreshReviewMedia), [refreshReviewMedia])
  useEffect(() => {
    if (attempt?.state !== 'inProgress') return undefined
    const key = `attempt-visibility-pending:${id}`
    let sending = false
    const pendingEvents = () => {
      try { return JSON.parse(sessionStorage.getItem(key) || '[]') }
      catch { return [] }
    }
    async function flush() {
      if (sending) return
      sending = true
      try {
        let pending = pendingEvents()
        while (pending.length > 0) {
          const result = await recordVisibilityHidden(id, pending[0])
          pending = pendingEvents().filter((eventId) => eventId !== pending[0])
          sessionStorage.setItem(key, JSON.stringify(pending))
          setVisibilityCount(result.count)
        }
      } catch { /* Retry on return or reload; a closed attempt rejects late events. */ }
      finally { sending = false }
    }
    function onVisibility() {
      if (document.visibilityState === 'hidden') {
        sessionStorage.setItem(key, JSON.stringify([...pendingEvents(), crypto.randomUUID()]))
        void flush()
      } else void flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    void flush()
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [id, attempt?.state])
  // To-be T25 (Q25-2 a): thu sự kiện trình duyệt khi đang làm — chỉ loại sự kiện + số liệu (độ dài, thời gian), không lưu nội dung
  useEffect(() => {
    if (attempt?.state !== 'inProgress') return undefined
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null
    let fullscreen = Boolean(document.fullscreenElement)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
      if (hiddenAt != null) recordEvent('visible', { durationMs: Math.max(0, Date.now() - hiddenAt) })
      hiddenAt = null
      void flushIntegrity()
    }
    const onBlur = () => recordEvent('blur')
    const onFocus = () => recordEvent('focus')
    const onFullscreen = () => {
      const now = Boolean(document.fullscreenElement)
      if (fullscreen && !now) recordEvent('fullscreenExit')
      fullscreen = now
    }
    const selectionLength = () => (window.getSelection?.()?.toString() || '').length
    const onCopy = () => recordEvent('copy', { length: selectionLength() })
    const onCut = () => recordEvent('cut', { length: selectionLength() })
    const onPaste = (event) => recordEvent('paste', { length: (event.clipboardData?.getData('text') || '').length })
    const onOffline = () => recordEvent('offline')
    const onOnline = () => { recordEvent('online'); void flushIntegrity() }
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('fullscreenchange', onFullscreen)
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCut)
    document.addEventListener('paste', onPaste)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    const timer = window.setInterval(() => void flushIntegrity(true), FLUSH_INTERVAL_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('fullscreenchange', onFullscreen)
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCut)
      document.removeEventListener('paste', onPaste)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
      window.clearInterval(timer)
      void flushIntegrity()
    }
  }, [attempt?.state, recordEvent, flushIntegrity])
  useEffect(() => {
    const timer = window.setInterval(() => setTick((x) => x + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const remaining = attempt && serverClock
    ? Math.max(0, Math.ceil((Date.parse(attempt.deadline) - serverClock.now - (performance.now() - serverClock.at)) / 1000))
    : 0

  const save = async () => {
    if (!attempt || busy || remaining === 0) return
    setBusy(true); setError('')
    try {
      const totals = totalsAt(timerRef.current, performance.now())
      const updated = await saveAttempt(id, attempt.revision, withTimes(payload(attempt.questions, choices), totals))
      sentTimesRef.current = totals
      setAttempt(updated); setDirty(false)
      setLastSavedAt(updated.serverNow)
      setServerClock({ now: Date.parse(updated.serverNow), at: performance.now() })
    } catch (failure) { lockOrError(failure, '. Tải lại để xem bản nháp trên máy chủ trước khi sửa tiếp.') }
    finally { setBusy(false) }
  }
  saveRef.current = save
  // Tự lưu bản nháp sau mỗi lần thay đổi (15 giây không thao tác thêm).
  useEffect(() => {
    if (!dirty || attempt?.state !== 'inProgress') return undefined
    const timer = window.setTimeout(() => saveRef.current?.(), AUTOSAVE_MS)
    return () => window.clearTimeout(timer)
  }, [dirty, choices, attempt?.state])

  const submit = async () => {
    if (!attempt || busy) return
    setBusy(true); setError(''); setConfirmOpen(false)
    try {
      let latest = attempt
      // T21: lưu lần cuối cả khi chỉ còn thời gian làm câu chưa gửi
      const totals = totalsAt(timerRef.current, performance.now())
      if ((dirty || unsentMs(totals, sentTimesRef.current) > 0) && remaining > 0)
        latest = await saveAttempt(id, latest.revision, withTimes(payload(latest.questions, choices), totals))
      const updated = await submitAttempt(id, latest.revision)
      setAttempt(updated); setDirty(false)
      setReview(null)
      setServerClock({ now: Date.parse(updated.serverNow), at: performance.now() })
    } catch (failure) { lockOrError(failure, '. Tải lại để xác nhận trạng thái trên máy chủ.') }
    finally { setBusy(false) }
  }
  const choose = (question, values) => {
    setChoices((old) => ({ ...old, [question.id]: values }))
    setDirty(true)
  }
  const loadReview = async () => {
    if (!attempt?.result || busy) return
    setBusy(true); setError('')
    try { setReview(await getAttemptReview(id)); setReviewIndex(0); setKept(new Set()) }
    catch (failure) { setReview(null); setError(reviewErrorMessage(failure)) }
    finally { setBusy(false) }
  }

  // Mở thẳng phần xem lại khi đến từ nút "Xem lại bài" ở trang lịch sử.
  const autoReviewed = useRef(false)
  useEffect(() => {
    if (!wantsReview || autoReviewed.current || !attempt?.result) return
    autoReviewed.current = true
    getAttemptReview(id).then((data) => { setReview(data); setReviewIndex(0); setKept(new Set()) })
      .catch((failure) => setError(reviewErrorMessage(failure)))
  }, [wantsReview, attempt?.result, id])

  const questions = attempt?.questions || []
  // To-be T8: xem lại có thể chỉ hiện câu đã đánh dấu; số câu giữ theo thứ tự gốc
  const reviewAll = review?.questions || []
  const reviewQuestions = visibleQuestions(reviewAll, flags, onlyFlagged, kept)
  const reviewFlagToggle = (questionId) => { setKept((old) => keptAfterToggle(old, flags, questionId, onlyFlagged)); toggleFlag(questionId) }
  const reviewCurrent = Math.min(reviewIndex, Math.max(0, reviewQuestions.length - 1))
  const reviewItem = reviewQuestions[reviewCurrent]
  const reviewQuestion = reviewItem?.question
  const question = questions[Math.min(current, Math.max(0, questions.length - 1))]
  // T21: đổi câu đang xem → chốt thời gian câu cũ; rời bài / bài đã chốt → dừng đếm
  const timedQuestionId = attempt?.state === 'inProgress' ? question?.id : null
  useEffect(() => {
    timedIdRef.current = timedQuestionId
    timerRef.current = focusQuestion(timerRef.current, timedQuestionId, performance.now(), document.visibilityState !== 'hidden')
    // Còn ≥ 10 giây chưa gửi → đánh dấu cần lưu (tự lưu sau AUTOSAVE_MS) dù đáp án không đổi
    if (timedQuestionId && unsentMs(totalsAt(timerRef.current, performance.now()), sentTimesRef.current) >= 10000) setDirty(true)
    return undefined
  }, [timedQuestionId])
  // Review T21 N3: ngồi lâu ở một câu (vd. câu cuối) — cứ 15 giây kiểm thời gian chưa gửi, ≥ 10 giây thì đánh dấu cần lưu
  useEffect(() => {
    if (!timedQuestionId) return undefined
    const timer = window.setInterval(() => {
      if (unsentMs(totalsAt(timerRef.current, performance.now()), sentTimesRef.current) >= 10000) setDirty(true)
    }, 15000)
    return () => window.clearInterval(timer)
  }, [timedQuestionId])
  useEffect(() => {
    const onVisibility = () => { timerRef.current = setVisible(timerRef.current, document.visibilityState !== 'hidden', performance.now()) }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { document.removeEventListener('visibilitychange', onVisibility); timerRef.current = focusQuestion(timerRef.current, null, performance.now()) }
  }, [])
  // To-be T26 (WCAG 2.2): nhắc giờ ở mốc 10/5/1 phút qua vùng aria-live; hết giờ → role=alert; cộng giờ → thông báo
  const announcedRef = useRef(new Set())
  // Review T26 #1: đồng hồ chạm 0 → hỏi lại máy chủ một lần (có thể vừa được cộng giờ) trước khi báo hết giờ
  const recheckedRef = useRef(false)
  const [recheck, setRecheck] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const [timeUpNotice, setTimeUpNotice] = useState('')
  const clockReady = attempt?.state === 'inProgress' && serverClock != null
  useEffect(() => {
    if (!clockReady) return
    if (remaining === 0) {
      // Chỉ hỏi hạn nộp (lô sự kiện rỗng) — không tải lại cả bài để khỏi mất đáp án chưa lưu
      if (!recheckedRef.current) { recheckedRef.current = true; void flushIntegrity(true).finally(() => setRecheck((x) => x + 1)); return }
      setTimeUpNotice('Đã hết thời gian làm bài. Bài làm được chốt theo bản nháp đã lưu.'); return
    }
    recheckedRef.current = false
    const { milestone, announced } = nextMilestone(remaining, announcedRef.current)
    if (milestone) { announcedRef.current = announced; setAnnouncement(milestoneMessage(milestone)) }
  }, [clockReady, remaining, recheck]) // eslint-disable-line react-hooks/exhaustive-deps
  // Review T26 #6: đổi sang lượt khác (cùng component) → nhắc giờ lại từ đầu
  useEffect(() => {
    announcedRef.current = new Set(); recheckedRef.current = false; extraRef.current = null
    setAnnouncement(''); setTimeUpNotice('')
  }, [id])
  const extraRef = useRef(null)
  const extraGranted = attempt?.state === 'inProgress' ? attempt?.extraMinutesGranted ?? 0 : null
  useEffect(() => {
    if (extraGranted == null) { extraRef.current = null; return }
    const notice = extraRef.current == null ? '' : extraNotice(extraRef.current, extraGranted)
    extraRef.current = extraGranted
    if (!notice) return
    // Được cộng giờ (remaining đã tính theo hạn mới) → mốc còn phía trước sẽ được nhắc lại khi tới
    announcedRef.current = new Set(MILESTONES.filter((m) => remaining <= m))
    setTimeUpNotice('')
    setAnnouncement(notice)
  }, [extraGranted]) // eslint-disable-line react-hooks/exhaustive-deps
  // Chuyển câu → đưa tiêu điểm về tiêu đề câu (không làm khi mới tải trang)
  const headingRef = useRef(null)
  const movedRef = useRef(false)
  const goTo = (index) => { movedRef.current = true; setCurrent(index) }
  useEffect(() => {
    if (!movedRef.current) return
    movedRef.current = false
    headingRef.current?.focus()
  }, [current])
  const skipToQuestion = (event) => { event.preventDefault(); headingRef.current?.focus() }
  const answeredCount = questions.filter((q) => hasAnswer(choices[q.id])).length
  const locked = busy || remaining === 0
  const meta = [
    schedule?.classNames?.length ? `Lớp: ${schedule.classNames.join(', ')}` : null,
    schedule?.roomName ? `Phòng thi: ${schedule.roomName}` : null,
  ].filter(Boolean)

  return <section className="page-body attempt-page">
    {attempt?.state === 'inProgress' && <a href="#attempt-question" className="skip-link" onClick={skipToQuestion}>Bỏ qua tới câu hỏi</a>}
    <div className="sr-only" role="status" aria-live="polite" data-testid="attempt-announce">{announcement}</div>
    <div className="sr-only" role="alert" data-testid="attempt-timeup">{timeUpNotice}</div>
    <div className="attempt-topbar">
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/student/schedules')}>Làm bài thi</Button>
      <Space>
        <Button icon={<InfoCircleOutlined />} onClick={() => setGuideOpen(true)}>Hướng dẫn</Button>
        <Button icon={<ReloadOutlined />} onClick={load} disabled={busy}>Tải lại từ máy chủ</Button>
      </Space>
    </div>
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    {/* To-be T25 (Q25-9 a): khóa phiên / IP ngoài phòng máy — thông báo rõ, không hiện dòng thời gian */}
    {lock && <Alert type="warning" showIcon className="page-alert" data-testid="attempt-lock"
      title={lock === 'ip' ? 'Không làm bài được từ mạng này' : 'Bài thi đang mở ở thiết bị khác'}
      description={<Space direction="vertical">
        <span>{LOCK_MESSAGES[lock]}</span>
        <Button icon={<ReloadOutlined />} onClick={load}>Thử lại</Button>
      </Space>} />}
    {attempt && <>
      <div className="attempt-head page-card">
        <h2 className="attempt-head__title">{attempt.examName || schedule?.examName || 'Bài thi'}</h2>
        {meta.length > 0 && <div className="attempt-head__meta">{meta.join('  |  ')}</div>}
        {attempt.state === 'inProgress' && <div className={`attempt-clock ${remaining <= 300 ? 'attempt-clock--warn' : ''}`}>
          <div>
            <div className="attempt-clock__label"><ClockCircleOutlined /> Thời gian còn lại (đồng bộ theo máy chủ)</div>
            <div className="attempt-clock__sub">Hạn nộp: {formatVnMoment(attempt.deadline)} (GMT+7 - Việt Nam)</div>
            {(attempt.extraTimePercent > 0 || attempt.extraMinutesGranted > 0) && <div className="attempt-clock__sub" data-testid="attempt-extra">
              {attempt.extraTimePercent > 0 && <Tag color="blue">{extraTimeLabel(attempt.extraTimePercent)}</Tag>}
              {attempt.extraMinutesGranted > 0 && <span>Giảng viên đã cộng thêm {attempt.extraMinutesGranted} phút</span>}
            </div>}
          </div>
          <div className="attempt-clock__value" role="timer" aria-live="off" aria-label="Thời gian còn lại">{formatClock(remaining)}</div>
        </div>}
        <div className="attempt-head__stats">
          {attempt.state === 'inProgress' && <span>Bản nháp #{attempt.revision}{dirty ? ' · chưa lưu' : ' · đã lưu'}</span>}
          <span>Số lần rời tab đã ghi nhận: {visibilityCount ?? 'đang tải'}</span>
          {attempt.securityLevel === 1 && <Tag color="purple" icon={<LockOutlined />}>Phòng máy · chỉ thiết bị này</Tag>}
        </div>
      </div>

      {attempt.state === 'inProgress' ? <>
        <div className="attempt-layout">
          <aside className="attempt-palette page-card">
            <h3 className="attempt-palette__title">Danh sách câu hỏi <small>({questions.length} câu)</small></h3>
            <div className="attempt-palette__legend">
              <span><i className="dot dot--answered" />Đã trả lời</span>
              <span><i className="dot dot--current" />Đang xem</span>
              <span><i className="dot" />Chưa trả lời</span>
              <span><FlagFilled className="legend-flag" />Đánh dấu</span>
            </div>
            <nav className="attempt-palette__grid" aria-label="Chọn câu hỏi">{questions.map((item, index) => {
              const answered = hasAnswer(choices[item.id])
              const classes = ['palette-item', answered && 'is-answered', index === current && 'is-current', flags.has(item.id) && 'is-flagged']
              return <button type="button" key={item.id} className={classes.filter(Boolean).join(' ')} aria-current={index === current ? 'step' : undefined}
                aria-label={`Câu ${index + 1}${answered ? ', đã trả lời' : ', chưa trả lời'}${flags.has(item.id) ? ', đã đánh dấu' : ''}`} onClick={() => goTo(index)}>{index + 1}</button>
            })}</nav>
            <div className="attempt-palette__summary">Đã trả lời {answeredCount}/{questions.length} câu</div>
          </aside>

          {question && <Card className="attempt-question" id="attempt-question"
            title={<h3 className="attempt-question__heading" ref={headingRef} tabIndex={-1} id={`question-${question.id}`}>Câu <strong className="attempt-question__no">{current + 1}/{questions.length}</strong>
              {question.questionTypeId === 3 && <Tag className="ml-2" color="blue">Chọn nhiều đáp án</Tag>}
              {isShortAnswer(question) && <Tag className="ml-2" color="purple">Điền ngắn</Tag>}
              {isMatching(question) && <Tag className="ml-2" color="geekblue">Ghép cặp</Tag>}
              {isStatements(question) && <Tag className="ml-2" color="cyan">Đúng/Sai từng mệnh đề</Tag>}</h3>}
            extra={<Button type="text" className="attempt-flag-btn" aria-pressed={flags.has(question.id)} icon={flags.has(question.id) ? <FlagFilled className="legend-flag" /> : <FlagOutlined />}
              onClick={() => toggleFlag(question.id)}>{flags.has(question.id) ? 'Bỏ đánh dấu' : 'Đánh dấu'}</Button>}>
            {/* To-be T18: đoạn dùng chung phía trên câu con */}
            <GroupPassage group={groupOf(attempt.groups, question)} range={groupRange(questions, question.groupId)} onMediaError={retryMedia} />
            <Typography.Paragraph className="attempt-question__content" id={`question-content-${question.id}`}>{question.content}</Typography.Paragraph>
            <QuestionMediaView media={question.media} onMediaError={retryMedia} />
            <div role="group" aria-labelledby={`question-${question.id} question-content-${question.id}`}>
            {hasItems(question)
              ? <ItemAnswerInput question={question} disabled={locked} value={choices[question.id]} onChange={(next) => choose(question, next)} />
              : isShortAnswer(question)
              ? <ShortAnswerInput disabled={locked} value={choices[question.id]} onChange={(text) => choose(question, text)} />
              : question.questionTypeId === 3
              ? <Checkbox.Group disabled={locked} value={choices[question.id] || []} className="attempt-options"
                  onChange={(values) => choose(question, values)}
                  options={question.options.map((option, i) => ({ label: `${LETTERS[i] || i + 1}. ${option.content}`, value: option.id }))} />
              : <Radio.Group disabled={locked} value={choices[question.id]?.[0]} className="attempt-options"
                  onChange={(event) => choose(question, [event.target.value])}>
                  <Space orientation="vertical">{question.options.map((option, i) =>
                    <Radio key={option.id} value={option.id}>{LETTERS[i] || i + 1}. {option.content}</Radio>)}</Space>
                </Radio.Group>}
            </div>
            <div className="attempt-question__footer">
              <Button type="link" disabled={locked || !hasAnswer(choices[question.id])}
                onClick={() => choose(question, isShortAnswer(question) ? '' : hasItems(question) ? {} : [])}>
                {isShortAnswer(question) || hasItems(question) ? 'Xóa câu trả lời' : 'Bỏ chọn'}</Button>
              <Space>
                <Button icon={<LeftOutlined />} disabled={current === 0} onClick={() => goTo(current - 1)}>Câu trước</Button>
                <Button disabled={current >= questions.length - 1} onClick={() => goTo(current + 1)}>Câu sau <RightOutlined /></Button>
              </Space>
            </div>
          </Card>}
        </div>

        <div className="attempt-actions">
          <span className={`attempt-save-state ${dirty ? 'is-dirty' : ''}`}>
            {dirty ? <><ClockCircleOutlined /> Có thay đổi chưa lưu (tự lưu sau {AUTOSAVE_MS / 1000} giây)</>
              : <><CheckCircleFilled /> Đã lưu bản nháp{lastSavedAt && <small>Lần lưu gần nhất: {formatVnSeconds(lastSavedAt)}</small>}</>}
          </span>
          <Space>
            <Button size="large" icon={<SaveOutlined />} onClick={save} loading={busy} disabled={!dirty || remaining === 0}>Lưu đáp án</Button>
            <Button size="large" type="primary" icon={<SendOutlined />} onClick={() => setConfirmOpen(true)} loading={busy}>Nộp bài</Button>
          </Space>
        </div>
        <Modal title="Xác nhận nộp bài" open={confirmOpen} okText="Nộp bài" cancelText="Làm tiếp"
          onOk={submit} onCancel={() => setConfirmOpen(false)} okButtonProps={{ loading: busy }}>
          <p>Bạn đã trả lời <strong>{answeredCount}/{questions.length}</strong> câu.
            {questions.length - answeredCount > 0 && <> Còn <strong>{questions.length - answeredCount}</strong> câu chưa trả lời.</>}</p>
          {flags.size > 0 && <p>Có {flags.size} câu đang được đánh dấu để xem lại.</p>}
          <p>Sau khi nộp, bạn không thể sửa bài làm.</p>
        </Modal>
      </> : <>
        {attempt.state === 'voided'
          ? <Alert type="warning" showIcon title={finishedTitle.voided} description="Kết quả của lượt thi này đã bị hủy." className="page-alert" />
          // Smoke P1 chờ đúng chữ "Kết quả chưa được phép xem." và tên trạng thái kết thúc
          : !attempt.result && <Alert type="info" showIcon icon={<LockOutlined />} title={finishedTitle[attempt.state] || 'Đã nộp bài'} className="page-alert"
            description="Kết quả chưa được phép xem. Bạn sẽ xem được điểm và đáp án khi giảng viên cho phép xem kết quả." />}
        {attempt.result && <div className="page-card review-summary">
          <div className="review-summary__item">
            {/* Smoke P1 chờ chữ "Điểm:" sau khi nộp bài */}
            <span className="review-summary__label">Điểm:</span>
            <strong className="review-summary__score">{attempt.result.totalMark}</strong>
          </div>
          <div className="review-summary__item">
            <span className="review-summary__label">Kết quả</span>
            <span><StatusTag tone={attempt.result.isPassed ? 'success' : 'danger'}>{attempt.result.isPassed ? 'Đạt' : 'Chưa đạt'}</StatusTag></span>
          </div>
          <div className="review-summary__item">
            <span className="review-summary__label">Thời gian làm bài</span>
            <strong>{formatDuration(attempt.result.timeTakenSeconds)}</strong>
            <small>Nộp lúc: {formatVnMoment(attempt.result.submittedAt)}</small>
          </div>
          <div className="review-summary__item">
            <span className="review-summary__label">{finishedTitle[attempt.state] || 'Đã nộp bài'}</span>
            {review?.reviewedFrom === 'attemptSnapshot' && <>
              <span><StatusTag tone="info">Bài làm là ảnh chụp</StatusTag></span>
              <small>Câu hỏi và đáp án hiển thị theo đúng lúc bạn làm bài.</small>
            </>}
          </div>
        </div>}
        {attempt.result && !review && <div className="my-4"><Button icon={<EyeOutlined />} onClick={loadReview} loading={busy}>Xem lại bài</Button>
          <Typography.Text className="ml-2">Đáp án chỉ được mở sau khi lịch thi kết thúc.</Typography.Text></div>}
        {reviewAll.length > 0 && <div className="attempt-layout">
          <aside className="attempt-palette page-card">
            <h3 className="attempt-palette__title">Danh sách câu hỏi <small>({reviewAll.length} câu)</small></h3>
            <div className="attempt-palette__legend">
              <span><i className="dot dot--answered" />Đã trả lời</span>
              <span><i className="dot" />Chưa trả lời</span>
              <span><i className="dot dot--current" />Đang xem</span>
              <span><FlagFilled className="legend-flag" />Đánh dấu</span>
            </div>
            <label className="review-flag-filter">
              <Switch size="small" checked={onlyFlagged} aria-label="Chỉ câu đã đánh dấu"
                onChange={(value) => { setOnlyFlagged(value); setKept(new Set()); setReviewIndex(0) }} /> Chỉ câu đã đánh dấu ({flags.size})
            </label>
            <div className="attempt-palette__grid">{reviewQuestions.map(({ question: item, number }, index) => {
              const answered = reviewQuestionState(item) === 'answered'
              const classes = ['palette-item', answered && 'is-answered', index === reviewCurrent && 'is-current', flags.has(item.id) && 'is-flagged']
              return <button type="button" key={item.id} className={classes.filter(Boolean).join(' ')} aria-current={index === reviewCurrent ? 'step' : undefined}
                aria-label={`Câu ${number}${answered ? ', đã trả lời' : ''}`} onClick={() => setReviewIndex(index)}>{number}</button>
            })}</div>
            {onlyFlagged && reviewQuestions.length === 0 && <Typography.Text type="secondary">Chưa đánh dấu câu nào.</Typography.Text>}
          </aside>
          {reviewQuestion && <Card className="attempt-question review-question"
            title={<span>Câu <strong className="attempt-question__no">{reviewItem.number}/{reviewAll.length}</strong>
              <ReviewScore isCorrect={reviewQuestion.isCorrect} scoreFraction={reviewQuestion.scoreFraction} earnedPoints={reviewQuestion.earnedPoints}
                point={reviewQuestion.point} timeMs={reviewQuestion.timeMs} /></span>}
            extra={<Space size={0} wrap>
              <Button type="text" icon={<BookOutlined />} disabled={busy || noted.has(reviewQuestion.id)}
                onClick={() => note(reviewQuestion.id)}>{noted.has(reviewQuestion.id) ? 'Đã thêm vào sổ' : 'Thêm vào sổ'}</Button>
              <Button type="text" icon={flags.has(reviewQuestion.id) ? <FlagFilled className="legend-flag" /> : <FlagOutlined />}
                onClick={() => reviewFlagToggle(reviewQuestion.id)}>{flags.has(reviewQuestion.id) ? 'Bỏ đánh dấu' : 'Đánh dấu'}</Button></Space>}>
            <GroupPassage group={groupOf(review.groups, reviewQuestion)} range={groupRange(reviewAll, reviewQuestion.groupId)} onMediaError={retryReviewMedia} />
            <Typography.Paragraph className="attempt-question__content">{reviewQuestion.content}</Typography.Paragraph>
            <QuestionMediaView media={reviewQuestion.media} onMediaError={retryReviewMedia} />
            {isShortAnswer(reviewQuestion) && <ShortAnswerReview text={reviewQuestion.text} isCorrect={reviewQuestion.isCorrect}
              acceptedAnswers={reviewQuestion.acceptedAnswers} />}
            {hasItems(reviewQuestion) && <ItemAnswerReview question={reviewQuestion} items={reviewQuestion.items} correctItems={reviewQuestion.correctItems} />}
            {!hasItems(reviewQuestion) && reviewQuestion.options.map((option, i) => {
              const picked = reviewQuestion.selectedAnswerIds.includes(option.id)
              return <div key={option.id} className={`review-option ${option.isCorrect ? 'is-correct' : ''} ${picked && !option.isCorrect ? 'is-wrong' : ''}`}>
                {LETTERS[i] || i + 1}. {option.content}
                {picked && <Tag color={option.isCorrect ? 'green' : 'red'} className="ml-2">Câu trả lời của bạn</Tag>}
                {option.isCorrect && <Tag color="green" className="ml-2">Đáp án đúng</Tag>}
                <MisconceptionHint hint={option.misconception} />
                <OptionExplanation text={option.explanation} />
              </div>
            })}
            {!isShortAnswer(reviewQuestion) && reviewQuestionState(reviewQuestion) === 'empty' && <Typography.Text type="secondary">Bạn chưa trả lời câu này.</Typography.Text>}
            {/* To-be T4: lời giải chụp trong snapshot v2; lượt cũ (v1) hoặc câu không có lời giải → không hiện */}
            {reviewQuestion.explanation && <div className="review-explanation">
              <Typography.Text strong>Lời giải</Typography.Text>
              <Typography.Paragraph className="review-explanation__text">{reviewQuestion.explanation}</Typography.Paragraph>
            </div>}
            {/* To-be T28: gia sư AI dưới câu sai khi xem lại bài thi (máy chủ kiểm cùng điều kiện mở xem lại) */}
            <TutorCard key={`exam-${reviewQuestion.id}`} source="examReview" contextId={id} id={reviewQuestion.id} question={reviewQuestion}
              isCorrect={reviewQuestion.isCorrect} />
            <div className="attempt-question__footer">
              <span />
              <Space>
                <Button icon={<LeftOutlined />} disabled={reviewCurrent === 0} onClick={() => setReviewIndex(reviewCurrent - 1)}>Câu trước</Button>
                <Button type="primary" disabled={reviewCurrent >= reviewQuestions.length - 1}
                  onClick={() => setReviewIndex(reviewCurrent + 1)}>Câu tiếp theo <RightOutlined /></Button>
              </Space>
            </div>
          </Card>}
        </div>}
        <div className="attempt-links"><Link to="/student/attempts">Xem lịch sử lượt thi →</Link></div>
      </>}
    </>}
    <Modal title="Hướng dẫn làm bài" open={guideOpen} footer={null} onCancel={() => setGuideOpen(false)}>
      <ul className="attempt-guide">
        <li>Chọn số câu ở bảng bên trái để chuyển nhanh giữa các câu.</li>
        <li>Bài làm được tự lưu sau 15 giây kể từ lần chọn cuối; bạn cũng có thể bấm “Lưu đáp án”.</li>
        <li>“Đánh dấu” giúp bạn nhớ câu cần xem lại (lưu trên máy chủ, còn sau khi nộp), không ảnh hưởng điểm.</li>
        <li>Đồng hồ chạy theo máy chủ. Hết giờ hệ thống sẽ tự chốt bản nháp đã lưu.</li>
        <li>Mỗi lần rời khỏi tab làm bài đều được ghi nhận.</li>
      </ul>
    </Modal>
  </section>
}
