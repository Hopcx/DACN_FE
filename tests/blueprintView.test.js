import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aiOriginView, auditVerdict, blueprintErrorMessage, blueprintPayload, blueprintProblem, cellHint, cellKey, cellsFromCounts, codesProblem,
  countsFromCells, countsTotal, draftErrorMessage, draftPayload, draftRequestProblem, draftResultText, formatP, formatRate, matchesCell,
  planSpread, shortageText, swapChoices, swapQuestion, variantOverlaps, variantsPayload, variantStats, warningText } from '../src/services/blueprintView.js'
import { filterItems, flagView } from '../src/services/itemAnalysis.js'

const apiError = (message, status = 400) => ({ response: { status, data: { message } } })

test('khóa ô và chuyển đổi ma trận ↔ danh sách ô', () => {
  assert.equal(cellKey(null, 2), 'any:2')
  assert.equal(cellKey(5, 1), '5:1')
  const counts = countsFromCells([{ chapterId: null, questionLevelId: 1, count: 2 }, { chapterId: 7, questionLevelId: 2, count: 3 },
    { chapterId: 3, questionLevelId: 1, count: 0 }])
  assert.deepEqual(counts, { 'any:1': 2, '7:2': 3 })
  assert.equal(countsTotal(counts), 5)
  // chương có tên trước, "mọi chương" sau; ô 0 câu bị bỏ
  assert.deepEqual(cellsFromCounts({ 'any:1': 2, '7:2': 3, '3:1': 0, '3:2': 1 }), [
    { chapterId: 3, questionLevelId: 2, count: 1 }, { chapterId: 7, questionLevelId: 2, count: 3 }, { chapterId: null, questionLevelId: 1, count: 2 }])
})

test('kiểm tra ma trận trước khi lưu', () => {
  assert.equal(blueprintProblem({}, 6), 'Ma trận chưa có câu nào.')
  assert.match(blueprintProblem({ '1:1': 4 }, 6), /Tổng ma trận 4 câu, bài thi cần đúng 6 câu/)
  assert.match(blueprintProblem({ '1:1': 6 }, 6, { variantCount: 11 }), /Số mã đề từ 1 đến 10/)
  assert.match(blueprintProblem({ '1:1': 6 }, 6, { targetP: 1.2 }), /p mục tiêu/)
  assert.match(blueprintProblem({ '1:1': 6 }, 6, { maxOverlapPercent: 120 }), /% trùng/)
  assert.equal(blueprintProblem({ '1:1': 4, 'any:2': 2 }, 6, { variantCount: 3, targetP: 0.6 }), null)
  assert.deepEqual(blueprintPayload({ '1:1': 6 }, { targetP: '', exposureDays: undefined, variantCount: 2, allowExposed: 1 }),
    { cells: [{ chapterId: 1, questionLevelId: 1, count: 6 }], targetP: null, exposureDays: 365, allowExposed: true, variantCount: 2, maxOverlapPercent: null })
})

test('chú thích ô, định dạng p, cảnh báo, ô thiếu', () => {
  assert.equal(cellHint(null), 'còn 0')
  assert.equal(cellHint({ available: 6, exposed: 2, meanP: 0.5 }), 'còn 6 · lộ 2 · p 0,50')
  assert.equal(cellHint({ available: 3, exposed: 0, meanP: null }), 'còn 3')
  assert.equal(formatP(null), '—')
  assert.match(warningText('P_SPREAD'), /0,03/)
  assert.equal(warningText('OTHER'), 'OTHER')
  assert.equal(shortageText({ chapterName: null, levelName: 'Khó', questionLevelId: 3, available: 1, needed: 4 }), 'Mọi chương / Khó: còn 1/4 câu')
})

test('lỗi ma trận: hiện phần diễn giải sau mã', () => {
  assert.equal(blueprintErrorMessage(apiError('BLUEPRINT_TOTAL: tổng các ô (4) khác số câu (6).')), 'Tổng các ô (4) khác số câu (6).')
  assert.equal(blueprintErrorMessage(apiError('BLUEPRINT_LOCKED', 409)), 'Bài thi đã công khai; không sửa ma trận.')
})

