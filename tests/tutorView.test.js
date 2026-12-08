import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canShowTutor, formatRate, groupShown, levelAction, nextTutorLevel, targetKey, tutorEdit, tutorEventBody, tutorFallbackText,
  tutorHintMeta, tutorLevels, tutorTarget, TUTOR_LIMITS } from '../src/services/tutorView.js'

test('canShowTutor: chỉ câu loại 1–3 làm sai', () => {
  assert.equal(canShowTutor({ questionTypeId: 2 }, false), true)
  assert.equal(canShowTutor({ questionTypeId: 3 }, false), true)
  assert.equal(canShowTutor({ questionTypeId: 2 }, true), false)
  assert.equal(canShowTutor({ questionTypeId: 4 }, false), false)
  assert.equal(canShowTutor({ questionTypeId: 1 }, undefined), false)
  assert.equal(canShowTutor(null, false), false)
})

test('tutorTarget: snapshot dùng itemId, sổ lỗi sai dùng questionId', () => {
  assert.deepEqual(tutorTarget('practice', 's1', 'q1'), { source: 'practice', contextId: 's1', itemId: 'q1', questionId: null })
  assert.deepEqual(tutorTarget('notebook', 'ignored', 42), { source: 'notebook', contextId: null, itemId: null, questionId: 42 })
  assert.notEqual(targetKey(tutorTarget('practice', 's1', 'q1')), targetKey(tutorTarget('practiceReview', 's1', 'q1')))
})

test('tutorEventBody: một câu, kèm artifactId', () => {
  const body = tutorEventBody(tutorTarget('examReview', 'a1', 'q9'), 'opened', 'art')
  assert.deepEqual(body, { source: 'examReview', contextId: 'a1', action: 'opened', artifactId: 'art', items: [{ itemId: 'q9', questionId: null }] })
})

test('groupShown: gom theo ngữ cảnh, bỏ trùng, cắt lô 100', () => {
  const many = Array.from({ length: 150 }, (_, i) => tutorTarget('practiceReview', 's1', `q${i}`))
  const bodies = groupShown([...many, tutorTarget('practiceReview', 's1', 'q0'), tutorTarget('notebook', null, 7), tutorTarget('notebook', null, 7)])
  assert.equal(bodies.length, 3)
  assert.equal(bodies[0].items.length, 100)
  assert.equal(bodies[1].items.length, 50)
  assert.deepEqual(bodies[2], { source: 'notebook', contextId: null, action: 'shown', artifactId: null, items: [{ itemId: null, questionId: 7 }] })
})

test('tutorLevels / nextTutorLevel: bỏ nấc 2 khi trống', () => {
  const full = { hint: 'h', misconception: 'm', explanation: 'e', selfCheck: 's' }
  assert.deepEqual(tutorLevels(full).map((x) => x.level), [1, 2, 3])
  assert.equal(nextTutorLevel(full, 1).level, 2)
  assert.equal(nextTutorLevel(full, 3), null)
  const noMis = { ...full, misconception: '  ' }
  assert.deepEqual(tutorLevels(noMis).map((x) => x.level), [1, 3])
  assert.equal(nextTutorLevel(noMis, 1).level, 3)
  assert.deepEqual(tutorLevels(null), [])
  assert.equal(levelAction(1), 'opened'); assert.equal(levelAction(2), 'level2'); assert.equal(levelAction(3), 'level3')
})

test('tutorFallbackText: luôn hướng về lời giải tĩnh', () => {
  assert.match(tutorFallbackText('AI_DAILY_LIMIT'), /hết lượt.*lời giải của giảng viên/)
  assert.match(tutorFallbackText('AI_TUTOR_HIDDEN'), /chờ giảng viên/)
  assert.match(tutorFallbackText('AI_UPSTREAM'), /tạm thời không trả lời được/)
})

test('tutorEdit: nấc 1 và 3 bắt buộc, giới hạn ký tự', () => {
  assert.deepEqual(tutorEdit({ hint: ' a ', explanation: ' c ' }), { body: { hint: 'a', misconception: '', explanation: 'c', selfCheck: '' }, valid: true })
  assert.equal(tutorEdit({ hint: '', explanation: 'c' }).valid, false)
  assert.equal(tutorEdit({ hint: 'a', explanation: 'x'.repeat(TUTOR_LIMITS.explanation + 1) }).valid, false)
})

test('formatRate', () => {
  assert.equal(formatRate(null), '—')
  assert.equal(formatRate(0.4167), '42%')
})

test('tutorHintMeta: chi phí chỉ hiện khi máy chủ trả (Admin) — review R2', () => {
  const item = { model: 'm', costUsd: null, opened: 2, helpful: 1, notHelpful: 0, reports: 1, edited: false }
  assert.equal(tutorHintMeta(item, (v) => `$${v}`), 'm · mở 2 · hữu ích 1 · chưa hữu ích 0 · báo sai 1')
  assert.equal(tutorHintMeta({ ...item, costUsd: 0.0056, edited: true }, (v) => `$${v}`),
    'm · $0.0056 · mở 2 · hữu ích 1 · chưa hữu ích 0 · báo sai 1 · đã sửa')
  assert.equal(tutorHintMeta({ ...item, costUsd: 0 }, (v) => `$${v}`).includes('$0'), true)
})
