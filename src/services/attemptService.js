import axiosClient from '../api/axiosClient'
import { readPayload } from '../api/response'
import { forgetSession, rememberSession, sessionForAttempt, sessionForSchedule, sessionHeaders } from './integrityView'

// To-be T25: khóa phiên lượt thi giữ trong localStorage (theo trình duyệt), gửi ở header X-Attempt-Session.
// Bản đầu lưu ở sessionStorage → vẫn đọc dự phòng để lượt đang làm dở lúc nâng cấp không bị khóa.
const store = () => (typeof localStorage === 'undefined' ? null : localStorage)
const legacy = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage)
const attemptSession = (id) => sessionForAttempt(store(), id) || sessionForAttempt(legacy(), id)
const scheduleSession = (id) => sessionForSchedule(store(), id) || sessionForSchedule(legacy(), id)
const withAttemptSession = (id) => ({ headers: sessionHeaders(attemptSession(id)) })
const remember = (state) => {
  if (state?.state && state.state !== 'inProgress') { forgetSession(store(), state.attemptId, state.scheduleId); forgetSession(legacy(), state.attemptId, state.scheduleId) }
  else rememberSession(store(), state)
  return state
}

export const startAttempt = async (scheduleId, noticeAcknowledged = false) => remember(readPayload(await axiosClient.post(
  `/exam-schedules/${scheduleId}/attempts`, { noticeAcknowledged },
  { headers: sessionHeaders(scheduleSession(scheduleId)) })))
// Gộp các lần tải cùng lúc của một lượt (StrictMode, tải lại + làm mới media): lần mở bài có thể được cấp khóa phiên mới,
// request song song gửi trước khi có khóa sẽ bị máy chủ coi là thiết bị khác (mức Phòng máy) → chỉ gửi một request.
const loading = new Map()
export const getAttempt = (id) => {
  if (loading.has(id)) return loading.get(id)
  const request = (async () => remember(readPayload(await axiosClient.get(`/attempts/${id}`, withAttemptSession(id)))))()
    .finally(() => loading.delete(id))
  loading.set(id, request)
  return request
}
export const getAttemptReview = async (id) => readPayload(await axiosClient.get(`/attempts/${id}/review`))
export const getMyAttemptHistory = async (page = 1, pageSize = 10, state) =>
  readPayload(await axiosClient.get('/attempts/mine', { params: { page, pageSize, state } }))
export const getMyLegacySubmissions = async (page = 1, pageSize = 10) =>
  readPayload(await axiosClient.get('/legacy-submissions/mine', { params: { page, pageSize } }))
export const saveAttempt = async (id, revision, answers) =>
  readPayload(await axiosClient.put(`/attempts/${id}/answers`, { revision, answers }, withAttemptSession(id)))
export const submitAttempt = async (id, revision) =>
  remember(readPayload(await axiosClient.post(`/attempts/${id}/submit`, { revision }, withAttemptSession(id))))
export const getVisibilityCount = async (id) => readPayload(await axiosClient.get(`/attempts/${id}/visibility-count`))
export const recordVisibilityHidden = async (id, eventId) => readPayload(await axiosClient.post(`/attempts/${id}/visibility-hidden`, { eventId }))
export const recordIntegrityEvents = async (id, events) =>
  readPayload(await axiosClient.post(`/attempts/${id}/integrity-events`, { events }))