const candidates = [
  { id: 1, chapterId: 10, levelId: 1, groupId: null, p: 0.8, hasData: true, exposed: false },
  { id: 2, chapterId: 10, levelId: 1, groupId: null, p: 0.4, hasData: false, exposed: false },
  { id: 3, chapterId: 10, levelId: 1, groupId: null, p: 0.75, hasData: true, exposed: true },
  { id: 4, chapterId: 11, levelId: 1, groupId: null, p: 0.7, hasData: true, exposed: false },
  { id: 5, chapterId: 10, levelId: 1, groupId: 9, p: 0.5, hasData: true, exposed: false },
  { id: 6, chapterId: 10, levelId: 2, groupId: null, p: 0.3, hasData: true, exposed: false },
]

test('khớp ô và chỉ số mã đề', () => {
  assert.equal(matchesCell(candidates[3], { chapterId: null, questionLevelId: 1 }), true)
  assert.equal(matchesCell(candidates[3], { chapterId: 10, questionLevelId: 1 }), false)
  assert.equal(matchesCell(candidates[5], { chapterId: 10, questionLevelId: 1 }), false)
  const byId = new Map(candidates.map((c) => [c.id, c]))
  assert.deepEqual(variantStats([1, 2, 3], byId), { meanP: 0.65, dataShare: 0.667, exposedIds: [3] })
  assert.deepEqual(variantStats([], byId), { meanP: null, dataShare: null, exposedIds: [] })
  assert.equal(planSpread([{ meanP: 0.6 }, { meanP: 0.62 }, { meanP: 0.585 }]), 0.035)
})

test('đổi câu lẻ trong ô: chỉ câu lẻ cùng ô chưa dùng, ưu tiên chưa lộ rồi p gần', () => {
  const variant = { index: 0, questionIds: [1, 6], cells: [[1], [6]], meanP: 0.55 }
  const cell = { chapterId: 10, questionLevelId: 1 }
  assert.deepEqual(swapChoices(variant, cell, 1, candidates).map((c) => c.id), [2, 3])   // 4 khác chương, 5 thuộc đoạn
  assert.deepEqual(swapChoices(variant, { chapterId: null, questionLevelId: 1 }, 1, candidates).map((c) => c.id), [4, 2, 3])
  assert.deepEqual(swapChoices(variant, cell, 5, candidates), [])   // câu thuộc đoạn không đổi tay
  const next = swapQuestion(variant, 0, 1, 2, candidates)
  assert.deepEqual(next.questionIds, [2, 6])
  assert.deepEqual(next.cells, [[2], [6]])
  assert.equal(next.meanP, 0.35)
  assert.equal(next.edited, true)
  assert.deepEqual(variant.questionIds, [1, 6])   // không sửa đối tượng cũ
})

test('mã đề: kiểm tra và body tạo', () => {
  assert.equal(codesProblem(['MD01', ' ']), 'Nhập mã cho mọi mã đề.')
  assert.equal(codesProblem(['MD01', 'md01']), 'Mã đề bị trùng.')
  assert.equal(codesProblem(['MD01', 'MD02'], ['md02']), 'Mã đề MD02 đã có trong bài thi.')
  assert.match(codesProblem(['x'.repeat(51)]), /50 ký tự/)
  assert.equal(codesProblem(['MD01', 'MD02'], ['A']), null)
  assert.deepEqual(variantsPayload([{ suggestedCode: 'MD01', questionIds: [1, 2] }, { suggestedCode: 'MD02', questionIds: [3, 4] }], [' A1 ', undefined]),
    { variants: [{ code: 'A1', questionIds: [1, 2] }, { code: 'MD02', questionIds: [3, 4] }] })
})

