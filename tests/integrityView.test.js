import test from 'node:test'
import assert from 'node:assert/strict'
import { describeEvent, dropSent, enqueue, flagLabel, flagText, kindLabel, lockKind, LOCK_MESSAGES, makeEvent, MAX_BATCH, noticeLines,
  forgetSession, NO_SESSION_KEY, rememberSession, securityLabel, sessionForAttempt, sessionForSchedule, sessionHeaders, takeBatch } from '../src/services/integrityView.js'

const memory = () => {
  const data = new Map()
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), size: () => data.size }
}

test('session key is remembered per attempt and per schedule, sent as header', () => {
  const store = memory()
  rememberSession(store, { attemptId: 'a1', scheduleId: 7, sessionKey: 'k1' })
  assert.equal(sessionForAttempt(store, 'a1'), 'k1')
  assert.equal(sessionForSchedule(store, 7), 'k1')
  rememberSession(store, { attemptId: 'a1', scheduleId: 7, sessionKey: null })   // phản hồi không cấp khóa mới → giữ khóa cũ
  assert.equal(sessionForAttempt(store, 'a1'), 'k1')
  rememberSession(null, { attemptId: 'x', sessionKey: 'y' })
  assert.equal(sessionForAttempt(store, 'nope'), null)
  assert.deepEqual(sessionHeaders('k1'), { 'X-Attempt-Session': 'k1' })
  // Luôn gửi header: chưa có khóa → "none" (máy chủ nhận ra thiết bị khác; thiếu hẳn header mới là client cũ)
  assert.deepEqual(sessionHeaders(null), { 'X-Attempt-Session': NO_SESSION_KEY })
  assert.equal(NO_SESSION_KEY, 'none')
  forgetSession(store, 'a1', 7)
  assert.equal(sessionForAttempt(store, 'a1'), null)
  assert.equal(sessionForSchedule(store, 7), null)
  forgetSession(null, 'a1', 7)
})

test('lock errors map to clear messages; other errors are not locks', () => {
  const failure = (status, message) => ({ response: { status, data: { message } } })
  assert.equal(lockKind(failure(409, 'ATTEMPT_SESSION_LOCKED')), 'locked')
  assert.equal(lockKind(failure(403, 'IP_NOT_ALLOWED')), 'ip')
  assert.equal(lockKind(failure(409, 'CONCURRENCY_CONFLICT')), null)
  assert.equal(lockKind(new Error('network')), null)
  assert.match(LOCK_MESSAGES.locked, /Cho làm tiếp trên thiết bị mới/)
  assert.match(LOCK_MESSAGES.ip, /phòng máy/)
})

test('event queue: bounded, batched, sent events dropped (later events kept)', () => {
  let queue = []
  for (let i = 0; i < 5; i++) queue = enqueue(queue, { eventId: `e${i}`, kind: 'blur' }, 3)
  assert.deepEqual(queue.map((x) => x.eventId), ['e2', 'e3', 'e4'])
  const many = Array.from({ length: 120 }, (_, i) => ({ eventId: `m${i}` }))
  const batch = takeBatch(many)
  assert.equal(batch.length, MAX_BATCH)
  const after = dropSent([...many, { eventId: 'late' }], batch)
  assert.equal(after.length, 71)
  assert.equal(after.at(-1).eventId, 'late')
  assert.deepEqual(takeBatch(null), [])
  const event = makeEvent('paste', { length: 12 }, new Date('2026-12-07T01:00:00Z'), 'id-1')
  assert.deepEqual(event, { eventId: 'id-1', kind: 'paste', at: '2026-12-07T01:00:00.000Z', length: 12 })
})

test('labels are neutral and details are readable', () => {
  assert.equal(flagLabel('tabSwitches'), 'Rời tab nhiều lần')
  assert.equal(flagText(['paste', 'ipChanged']), 'Có dán nội dung, Đổi địa chỉ IP')
  assert.equal(flagLabel('unknown'), 'unknown')
  assert.ok(!flagText(Object.keys({ tabSwitches: 1, hiddenTime: 1, otherDevice: 1, ipOutside: 1, ipChanged: 1, paste: 1 })).toLowerCase().includes('gian lận'))
  assert.equal(kindLabel('rebound'), 'Cho làm tiếp trên thiết bị mới')
  assert.equal(securityLabel(1), 'Phòng máy')
  assert.equal(securityLabel(undefined), 'Thường')
  assert.equal(describeEvent({ detail: '{"durationMs":65400}' }), 'rời 65 giây')
  assert.equal(describeEvent({ detail: '{"length":12}' }), '12 ký tự')
  assert.equal(describeEvent({ detail: '{"from":"10.0.0.1"}' }), 'từ 10.0.0.1')
  assert.equal(describeEvent({ detail: '{"resumed":true,"noticeAcknowledged":true}' }), 'mở lại · đã đọc thông báo')
  assert.equal(describeEvent({ detail: '{"reason":"máy hỏng"}' }), 'lý do: máy hỏng')
  assert.equal(describeEvent({ detail: 'rác' }), '')
  assert.equal(describeEvent({}), '')
})

test('notice explains what is recorded; lab schedules add the device rule', () => {
  const normal = noticeLines(0)
  assert.equal(normal.length, 3)
  assert.match(normal[0], /không lưu nội dung/)
  assert.match(normal[2], /chỉ giáo viên của lớp và quản trị viên/)
  assert.doesNotMatch(normal.join(' '), /12 tháng/)   // không hứa thời hạn lưu khi chưa có job dọn
  const lab = noticeLines(1)
  assert.equal(lab.length, 4)
  assert.match(lab[0], /phòng máy/)
})
