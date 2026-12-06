import axiosClient from '../api/axiosClient'
import { readPayload } from '../api/response'
import { notebookParams } from './reviewView'

// To-be T23: Ôn tập hôm nay + Sổ lỗi sai (contract 07-tobe-endpoints.md mục T23).
const base = '/student/review'
export const getReviewOverview = async () => readPayload(await axiosClient.get(`${base}/overview`))
export const getNotebook = async (filters) => readPayload(await axiosClient.get(`${base}/notebook`, { params: notebookParams(filters) }))
export const getNotebookItem = async (questionId) => readPayload(await axiosClient.get(`${base}/notebook/${questionId}`))
export const updateNotebookItem = async (questionId, body) => readPayload(await axiosClient.put(`${base}/notebook/${questionId}`, body))
export const removeNotebookItem = async (questionId) => readPayload(await axiosClient.delete(`${base}/notebook/${questionId}`))
// sourceKind: 'exam' | 'practice'; questionId = Guid câu trong snapshot của bài đang xem lại
export const addToNotebook = async (sourceKind, sourceId, questionId) =>
  readPayload(await axiosClient.post(`${base}/notebook`, { sourceKind, sourceId, questionId }))
// Phiên ôn tập (Kind review) tạo ở API luyện tập
export const createReviewSession = async (subjectId, { ahead = false, cbm = false } = {}) =>
  readPayload(await axiosClient.post('/student/practice/review', { subjectId, ahead, cbm }))
