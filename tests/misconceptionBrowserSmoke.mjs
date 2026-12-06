// To-be T24 — Hiểu sai theo phương án qua Chrome headless:
//   admin: ngân hàng câu → nút "Hiểu sai theo phương án" của q1 → modal thấy liên kết sẵn có, tạo nhanh hiểu sai mới và gắn cho D3, lưu;
//          "Danh mục hiểu sai" → chọn môn → thấy 3 hiểu sai;
//   giảng viên: lớp → tab "Hiểu sai thường gặp" (tóm tắt, tỉ lệ, mở dòng xem học viên);
//   học viên: xem lại bài → gợi ý dưới phương án sai đã chọn; Sổ lỗi sai → "Gợi ý: Hiểu sai khái niệm", dùng gợi ý rồi lưu;
//             Phân tích → "Hiểu sai của bạn" → "Luyện các câu này" → kiểm tra phương án D1 → gợi ý hiểu sai.
// Runner: DACN_Project/tests/TaskToBeT24MisconceptionFrontendSmoke.ps1 (tạo fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_ADMIN_EMAIL, DACN_QA_TEACHER_EMAIL, DACN_QA_STUDENT_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE,
// DACN_QA_Q1, DACN_QA_ATTEMPT; tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const env = (name) => { const value = process.env[name]; if (!value) throw new Error(`Missing ${name}`); return value }
const adminEmail = env('DACN_QA_ADMIN_EMAIL')
const teacherEmail = env('DACN_QA_TEACHER_EMAIL')
const studentEmail = env('DACN_QA_STUDENT_EMAIL')
const password = env('DACN_QA_PASSWORD')
const tag = env('DACN_QA_TAG')
const q1 = env('DACN_QA_Q1')
const attemptId = env('DACN_QA_ATTEMPT')
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const subjectName = `T24 FE mon ${tag}`
const className = `T24 FE ${tag}`
const nameA = `Hieu sai A ${tag}`
const nameB = `Hieu sai B ${tag}`
const quickName = `Hieu sai FE ${tag}`

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t24-misconception-'))
const port = 9300 + Math.floor(Math.random() * 1000)
const chromePath = process.env.DACN_CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--ignore-certificate-errors',
  '--remote-allow-origins=*', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1366,900', 'about:blank'], { stdio: 'ignore' })
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function eventually(fn, label, tries = 100) {
  let last
  for (let i = 0; i < tries; i += 1) {
    try { const value = await fn(); if (value) return value } catch (error) { last = error }
    await pause(200)
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`)
}

class Page {
  nextId = 1
  pending = new Map()
  constructor(url) {
    this.socket = new WebSocket(url)
    this.socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data)
      const waiter = this.pending.get(message.id)
      if (!waiter) return
      this.pending.delete(message.id)
      if (message.error) waiter.reject(new Error(message.error.message)); else waiter.resolve(message.result)
    })
  }
  ready() { return new Promise((resolve, reject) => { this.socket.addEventListener('open', resolve, { once: true }); this.socket.addEventListener('error', reject, { once: true }) }) }
  call(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })) })
  }
  async eval(expression) {
    const answer = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (answer.exceptionDetails) throw new Error(`eval failed: ${answer.exceptionDetails.exception?.description || expression.slice(0, 80)}`)
    return answer.result.value
  }
  async go(route) {
    await this.call('Page.navigate', { url: `${origin}${route}` })
    const pathOnly = route.split('?')[0]
    await eventually(() => this.eval(`location.pathname === ${JSON.stringify(pathOnly)} && document.readyState === 'complete'`), `navigate ${route}`)
  }
  text(scope = 'body') { return this.eval(`document.querySelector(${JSON.stringify(scope)})?.innerText || ''`) }
  waitText(text, label = text, scope = 'body') {
    const needle = text.toLocaleLowerCase('vi')
    return eventually(async () => (await this.text(scope)).toLocaleLowerCase('vi').includes(needle), `text "${label}"`)
  }
  fill(selector, value, proto = 'HTMLInputElement') {
    return eventually(() => this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false
      Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(String(value))})
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true })()`), `fill ${selector}`)
  }
  // Bấm phần tử khớp selector có chữ đúng bằng `text` (hoặc bắt đầu bằng, khi prefix = true)
  click(selector, text, scope = 'body', prefix = false) {
    return eventually(() => this.eval(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)}); if (!root) return false
      const want = ${JSON.stringify(text)}
      const el = [...root.querySelectorAll(${JSON.stringify(selector)})].find((node) => {
        const t = node.innerText.trim(); return (${prefix} ? t.startsWith(want) : t === want) && !node.disabled })
      if (!el) return false; el.click(); return true })()`), `click "${text}"`)
  }
  clickSel(selector) {
    return eventually(() => this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el || el.disabled) return false; el.click(); return true })()`), `click ${selector}`)
  }
  clickInRow(rowText, text) {
    return eventually(() => this.eval(`(() => {
      const row = [...document.querySelectorAll('tr')].find((node) => node.innerText.includes(${JSON.stringify(rowText)})); if (!row) return false
      const el = [...row.querySelectorAll('button')].find((node) => node.innerText.trim() === ${JSON.stringify(text)} && !node.disabled)
      if (!el) return false; el.click(); return true })()`), `click "${text}" in row ${rowText}`)
  }
  clickTab(text) {
    return eventually(() => this.eval(`(() => {
      const el = [...document.querySelectorAll('[role=tab]')].find((node) => node.innerText.trim() === ${JSON.stringify(text)})
      if (!el) return false; el.click(); return true })()`), `tab ${text}`)
  }
  menu(text) {
    return eventually(() => this.eval(`(() => { const el = [...document.querySelectorAll('a')].find((a) => a.innerText.trim().toLocaleLowerCase('vi') === ${JSON.stringify(text.toLocaleLowerCase('vi'))})
      if (!el) return false; el.click(); return true })()`), `menu ${text}`)
  }
  // antd Select: mở bằng mousedown trên ô có aria-label, chọn tùy chọn chứa `optionText` trong dropdown của chính ô đó
  async pick(ariaLabel, optionText) {
    const input = `[aria-label=${JSON.stringify(ariaLabel)}]`
    await eventually(() => this.eval(`(() => {
      const box = document.querySelector(${JSON.stringify(input)})?.closest('.ant-select'); if (!box) return false
      const target = box.querySelector('.ant-select-selector, .ant-select-content') || box
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true })()`), `open select ${ariaLabel}`)
    await eventually(() => this.eval(`(() => {
      const listId = document.querySelector(${JSON.stringify(input)})?.getAttribute('aria-controls')
      const dropdown = listId && document.getElementById(listId)?.closest('.ant-select-dropdown'); if (!dropdown) return false
      const opt = [...dropdown.querySelectorAll('.ant-select-item-option')].find((o) => o.innerText.includes(${JSON.stringify(optionText)}))
      if (!opt) return false; opt.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true })()`), `pick ${optionText}`)
    await eventually(() => this.eval(`(document.querySelector(${JSON.stringify(input)})?.closest('.ant-select')?.innerText || '').includes(${JSON.stringify(optionText)})`),
      `picked ${optionText}`)
  }
  async login(email, prefix) {
    await this.call('Network.clearBrowserCookies')
    await this.go('/auth/login')
    await this.eval('localStorage.clear(); sessionStorage.clear(); true')
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await this.go('/auth/login')
      await this.fill('input.auth-input[type=text]', email)
      await this.fill('input.auth-input[type=password]', password)
      await this.eval(`document.querySelector('button.auth-submit').click()`)
      const outcome = await eventually(() => this.eval(`location.pathname.startsWith(${JSON.stringify(prefix)}) ? 'ok'
        : document.body.innerText.includes('quá nhanh') ? 'limited' : ''`), 'login landing')
      if (outcome === 'ok') return
      await pause(15000)
    }
    throw new Error('login rate limited')
  }
  async shot(name) {
    if (!process.env.DACN_QA_SHOT_DIR) return
    const { data } = await this.call('Page.captureScreenshot', { format: 'png' })
    await writeFile(path.join(process.env.DACN_QA_SHOT_DIR, `${name}.png`), Buffer.from(data, 'base64'))
  }
  async noErrorAlert(label) {
    const errors = await this.eval(`[...document.querySelectorAll('.ant-alert-error')].map((x) => x.innerText.trim()).filter(Boolean)`)
    if (errors.length) throw new Error(`${label}: error alert ${errors.join(' | ')}`)
  }
}

