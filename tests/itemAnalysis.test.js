import test from 'node:test'
import assert from 'node:assert/strict'
import { discriminationTone, filterItems, flagCounts, flagView, formatComputedAt, formatDifficulty, formatIndex, formatPct, masteryNote, masteryView,
  visibleFlags } from '../src/services/itemAnalysis.js'

test('T22: number formatting (Vietnamese decimals, missing → dash)', () => {
  assert.equal(formatIndex(0.5), '0,50')
  assert.equal(formatIndex(-0.2), '-0,20')
  assert.equal(formatIndex(null), '—')
  assert.equal(formatIndex('x'), '—')
  assert.equal(formatPct(33.333), '33,3%')
  assert.equal(formatPct(100), '100%')
  assert.equal(formatPct(undefined), '—')
  assert.equal(formatDifficulty({ p: 0.5, pLow: 0.33, pHigh: 0.67 }), '0,50 (0,33–0,67)')
  assert.equal(formatDifficulty(null), '—')
})

test('T22: discrimination tone and flags', () => {
  assert.equal(discriminationTone(-0.1), 'danger')
  assert.equal(discriminationTone(0.1), 'warning')
  assert.equal(discriminationTone(0.25, 0.3), 'warning')
  assert.equal(discriminationTone(0.4), 'success')
  assert.equal(discriminationTone(null), 'default')
  assert.equal(flagView('suspectKey').label, 'Có thể sai đáp án')
  assert.equal(flagView('unknown').label, 'unknown')
  assert.deepEqual(visibleFlags(['lowData', 'tooHard']), ['tooHard'])
  assert.deepEqual(visibleFlags(undefined), [])
})

test('T22: filters and counts', () => {
  const items = [
    { questionId: 1, flags: ['suspectKey', 'weakDiscrimination'] },
    { questionId: 2, flags: ['lowData'] },
    { questionId: 3, flags: [] },
    { questionId: 4, flags: ['tooEasy'] },
  ]
  assert.deepEqual(filterItems(items, 'all').map((x) => x.questionId), [1, 2, 3, 4])
  assert.deepEqual(filterItems(items, 'flagged').map((x) => x.questionId), [1, 4], 'low data alone is not a warning')
  assert.deepEqual(filterItems(items, 'suspectKey').map((x) => x.questionId), [1])
  assert.deepEqual(filterItems(null, 'flagged'), [])
  assert.deepEqual(flagCounts(items), { suspectKey: 1, weakDiscrimination: 1, lowData: 1, tooEasy: 1 })
})

test('T22: mastery bar view clamps and describes the interval', () => {
  const view = masteryView({ mean: 50, low: 33, high: 67, effectiveN: 30, level: 'needsImprovement', uncertain: false })
  assert.equal(view.low, 33); assert.equal(view.high, 67); assert.equal(view.width, 34); assert.equal(view.mean, 50)
  assert.equal(view.level.label, 'Cần cải thiện')
  assert.equal(view.text, '50% (khoảng 33%–67%)')
  assert.match(view.aria, /khoảng tin cậy 95% từ 33% đến 67%, Cần cải thiện$/)
  const odd = masteryView({ mean: 120, low: -5, high: 140, level: 'nope', uncertain: true })
  assert.equal(odd.low, 0); assert.equal(odd.high, 100); assert.equal(odd.mean, 100)
  assert.equal(odd.level.label, 'Chưa đủ dữ liệu')
  assert.match(odd.aria, /chưa chắc chắn$/)
  assert.equal(masteryView(null), null)
  assert.match(masteryNote({ halfLifeDays: 45 }), /45 ngày/)
  assert.match(masteryNote(undefined), /30 ngày/)
})

test('T22 review: computed time formatting', () => {
  assert.match(formatComputedAt('2026-12-04T07:05:00Z'), /\d{2}:\d{2}/)
  assert.match(formatComputedAt('2026-12-04T07:05:00Z'), /2026/)
  assert.equal(formatComputedAt(null), '—')
  assert.equal(formatComputedAt('not-a-date'), '—')
})