test('nháp câu AI: kiểm tra form, body, kết quả, lỗi', () => {
  assert.equal(draftRequestProblem({ questionTypeId: 2, count: 1 }), 'Chọn mức độ.')
  assert.match(draftRequestProblem({ questionLevelId: 1, questionTypeId: 4, count: 1 }), /Đúng\/Sai/)
  assert.match(draftRequestProblem({ questionLevelId: 1, questionTypeId: 2, count: 6 }), /1–5/)
  assert.match(draftRequestProblem({ questionLevelId: 1, questionTypeId: 2, count: 2, note: 'a'.repeat(2001) }), /2000/)
  assert.equal(draftRequestProblem({ questionLevelId: 1, questionTypeId: 1, count: 5 }), null)
  assert.deepEqual(draftPayload({ questionLevelId: 2, questionTypeId: 3, count: 2, note: '  ' }),
    { chapterId: null, questionLevelId: 2, questionTypeId: 3, count: 2, note: null })
  assert.equal(draftResultText({ created: [{}, {}], droppedDuplicates: 1, droppedInvalid: 0 }),
    'Đã tạo 2 câu nháp (chưa dùng được cho tới khi duyệt) · bỏ 1 câu trùng với ngân hàng')
  assert.equal(draftResultText({ created: [], droppedDuplicates: 2 }), 'Không tạo được câu mới · bỏ 2 câu trùng với ngân hàng')
  assert.match(draftErrorMessage(apiError('AI_REFUSED', 422)), /từ chối soạn câu/)
  assert.match(draftErrorMessage(apiError('AI_DRAFT_NOT_APPROVED: câu do AI soạn chưa được duyệt')), /Câu AI chờ duyệt/)
  assert.equal(aiOriginView('aiDraft').label, 'AI – chưa duyệt')
  assert.equal(aiOriginView('ai').label, 'AI')
  assert.equal(aiOriginView(null), null)
})

test('hậu kiểm: tỉ lệ và kết luận', () => {
  assert.equal(formatRate(null), '—')
  assert.equal(formatRate(0.125), '13%')
  assert.equal(auditVerdict({ aiWithData: 0 }), 'Chưa có câu AI nào đủ lượt thi để so sánh.')
  assert.match(auditVerdict({ aiWithData: 3, aiFlagRate: 0.5, humanFlagRate: 0.2 }), /50%.*20%.*cao hơn rõ/)
  assert.match(auditVerdict({ aiWithData: 3, aiFlagRate: 0.2, humanFlagRate: 0.22 }), /tương đương/)
  assert.match(auditVerdict({ aiWithData: 3, aiFlagRate: 0.2, humanFlagRate: null }), /chưa có câu giảng viên/)
})

test('chất lượng câu: lọc câu AI và nhãn cờ aiReview', () => {
  const items = [{ questionId: 1, aiOrigin: true, flags: ['aiReview', 'tooEasy'] }, { questionId: 2, aiOrigin: false, flags: [] }]
  assert.deepEqual(filterItems(items, 'ai').map((x) => x.questionId), [1])
  assert.equal(flagView('aiReview').label, 'Câu AI cần xem lại')
})

test('variantOverlaps recomputes shared questions after manual swaps (review N2)', () => {
  const variants = [{ questionIds: [1, 2, 3, 4] }, { questionIds: [3, 4, 5, 6] }, { questionIds: [7, 8, 9, 10] }]
  assert.deepEqual(variantOverlaps(variants), [
    { a: 0, b: 1, shared: 2, percent: 50 }, { a: 0, b: 2, shared: 0, percent: 0 }, { a: 1, b: 2, shared: 0, percent: 0 },
  ])
  assert.deepEqual(variantOverlaps([]), [])
})

test('draftErrorMessage maps discarded / subject-locked AI drafts (review R1, N4)', () => {
  const fail = (message) => ({ response: { data: { message } } })
  assert.match(draftErrorMessage(fail('AI_DRAFT_DISCARDED: x')), /đã bị bỏ/)
  assert.match(draftErrorMessage(fail('AI_DRAFT_SUBJECT_LOCKED: x')), /không được đổi môn/)
})
