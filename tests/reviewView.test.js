import test from 'node:test'
import assert from 'node:assert/strict'
import { cbmLabel, confidenceLabel, CONFIDENCE_OPTIONS, daysFrom, dueLabel, examLabel, forecastDays, formatDay, notebookFilters, notebookParams,
  notebookUpdateBody, REASON_LABELS, REASON_OPTIONS, reviewErrorMessage, toConfidences, withConfidence } from '../src/services/reviewView.js'

const error = (status, data) => ({ response: { status, data } })
// 06/12/2026 10:00 giờ VN = 03:00 UTC
const NOW = '2026-12-06T03:00:00Z'

test('reasons match BE ReviewRules.Reasons', () => {
  assert.deepEqual(Object.keys(REASON_LABELS), ['notLearned', 'misconception', 'misread', 'calculation', 'guess'])
  assert.equal(REASON_OPTIONS.length, 5)
  assert.equal(REASON_OPTIONS[1].label, 'Hiểu sai khái niệm')
})

test('confidence options follow LAPT marks', () => {
  assert.deepEqual(CONFIDENCE_OPTIONS.map((x) => x.value), [1, 2, 3])
  assert.match(CONFIDENCE_OPTIONS[2].hint, /\+3.*−6/)
  assert.equal(confidenceLabel(2), 'Khá chắc')
  assert.equal(confidenceLabel('3'), 'Rất chắc')
  assert.equal(confidenceLabel(9), '')
})

test('reviewErrorMessage maps T23 codes and falls back', () => {
  assert.match(reviewErrorMessage(error(409, { message: 'REVIEW_NOTHING_DUE' })), /chưa có thẻ nào đến hạn/)
  assert.match(reviewErrorMessage(error(409, { message: 'REVIEW_NOTHING_AHEAD' })), /ôn trước/)
  assert.match(reviewErrorMessage(error(400, { message: 'CBM_CONFIDENCE_REQUIRED' })), /độ chắc chắn/)
  assert.match(reviewErrorMessage(error(404, { message: 'NOTEBOOK_SOURCE_NOT_FOUND' })), /chưa được xem lại/)
  assert.match(reviewErrorMessage(error(409, { message: 'NOTEBOOK_QUESTION_UNAVAILABLE' })), /ẩn khỏi ngân hàng/)
  assert.equal(reviewErrorMessage(error(400, { message: 'Lý do không hợp lệ.' })), 'Lý do không hợp lệ.')
})

test('days are counted on the Vietnam calendar', () => {
  assert.equal(daysFrom('2026-12-06T16:59:00Z', NOW), 0)   // 23:59 VN cùng ngày
  assert.equal(daysFrom('2026-12-06T17:00:00Z', NOW), 1)   // 00:00 VN hôm sau
  assert.equal(daysFrom('2026-12-04T03:00:00Z', NOW), -2)
  assert.equal(daysFrom('x', NOW), null)
  assert.equal(formatDay('2026-12-06T17:30:00Z'), '07/12/2026')
  assert.equal(formatDay(null), '—')
})

test('dueLabel and examLabel', () => {
  assert.equal(dueLabel('2026-12-01T00:00:00Z', NOW), 'Đến hạn')
  assert.equal(dueLabel('2026-12-06T16:00:00Z', NOW), 'Đến hạn')
  assert.equal(dueLabel('2026-12-07T05:00:00Z', NOW), 'Ngày mai')
  assert.equal(dueLabel('2026-12-10T05:00:00Z', NOW), 'Sau 4 ngày')
  assert.equal(examLabel(null, NOW), '')
  assert.equal(examLabel('2026-12-09T02:00:00Z', NOW), 'Thi ngày 09/12/2026 (còn 3 ngày)')
  assert.equal(examLabel('2026-12-06T08:00:00Z', NOW), 'Thi ngày 06/12/2026 (hôm nay)')
})

test('forecastDays labels seven days', () => {
  const days = forecastDays(NOW)
  assert.equal(days.length, 7)
  assert.deepEqual(days.slice(0, 2), ['Hôm nay', 'Mai'])
  assert.equal(new Set(days).size, 7)
})

test('cbmLabel signs the score', () => {
  assert.equal(cbmLabel(5), '+5')
  assert.equal(cbmLabel(-3.5), '−3,5')
  assert.equal(cbmLabel(0), '0')
  assert.equal(cbmLabel(null), '')
  assert.equal(cbmLabel('abc'), '')
})

test('notebookUpdateBody trims and nulls', () => {
  assert.deepEqual(notebookUpdateBody('', '  '), { reasonCode: null, note: null })
  assert.deepEqual(notebookUpdateBody('misread', '  xem kỹ đề  '), { reasonCode: 'misread', note: 'xem kỹ đề' })
  assert.equal(notebookUpdateBody(null, 'a'.repeat(250)).note.length, 200)
})

test('notebookParams drops empty filters', () => {
  assert.deepEqual(notebookParams({}), { page: 1, pageSize: 20 })
  assert.deepEqual(notebookParams({ subjectId: 3, chapterId: 0, reason: 'none', source: 'exam', page: 2, pageSize: 10 }),
    { page: 2, pageSize: 10, subjectId: 3, reason: 'none', source: 'exam' })
})

test('withConfidence only for CBM and valid values; toConfidences reverses', () => {
  const payload = [{ questionId: 'a', selectedAnswerIds: [1] }, { questionId: 'b', selectedAnswerIds: [2] }, { questionId: 'c', text: 'x' }]
  assert.equal(withConfidence(payload, { a: 3 }, false), payload)
  const sent = withConfidence(payload, { a: 3, b: 7, c: 1 }, true)
  assert.deepEqual(sent.map((x) => x.confidence), [3, undefined, 1])
  assert.deepEqual(toConfidences(sent), { a: 3, c: 1 })
  assert.deepEqual(toConfidences(), {})
})

test('notebookFilters reads URL params and drops invalid values', () => {
  assert.deepEqual(notebookFilters(new URLSearchParams('subjectId=3&chapterId=5&reason=misread&source=exam&page=2')),
    { subjectId: 3, chapterId: 5, reason: 'misread', source: 'exam', page: 2 })
  assert.deepEqual(notebookFilters(new URLSearchParams('subjectId=-1&chapterId=x&reason=foo&source=mock&page=-3')),
    { subjectId: undefined, chapterId: undefined, reason: undefined, source: undefined, page: 1 })
  assert.equal(notebookFilters(new URLSearchParams('reason=none')).reason, 'none')
  assert.equal(notebookFilters(new URLSearchParams('reason=constructor')).reason, undefined)
  assert.equal(notebookFilters(new URLSearchParams('page=1.5')).page, 1)
})
