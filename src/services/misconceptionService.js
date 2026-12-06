import axiosClient from '../api/axiosClient'
import { readPayload } from '../api/response'

// To-be T24: hiểu sai theo phương án (contract 07-tobe-endpoints.md mục T24).
export const getMisconceptions = async (subjectId, { chapterId, textSearch, includeHidden } = {}) =>
  readPayload(await axiosClient.get('/misconceptions', { params: { subjectId, chapterId: chapterId || undefined,
    textSearch: textSearch || undefined, includeHidden: includeHidden || undefined } }))
export const createMisconception = async (body) => readPayload(await axiosClient.post('/misconceptions', body))
export const updateMisconception = async (id, body) => readPayload(await axiosClient.put(`/misconceptions/${id}`, body))
// data = "deleted" (chưa dùng) | "hidden" (đang dùng nên ẩn)
export const removeMisconception = async (id) => readPayload(await axiosClient.delete(`/misconceptions/${id}`))
export const getAnswerMisconceptions = async (questionId) => readPayload(await axiosClient.get(`/questions/${questionId}/answer-misconceptions`))
export const saveAnswerMisconceptions = async (questionId, body) =>
  readPayload(await axiosClient.put(`/questions/${questionId}/answer-misconceptions`, body))
export const getClassMisconceptions = async (classId, scheduleId) =>
  readPayload(await axiosClient.get(`/teacher/classes/${classId}/misconceptions`, { params: scheduleId ? { scheduleId } : undefined }))
// "Luyện các câu này" — phiên luyện tập kiểm từng câu
export const createMisconceptionPractice = async (subjectId, misconceptionId) =>
  readPayload(await axiosClient.post('/student/practice/misconception', { subjectId, misconceptionId }))
