import test from 'node:test'
import assert from 'node:assert/strict'
import { aiErrorMessage, approvePayload, draftValues, isDraft, explanationChanges, explanationPayload, explanationProblem, explanationsFromCheck,
  explanationsFromOptions, explanationValues, formatUsd, OPTION_EXPLANATION_MAX, quotaText } from '../src/services/aiView.js'
import { questionBody } from '../src/services/questionMetadata.js'

const error = (status, data) => ({ response: { status, data } })
const options = [
  { answerId: 1, content: 'A', isCorrect: true, explanation: 'Đúng vì X' },
  { answerId: 2, content: 'B', isCorrect: false, explanation: null },
  { answerId: 3, content: 'C', isCorrect: false, explanation: ' Sai vì Y ' },
]

test('stable error codes map to Vietnamese messages; unknown falls back', () => {
  assert.match(aiErrorMessage(error(429, { message: 'AI_BUDGET_EXCEEDED' })), /ngân sách/)
  assert.match(aiErrorMessage(error(429, { message: 'AI_DAILY_LIMIT' })), /hôm nay/)
  assert.match(aiErrorMessage(error(422, { message: 'AI_REFUSED' })), /từ chối/)
  assert.match(aiErrorMessage(error(409, { message: 'AI_ARTIFACT_STALE' })), /đã đổi/)
  assert.match(aiErrorMessage(error(400, { message: 'EXPLANATION_TOO_LONG' })), /2000/)
  assert.equal(typeof aiErrorMessage(error(500, { message: 'Lỗi khác' })), 'string')
})

test('values from options and from an AI draft', () => {
  assert.deepEqual(explanationValues(options), { 1: 'Đúng vì X', 2: '', 3: ' Sai vì Y ' })
  assert.deepEqual(explanationValues(null), {})
  const draft = { id: 'g', items: [{ answerId: 2, explanation: 'AI: B sai' }, { answerId: 99, explanation: 'lạ' }] }
  assert.deepEqual(draftValues(draft, options), { 1: 'Đúng vì X', 2: 'AI: B sai', 3: ' Sai vì Y ' })
})

test('changes and PUT payload send only changed options (trimmed; empty clears)', () => {
  const values = { 1: 'Đúng vì X  ', 2: 'Mới', 3: '' }
  assert.equal(explanationChanges(options, values), 2)
  assert.deepEqual(explanationPayload(options, values), { items: [{ answerId: 2, explanation: 'Mới' }, { answerId: 3, explanation: '' }] })
  assert.equal(explanationChanges(options, explanationValues(options)), 0)
})

test('approve payload covers every draft option plus manually edited options outside the draft', () => {
  const draft = { items: [{ answerId: 1, explanation: 'x' }, { answerId: 2, explanation: 'y' }] }
  assert.deepEqual(approvePayload(draft, options, { 1: ' sửa ', 2: 'y', 3: ' Sai vì Y ' }),
    { items: [{ answerId: 1, explanation: 'sửa' }, { answerId: 2, explanation: 'y' }] })
  // phương án 3 ngoài nháp nhưng đã sửa → được gửi kèm (review N2)
  assert.deepEqual(approvePayload(draft, options, { 1: 'a', 2: 'b', 3: 'Mới' }),
    { items: [{ answerId: 1, explanation: 'a' }, { answerId: 2, explanation: 'b' }, { answerId: 3, explanation: 'Mới' }] })
  assert.deepEqual(approvePayload({ items: [{ answerId: 9 }] }, [], { 9: 'z' }), { items: [{ answerId: 9, explanation: 'z' }] })
})

test('only draft-status artifacts count as drafts', () => {
  assert.equal(isDraft({ status: 'draft' }), true)
  assert.equal(isDraft({ status: 'approved' }), false)
  assert.equal(isDraft(null), false)
})

test('length check', () => {
  assert.equal(explanationProblem({ 1: 'a'.repeat(OPTION_EXPLANATION_MAX) }), null)
  assert.match(explanationProblem({ 1: 'a'.repeat(OPTION_EXPLANATION_MAX + 1) }), /2000/)
})

test('student-side explanations from review options and check result', () => {
  assert.deepEqual(explanationsFromOptions([{ id: 'a', explanation: 'Vì A' }, { id: 'b', explanation: null }, { id: 'c' }]), { a: 'Vì A' })
  assert.deepEqual(explanationsFromCheck({ optionExplanations: [{ optionId: 'x', explanation: 'Vì X' }, { optionId: 'y', explanation: '' }] }), { x: 'Vì X' })
  assert.deepEqual(explanationsFromCheck(null), {})
  assert.deepEqual(explanationsFromOptions(undefined), {})
})

test('usd format and quota text', () => {
  assert.equal(formatUsd(0.014), '$0.014')
  assert.equal(formatUsd(5), '$5.00')
  assert.equal(formatUsd(null), '—')
  assert.equal(quotaText({ enabled: true, dailyLimit: 50, todayUsed: 3, budgetExhausted: false }), 'Còn 47/50 lượt gợi ý hôm nay.')
  assert.match(quotaText({ enabled: true, dailyLimit: 50, todayUsed: 3, budgetExhausted: true }), /ngân sách/)
  assert.equal(quotaText({ enabled: false }), '')
})

test('question body carries option explanations for types 1–3 only', () => {
  const base = { subjectId: 1, content: 'Q', answers: [{ content: 'A', isCorrect: true, explanation: ' Vì A ' }, { content: 'B', isCorrect: false, explanation: '  ' }] }
  assert.deepEqual(questionBody({ ...base, questionTypeId: 2 }).answers.map((x) => x.explanation), ['Vì A', null])
  assert.deepEqual(questionBody({ ...base, questionTypeId: 3 }).answers.map((x) => x.explanation), ['Vì A', null])
  assert.ok(questionBody({ ...base, questionTypeId: 4 }).answers.every((x) => !('explanation' in x)))
  assert.ok(questionBody({ ...base, questionTypeId: 5 }).answers.every((x) => !('explanation' in x)))
})