const results = []
const pass = (step) => { results.push(step); console.log(`  PASS ${step}`) }
let page
try {
  const target = await eventually(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
    return response.ok ? response.json() : null
  }, 'Chrome endpoint')
  page = new Page(target.webSocketDebuggerUrl)
  await page.ready(); await page.call('Runtime.enable'); await page.call('Page.enable'); await page.call('Network.enable')

  // ---- Admin: modal hiểu sai theo phương án từ ngân hàng câu
  await page.login(adminEmail, '/admin/')
  await page.go('/admin/questions')
  await page.fill('input[aria-label="Tìm câu hỏi"]', `T24 FE ${tag} cau q1`)
  await page.eval(`document.querySelector('input[aria-label="Tìm câu hỏi"]').focus(); true`)
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await page.clickSel(`[aria-label="Hiểu sai theo phương án câu ${q1}"]`)
  await page.waitText('Đáp án đúng', 'đáp án đúng trong modal', '[data-testid="answer-misconceptions"]')
  await page.waitText(nameA, 'liên kết D1 sẵn có', '[data-testid="answer-misconceptions"]')
  await page.waitText(nameB, 'liên kết D2 sẵn có', '[data-testid="answer-misconceptions"]')
  await page.waitText('Câu đã dùng trong đề', 'ghi chú câu đã dùng', '.ant-modal')
  const correctSelects = await page.eval(`document.querySelectorAll('[data-testid="answer-misconceptions"] .answer-misconceptions__row').length`)
  if (correctSelects !== 4) throw new Error(`Cần 4 phương án, có ${correctSelects}`)
  if (await page.eval(`!!document.querySelector('[aria-label="Hiểu sai của phương án A"]')`)) throw new Error('Đáp án đúng không được có ô chọn hiểu sai')
  await page.fill('input[aria-label="Tên hiểu sai mới"]', quickName)
  await page.click('.ant-modal button', 'Thêm')
  await eventually(() => page.eval(`document.querySelector('input[aria-label="Tên hiểu sai mới"]')?.value === ''`), 'quick create done')
  await page.pick('Hiểu sai của phương án D', quickName)
  await page.click('.ant-modal button', 'Lưu (1 thay đổi)')
  await eventually(() => page.eval(`!document.querySelector('[data-testid="answer-misconceptions"]') || !document.querySelector('.ant-modal-wrap:not([style*="display: none"]) [data-testid="answer-misconceptions"]')`), 'modal closed')
  await page.noErrorAlert('answer misconceptions')
  await page.shot('t24-answer-misconceptions')
  pass('admin: modal hiểu sai theo phương án (liên kết sẵn có, đáp án đúng không gắn, tạo nhanh + gắn D, lưu)')

  await page.go('/admin/misconceptions')
  await page.pick('Môn học', subjectName)
  await page.waitText(quickName, 'hiểu sai tạo nhanh trong danh mục', '.ant-table')
  await page.waitText(nameA, 'hiểu sai A', '.ant-table')
  await page.waitText(`T24 FE C1 ${tag}`, 'chương của A', '.ant-table')
  const catalogRows = await page.eval(`document.querySelectorAll('.ant-table-tbody tr.ant-table-row').length`)
  if (catalogRows !== 3) throw new Error(`Danh mục cần 3 dòng, có ${catalogRows}`)
  await page.noErrorAlert('catalog')
  pass('admin: Danh mục hiểu sai theo môn có 3 dòng, chương')

  // ---- Giảng viên: tab Hiểu sai thường gặp
  await page.login(teacherEmail, '/teacher/')
  await page.go('/teacher/classes')
  await page.clickInRow(className, 'Quản lý lớp')
  await page.waitText(`Lớp ${className}`)
  await page.clickTab('Hiểu sai thường gặp')
  await eventually(() => page.eval(`!!document.querySelector('[data-testid="class-misconceptions-summary"]')`), 'misconception summary')
  // seed (bài thật) + s1 chọn D1 → A: 2/3; s2 chọn D2 → B: 1/3
  const rowA = await eventually(() => page.eval(`(() => { const r = [...document.querySelectorAll('.class-misconceptions tr.ant-table-row')]
    .find((x) => x.innerText.includes(${JSON.stringify(nameA)})); return r ? r.innerText.replace(/\\s+/g, ' ').trim() : '' })()`), 'row A')
  if (!rowA.includes('2/3 học viên (66,7%)')) throw new Error(`Dòng A lệch: ${rowA}`)
  const firstRow = await page.eval(`document.querySelector('.class-misconceptions tr.ant-table-row')?.innerText || ''`)
  if (!firstRow.includes(nameA)) throw new Error(`A phải đứng đầu: ${firstRow}`)
  await eventually(() => page.eval(`(() => { const r = [...document.querySelectorAll('.class-misconceptions tr.ant-table-row')].find((x) => x.innerText.includes(${JSON.stringify(nameA)}))
    const b = r?.querySelector('.ant-table-row-expand-icon'); if (!b) return false; b.click(); return true })()`), 'expand A')
  await page.waitText('T24FE s1', 'học viên mắc', '[data-testid="class-misconception-students"]')
  await page.waitText(`D1-${tag}`, 'phương án liên quan', '.class-misconceptions')
  await page.noErrorAlert('class misconceptions')
  await page.shot('t24-class-misconceptions')
  pass('giảng viên: tab Hiểu sai thường gặp — A 2/3 (66,7%) đứng đầu, mở dòng thấy học viên + phương án')

  // ---- Học viên
  await page.login(studentEmail, '/student/')
  await page.go(`/student/attempts/${attemptId}?review=1`)
  const hint = await eventually(() => page.eval(`[...document.querySelectorAll('[data-testid="misconception-hint"]')].map((x) => x.innerText).join(' | ')`), 'review hint')
  if (!hint.includes(nameA) || !hint.includes(`Cach sua A ${tag}`)) throw new Error(`Gợi ý xem lại lệch: ${hint}`)
  await page.noErrorAlert('attempt review')
  await page.shot('t24-attempt-review')
  pass('học viên: xem lại bài có "Có thể bạn đang hiểu sai" + cách sửa')

  await page.menu('Sổ lỗi sai')
  await eventually(() => page.eval(`location.pathname === '/student/notebook'`), 'open notebook')
  const row = await eventually(() => page.eval(`(() => { const r = [...document.querySelectorAll('.notebook-table tr.ant-table-row')]
    .find((x) => x.innerText.includes(${JSON.stringify(`T24 FE ${tag} cau q1`)})); return r ? r.innerText.replace(/\\s+/g, ' ') : '' })()`), 'notebook q1')
  if (!row.includes('Gợi ý:') || !row.includes(`Hiểu sai: ${nameA}`)) throw new Error(`Dòng sổ lệch: ${row}`)
  await eventually(() => page.eval(`(() => { const r = [...document.querySelectorAll('.notebook-table tr.ant-table-row')].find((x) => x.innerText.includes(${JSON.stringify(`T24 FE ${tag} cau q1`)}))
    if (!r) return false; r.click(); return true })()`), 'expand q1')
  await page.waitText(nameA, 'hiểu sai trong chi tiết', '[data-testid="notebook-misconception"]')
  await page.clickSel('[data-testid="use-suggested-reason"]')
  await page.click('.notebook-detail button', 'Lưu lý do & ghi chú')
  await page.waitText('Đã lưu.', 'đã lưu', '.notebook-detail')
  await page.noErrorAlert('notebook')
  pass('học viên: sổ lỗi có "Gợi ý" + tên hiểu sai; dùng gợi ý lý do rồi lưu')

  await page.go('/student/analysis')
  await page.waitText(nameA, 'Hiểu sai của bạn', '[data-testid="analysis-misconceptions"]')
  await page.shot('t24-analysis')
  await page.click('[data-testid="analysis-misconceptions"] button', 'Luyện các câu này')
  await eventually(() => page.eval(`/^\\/student\\/practice\\/[0-9a-f-]{36}$/.test(location.pathname)`), 'open misconception practice')
  await eventually(() => page.eval(`(() => { const el = [...document.querySelectorAll('.attempt-options label')].find((x) => x.innerText.includes(${JSON.stringify(`D1-${tag}`)}))
    if (!el) return false; el.click(); return true })()`), 'pick D1')
  await page.click('button', 'Kiểm tra câu này')
  await page.waitText(nameA, 'gợi ý khi kiểm tra', '[data-testid="misconception-hint"]')
  await page.noErrorAlert('practice')
  await page.shot('t24-practice-check')
  pass('học viên: "Luyện các câu này" mở phiên; kiểm tra phương án sai hiện gợi ý hiểu sai')
  console.log(`T24_MISCONCEPTION_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag}`)
} catch (error) {
  console.error(`T24_MISCONCEPTION_BROWSER_SMOKE=FAIL: ${error.message}`)
  try {
    const state = await page?.eval(`({ path: location.pathname, alerts: [...document.querySelectorAll('.ant-alert')].map((x) => x.innerText).join(' | '),
      text: document.body.innerText.slice(0, 800) })`)
    console.error(JSON.stringify(state))
  } catch { /* trang đã đóng */ }
  process.exitCode = 1
} finally {
  page?.socket.close()
  chrome.kill()
  await pause(500)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
