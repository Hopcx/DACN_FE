import test from 'node:test'
import assert from 'node:assert/strict'
import { extraNotice, extraTimeLabel, MILESTONES, milestoneMessage, nextMilestone } from '../src/services/timerAnnounce.js'
import { altTextError, MAX_ALT_LENGTH, mediaLabel } from '../src/services/mediaView.js'
import { describeEvent, extendErrorMessage, extendInputError, kindLabel } from '../src/services/integrityView.js'

test('milestones are 10/5/1 minutes', () => assert.deepEqual(MILESTONES, [600, 300, 60]))

test('nextMilestone: nothing above 10 minutes, announces each milestone once', () => {
  let state = new Set()
  assert.equal(nextMilestone(601, state).milestone, null)
  let r = nextMilestone(600, state); assert.equal(r.milestone, 600); state = r.announced
  assert.equal(nextMilestone(599, state).milestone, null)
  r = nextMilestone(300, state); assert.equal(r.milestone, 300); state = r.announced
  r = nextMilestone(59, state); assert.equal(r.milestone, 60); state = r.announced
  assert.equal(nextMilestone(10, state).milestone, null)
})

test('nextMilestone: load with 4 minutes left → only the nearest milestone, earlier ones marked', () => {
  const r = nextMilestone(240, new Set())
  assert.equal(r.milestone, 300)
  assert.deepEqual([...r.announced].sort((a, b) => a - b), [300, 600])
})

test('nextMilestone: 0 / invalid → no announcement, input not mutated', () => {
  const state = new Set()
  assert.equal(nextMilestone(0, state).milestone, null)
  assert.equal(nextMilestone(NaN, state).milestone, null)
  nextMilestone(100, state)
  assert.equal(state.size, 0)
})

test('milestoneMessage / extraNotice / extraTimeLabel', () => {
  assert.equal(milestoneMessage(600), 'Còn 10 phút làm bài.')
  assert.equal(milestoneMessage(60), 'Còn 1 phút làm bài.')
  assert.equal(extraNotice(0, 15), 'Bạn được cộng thêm 15 phút.')
  assert.equal(extraNotice(15, 25), 'Bạn được cộng thêm 10 phút.')
  assert.equal(extraNotice(10, 10), '')
  assert.equal(extraNotice(undefined, null), '')
  assert.equal(extraTimeLabel(50), 'Gia hạn +50%')
  assert.equal(extraTimeLabel(0), '')
})

test('altTextError: image requires alt, max 250, audio optional', () => {
  assert.equal(MAX_ALT_LENGTH, 250)
  assert.match(altTextError('image', '   '), /mô tả|Mô tả/)
  assert.equal(altTextError('image', 'Sơ đồ mạch'), null)
  assert.equal(altTextError('audio', ''), null)
  assert.ok(altTextError('image', 'x'.repeat(251)))
  assert.equal(altTextError('image', 'x'.repeat(250)), null)
})

test('mediaLabel: teacher alt first, otherwise generic label', () => {
  assert.equal(mediaLabel({ kind: 'image', alt: ' Bản đồ ' }, 0), 'Bản đồ')
  assert.equal(mediaLabel({ kind: 'image' }, 1, 'đoạn dùng chung'), 'Hình 2 của đoạn dùng chung')
  assert.equal(mediaLabel({ kind: 'audio', alt: 'x' }, 0), 'Âm thanh 1 của câu hỏi')
})

test('extend validation and messages', () => {
  assert.equal(extendInputError(10, 'Mất điện', 0), '')
  assert.ok(extendInputError(0, 'x'))
  assert.ok(extendInputError(61, 'x'))
  assert.ok(extendInputError(2.5, 'x'))
  assert.match(extendInputError(30, 'x', 100), /120/)
  assert.ok(extendInputError(10, '  '))
  assert.match(extendErrorMessage({ response: { data: { message: 'ATTEMPT_CLOSED' } } }), /kết thúc/)
  assert.equal(extendErrorMessage({ response: { data: { message: 'other' } } }, 'fallback'), 'fallback')
})

test('timeExtended event label/description', () => {
  assert.equal(kindLabel('timeExtended'), 'Cộng thêm giờ làm bài')
  const text = describeEvent({ kind: 'timeExtended', detail: JSON.stringify({ minutes: 15, total: 25, reason: 'Mất điện', from: '2026-12-07T01:00:00Z' }) })
  assert.equal(text, '+15 phút · tổng 25 phút · lý do: Mất điện')
})
