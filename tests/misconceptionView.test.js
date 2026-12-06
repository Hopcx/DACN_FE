import test from 'node:test'
import assert from 'node:assert/strict'
import { DESCRIPTION_MAX, hintsFromCheck, hintsFromOptions, hintText, linkChanges, linkPayload, linkValues, misconceptionBody,
  misconceptionErrorMessage, misconceptionOptions, NAME_MAX, rateText, statusLabel, studentSummary, validateMisconception } from '../src/services/misconceptionView.js'

const error = (status, data) => ({ response: { status, data } })

test('hints from review options and from a check result', () => {
  const options = [{ id: 'a', misconception: { id: 1, name: 'Nhầm dấu', description: 'Đổi dấu' } }, { id: 'b' }, { id: 'c', misconception: null }]
  assert.deepEqual(hintsFromOptions(options), { a: { id: 1, name: 'Nhầm dấu', description: 'Đổi dấu' } })
  assert.deepEqual(hintsFromOptions(undefined), {})
  assert.deepEqual(hintsFromCheck({ misconceptions: [{ optionId: 'x', id: 2, name: 'N', description: null }] }), { x: { id: 2, name: 'N', description: null } })
  assert.deepEqual(hintsFromCheck(null), {})
  assert.deepEqual(hintsFromCheck({}), {})
})

test('hint text joins name and description', () => {
  assert.equal(hintText({ name: 'Nhầm dấu', description: ' Đổi dấu khi chuyển vế ' }), 'Nhầm dấu — Đổi dấu khi chuyển vế')
  assert.equal(hintText({ name: 'Nhầm dấu', description: '  ' }), 'Nhầm dấu')
  assert.equal(hintText(null), '')
})

test('catalog form validation and body', () => {
  assert.equal(validateMisconception({ name: '   ' }), 'Nhập tên hiểu sai.')
  assert.equal(validateMisconception({ name: 'x'.repeat(NAME_MAX + 1) }), `Tên tối đa ${NAME_MAX} ký tự.`)
  assert.equal(validateMisconception({ name: 'ok', description: 'y'.repeat(DESCRIPTION_MAX + 1) }), `Mô tả tối đa ${DESCRIPTION_MAX} ký tự.`)
  assert.equal(validateMisconception({ name: '  Nhầm   dấu ' }), null)
  assert.deepEqual(misconceptionBody({ subjectId: 3, name: '  Nhầm   dấu ', description: '  ', chapterId: '' }),
    { subjectId: 3, chapterId: null, name: 'Nhầm dấu', description: null })
  assert.deepEqual(misconceptionBody({ subjectId: 3, name: 'A', description: ' d ', chapterId: 7, status: 0 }),
    { subjectId: 3, chapterId: 7, name: 'A', description: 'd', status: 0 })
})

test('answer links: values, payload and change count only use linkable options', () => {
  const options = [
    { answerId: 1, linkable: false, isCorrect: true, misconceptionId: null },
    { answerId: 2, linkable: true, misconceptionId: 5 },
    { answerId: 3, linkable: true, misconceptionId: null },
  ]
  const values = linkValues(options)
  assert.deepEqual(values, { 2: 5, 3: null })
  assert.equal(linkChanges(options, values), 0)
  const next = { ...values, 2: null, 3: 6, 1: 9 }
  assert.equal(linkChanges(options, next), 2)
  assert.deepEqual(linkPayload(options, next), { links: [{ answerId: 3, misconceptionId: 6 }] })
  assert.deepEqual(linkPayload(options, { 2: '5' }), { links: [{ answerId: 2, misconceptionId: 5 }] })
})

test('select options keep the currently linked (paused/hidden) misconception', () => {
  const list = [{ id: 1, name: 'Bê', status: 1 }, { id: 2, name: 'An', status: 0 }, { id: 3, name: 'Cũ', status: 255 }]
  const options = [{ answerId: 9, misconceptionId: 3, misconceptionName: 'Cũ', misconceptionStatus: 255 },
    { answerId: 10, misconceptionId: 4, misconceptionName: 'Khác', misconceptionStatus: 0 }]
  assert.deepEqual(misconceptionOptions(list, options), [
    { value: 1, label: 'Bê' }, { value: 3, label: 'Cũ (Đã ẩn)' }, { value: 4, label: 'Khác (Tạm ngừng)' },
  ])
  assert.deepEqual(misconceptionOptions(list, []), [{ value: 1, label: 'Bê' }])
})

test('class view helpers', () => {
  assert.equal(rateText({ studentCount: 1, exposedStudents: 3, rate: 33.3 }), '1/3 học viên (33,3%)')
  assert.equal(rateText(null), '—')
  const students = [1, 2, 3].map((i) => ({ fullName: `HV ${i}`, userName: `u${i}`, picks: i }))
  assert.equal(studentSummary(students, 2), 'HV 1 (u1); HV 2 (u2) · 2 lần và 1 học viên khác')
  assert.equal(studentSummary([], 2), '')
  assert.equal(statusLabel(1), 'Đang dùng')
  assert.equal(statusLabel(9), '#9')
})

test('error messages map codes and fall back to API text', () => {
  assert.equal(misconceptionErrorMessage(error(404, { message: 'MISCONCEPTION_NOT_FOUND' })), 'Hiểu sai không còn dùng được.')
  assert.equal(misconceptionErrorMessage(error(409, { message: 'PRACTICE_TOO_MANY_OPEN' })).startsWith('Bạn đang có 3 phiên'), true)
  assert.equal(misconceptionErrorMessage(error(400, { message: 'Tên hiểu sai phải có từ 1 đến 200 ký tự.' })), 'Tên hiểu sai phải có từ 1 đến 200 ký tự.')
})

test('review T24 #2: hidden status (255) is never sent, so editing a hidden item keeps it hidden', () => {
  assert.deepEqual(misconceptionBody({ subjectId: 3, name: 'A', status: 255 }), { subjectId: 3, chapterId: null, name: 'A', description: null })
  assert.equal(misconceptionBody({ subjectId: 3, name: 'A', status: 1 }).status, 1)
})
