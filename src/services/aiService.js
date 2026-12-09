import axiosClient from '../api/axiosClient'
import { readPayload } from '../api/response'

// To-be T27: AI soạn nháp lời giải từng phương án + sửa tay (contract 07-tobe-endpoints.md mục T27).
export const getAiStatus = async () => readPayload(await axiosClient.get('/ai/status'))
// Gọi AI có thể lâu (tới ~90 giây phía máy chủ)
export const generateOptionExplanations = async (questionId) =>
  readPayload(await axiosClient.post(`/questions/${questionId}/ai/option-explanations`, null, { timeout: 120000 }))
// data = null khi câu chưa có nháp đang chờ duyệt (readPayload coi null là lỗi nên đọc thẳng envelope)
export const getLatestDraft = async (questionId) => {
  const envelope = (await axiosClient.get(`/questions/${questionId}/ai/option-explanations`))?.data
  if (envelope?.success !== true) throw new Error(envelope?.message || 'Phản hồi từ máy chủ không hợp lệ.')
  return envelope.data ?? null
}
export const approveDraft = async (artifactId, body) => readPayload(await axiosClient.post(`/ai/artifacts/${artifactId}/approve`, body))
export const rejectDraft = async (artifactId) => readPayload(await axiosClient.post(`/ai/artifacts/${artifactId}/reject`))
export const getOptionExplanations = async (questionId) => readPayload(await axiosClient.get(`/questions/${questionId}/explanations`))
export const saveOptionExplanations = async (questionId, body) =>
  readPayload(await axiosClient.put(`/questions/${questionId}/explanations`, body))
export const getAiUsage = async () => readPayload(await axiosClient.get('/ai/usage'))

// To-be T28: gia sư AI "Vì sao em sai?" (contract 07-tobe-endpoints.md mục T28).
export const getTutorStatus = async () => readPayload(await axiosClient.get('/ai/tutor/status'))
export const askTutor = async (body) => readPayload(await axiosClient.post('/ai/tutor', body, { timeout: 120000 }))
export const sendTutorEvents = async (body) => readPayload(await axiosClient.post('/ai/tutor/events', body))
export const getTutorHints = async (questionId) => readPayload(await axiosClient.get(`/questions/${questionId}/ai/tutor-hints`))
export const approveTutorHint = async (id, body) => readPayload(await axiosClient.post(`/ai/tutor-hints/${id}/approve`, body ?? null))
export const hideTutorHint = async (id) => readPayload(await axiosClient.post(`/ai/tutor-hints/${id}/hide`))
export const getTutorUsage = async (subjectId) =>
  readPayload(await axiosClient.get('/ai/tutor/usage', { params: subjectId ? { subjectId } : undefined }))

// To-be T29: AI soạn nháp câu hỏi theo ô ma trận + duyệt/bỏ + hậu kiểm (contract 07-tobe-endpoints.md mục T29)
export const generateQuestionDrafts = async (subjectId, body) =>
  readPayload(await axiosClient.post(`/subjects/${subjectId}/ai/question-drafts`, body, { timeout: 120000 }))
export const getQuestionDrafts = async (subjectId) => readPayload(await axiosClient.get(`/subjects/${subjectId}/ai/question-drafts`))
export const approveQuestionDraft = async (questionId) => readPayload(await axiosClient.post(`/questions/${questionId}/ai-draft/approve`))
export const discardQuestionDraft = async (questionId) => readPayload(await axiosClient.post(`/questions/${questionId}/ai-draft/discard`))
export const getQuestionAudit = async (subjectId) => readPayload(await axiosClient.get(`/subjects/${subjectId}/ai/question-audit`))
