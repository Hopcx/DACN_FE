import axiosClient from '../api/axiosClient'
import { readPayload } from '../api/response'

// To-be T25: giám sát & liêm chính (giáo viên lớp / admin)
export const getClassIntegrity = async (classId, scheduleId) =>
  readPayload(await axiosClient.get(`/teacher/classes/${classId}/integrity`, { params: { scheduleId: scheduleId || undefined } }))
export const getAttemptTimeline = async (attemptId) => readPayload(await axiosClient.get(`/integrity/attempts/${attemptId}`))
export const rebindAttempt = async (attemptId, reason) =>
  readPayload(await axiosClient.post(`/integrity/attempts/${attemptId}/rebind`, { reason: reason || null }))
export const requestVoid = async (attemptId, reason) =>
  readPayload(await axiosClient.post(`/integrity/attempts/${attemptId}/void-request`, { reason }))
// To-be T26: cộng giờ cho lượt đang làm (1–60 phút, lý do bắt buộc)
export const extendAttempt = async (attemptId, minutes, reason) =>
  readPayload(await axiosClient.post(`/integrity/attempts/${attemptId}/extend`, { minutes, reason }))
