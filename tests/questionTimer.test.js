import test from 'node:test'
import assert from 'node:assert/strict'
import { createTimer, focusQuestion, formatPoints, formatQuestionTime, partialLabel, setVisible, totalsAt, unsentMs, withTimes } from '../src/services/questionTimer.js'

test('T21: counts time per visible question and resumes from server values', () => {
  let t = createTimer([{ questionId: 'a', timeMs: 4000 }, { questionId: 'b', timeMs: null }, { questionId: 'c', timeMs: -5 }])
  assert.deepEqual(t.totals, { a: 4000 })
  t = focusQuestion(t, 'a', 1000)
  t = focusQuestion(t, 'b', 3500)          // a: +2500
  assert.deepEqual(totalsAt(t, 5000), { a: 6500, b: 1500 })
  t = setVisible(t, false, 6000)           // b: +2500 rồi dừng
  assert.deepEqual(totalsAt(t, 60000), { a: 6500, b: 2500 }, 'hidden tab does not count')
  t = setVisible(t, true, 70000)
  assert.deepEqual(totalsAt(t, 71000), { a: 6500, b: 3500 }, 'resumes on visible')
  t = focusQuestion(t, null, 72000)        // rời bài
  assert.deepEqual(totalsAt(t, 99000), { a: 6500, b: 4500 })
})

test('T21: focusing while hidden does not count until visible; never negative', () => {
  let t = focusQuestion(createTimer(), 'x', 1000, false)
  assert.deepEqual(totalsAt(t, 5000), {})
  t = setVisible(t, true, 6000)
  assert.deepEqual(totalsAt(t, 6500), { x: 500 })
  t = focusQuestion(t, 'y', 6500)          // x chốt 500
  t = focusQuestion(t, 'x', 6400)          // đồng hồ lùi 100 ms → y +0, không âm
  assert.deepEqual(totalsAt(t, 6400), { x: 500, y: 0 })
  assert.equal(setVisible(t, true, 7000), t, 'visible while counting is a no-op')
})

test('T21: payload carries timeMs only for viewed questions; unsent time', () => {
  const payload = [{ questionId: 'a', selectedAnswerIds: [] }, { questionId: 'b', selectedAnswerIds: ['o'] }]
  assert.deepEqual(withTimes(payload, { b: 1200 }), [{ questionId: 'a', selectedAnswerIds: [] }, { questionId: 'b', selectedAnswerIds: ['o'], timeMs: 1200 }])
  assert.equal(unsentMs({ a: 5000, b: 1000 }, { a: 3000, b: 2000 }), 2000)
  assert.equal(unsentMs({ a: 10 }, undefined), 10)
})

test('T21: display helpers', () => {
  assert.equal(formatQuestionTime(45_400), '45 giây')
  assert.equal(formatQuestionTime(125_000), '2 phút 5 giây')
  assert.equal(formatQuestionTime(200), '1 giây')
  assert.equal(formatQuestionTime(null), null)
  assert.deepEqual(partialLabel(true, 1), { tone: 'success', text: 'Đúng' })
  assert.deepEqual(partialLabel(false, 0.5), { tone: 'warning', text: 'Đúng một phần' })
  assert.deepEqual(partialLabel(false, 0), { tone: 'error', text: 'Sai' })
  assert.deepEqual(partialLabel(false, undefined), { tone: 'error', text: 'Sai' })
  assert.equal(formatPoints(0.5), '0,5')
  assert.equal(formatPoints(1.25), '1,25')
  assert.equal(formatPoints('x'), '—')
})
