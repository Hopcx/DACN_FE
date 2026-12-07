// To-be T25 — Nhật ký liêm chính + khóa phiên qua Chrome headless:
//   học viên: lịch "Phòng máy" → thông báo trước khi bắt đầu → làm bài (thẻ "Phòng máy"), dán nội dung (gửi lô sự kiện);
//             mất khóa phiên (tab khác) → màn hình "Bài thi đang mở ở thiết bị khác";
//   giảng viên: lớp → tab "Giám sát & liêm chính" → lượt "Cần xem" → Nhật ký → "Cho làm tiếp trên thiết bị mới";
//   học viên: mở lại bài làm tiếp được; admin: lọc "Cần xem" → Nhật ký; sửa lịch nháp → mức "Phòng máy" + khai báo dải mạng phòng.
// Runner: DACN_Project/tests/TaskToBeT25IntegrityFrontendSmoke.ps1 (fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_ADMIN_EMAIL, DACN_QA_TEACHER_EMAIL, DACN_QA_STUDENT_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE;
// tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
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
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const examName = `T25FE de ${tag}`
const className = `T25FE ${tag}`
const draftTitle = `T25FE sD ${tag}`

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t25-integrity-'))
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
  // T25: tab ẩn của antd vẫn nằm trong DOM — tìm dòng hiển thị có cả chữ và nút
  clickInRow(rowText, text) {
    return eventually(() => this.eval(`(() => {
      const rows = [...document.querySelectorAll('tr')].filter((node) => node.offsetParent && node.innerText.includes(${JSON.stringify(rowText)}))
      const el = rows.flatMap((row) => [...row.querySelectorAll('button')]).find((node) => node.innerText.trim() === ${JSON.stringify(text)} && !node.disabled)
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

  // ---- Học viên: thông báo trước khi bắt đầu → làm bài phòng máy, dán nội dung
  await page.login(studentEmail, '/student/')
  await page.go('/student/schedules')
  await page.waitText(examName, 'lịch phòng máy')
  await page.waitText('Phòng máy', 'thẻ phòng máy trên lịch')
  await page.click('button', 'Vào làm bài', 'body', true)
  await page.waitText('Trước khi bắt đầu', 'hộp thông báo')
  await page.waitText('chỉ giáo viên của lớp và quản trị viên', 'ai xem được nhật ký', '.ant-modal')
  await page.waitText('chỉ làm được trên thiết bị (trình duyệt) đã bắt đầu', 'quy định phòng máy', '.ant-modal')
  await page.shot('t25-notice')
  await page.click('.ant-modal button', 'Tôi đã hiểu, bắt đầu')
  const attemptId = await eventually(() => page.eval(`(location.pathname.match(/^\\/student\\/attempts\\/([0-9a-f-]{36})$/) || [])[1] || ''`), 'open attempt')
  await page.waitText('Phòng máy · chỉ thiết bị này', 'thẻ phòng máy trong bài')
  if (!await page.eval(`Boolean(localStorage.getItem('attempt-session:${attemptId}'))`)) throw new Error('session key not stored')
  await page.eval(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'abcdefg');
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); return true })()`)
  await eventually(() => page.eval(`JSON.parse(sessionStorage.getItem('attempt-integrity-pending:${attemptId}') || '[]').length === 0`), 'paste batch sent', 250)   // gửi lô mỗi 30 giây
  await page.noErrorAlert('attempt')
  pass('học viên: thông báo ghi nhận trước khi bắt đầu; bài phòng máy giữ khóa phiên; sự kiện dán được gửi')

  // ---- Mất khóa phiên (như mở ở trình duyệt khác) → màn hình khóa rõ ràng
  await page.eval(`localStorage.removeItem('attempt-session:${attemptId}'); sessionStorage.removeItem('attempt-session:${attemptId}'); true`)
  await page.call('Page.reload')
  await page.waitText('Bài thi đang mở ở thiết bị khác', 'màn hình khóa', '[data-testid="attempt-lock"]')
  await page.waitText('Cho làm tiếp trên thiết bị mới', 'hướng dẫn mở khóa', '[data-testid="attempt-lock"]')
  await page.shot('t25-locked')
  pass('học viên: thiếu khóa phiên → thông báo "đang mở ở thiết bị khác", không lộ nội dung bài')

  // ---- Giảng viên: tab giám sát → nhật ký → cho làm tiếp
  await page.login(teacherEmail, '/teacher/')
  await page.go('/teacher/classes')
  await page.clickInRow(className, 'Quản lý lớp')
  await page.clickTab('Giám sát & liêm chính')
  await page.waitText('Mở ở thiết bị/trình duyệt khác', 'cờ thiết bị khác', '.ant-tabs-tabpane-active .ant-table')
  await page.waitText('Có dán nội dung', 'cờ dán', '.ant-tabs-tabpane-active .ant-table')
  await page.shot('t25-teacher-tab')
  await page.clickInRow('T25FE seed', 'Nhật ký')
  await page.waitText('Nhật ký liêm chính', 'ngăn kéo nhật ký', '.ant-drawer')
  await page.waitText('7 ký tự', 'chi tiết dán (chỉ độ dài)', '.ant-drawer')
  await page.waitText('Thiết bị/tab khác', 'sự kiện thiết bị khác', '.ant-drawer')
  await page.click('.ant-drawer button', 'Cho làm tiếp trên thiết bị mới')
  await page.fill('.ant-modal textarea[aria-label="Lý do"]', 'Học viên đổi máy', 'HTMLTextAreaElement')
  await page.click('.ant-modal button', 'Xác nhận')
  await page.waitText('Đã cho làm tiếp', 'thông báo cho làm tiếp', '.ant-drawer')
  await page.noErrorAlert('rebind')
  await page.shot('t25-timeline')
  pass('giảng viên: tab "Giám sát & liêm chính" hiện lý do cần xem; nhật ký chỉ có độ dài dán; cho làm tiếp trên thiết bị mới')

  // ---- Học viên mở lại bài trên "thiết bị mới"
  await page.login(studentEmail, '/student/')
  await page.go(`/student/attempts/${attemptId}`)
  await page.waitText('Phòng máy · chỉ thiết bị này', 'làm tiếp sau khi mở khóa')
  if (await page.eval(`Boolean(document.querySelector('[data-testid="attempt-lock"]'))`)) throw new Error('still locked after rebind')
  if (!await page.eval(`Boolean(localStorage.getItem('attempt-session:${attemptId}'))`)) throw new Error('new session key not stored')
  pass('học viên: sau khi mở khóa, mở bài trên tab mới được cấp phiên mới')

  // ---- Admin: lọc "Cần xem" → nhật ký; lịch nháp → mức Phòng máy + dải mạng phòng
  await page.login(adminEmail, '/admin/')
  await page.go('/admin/attempts')
  await page.pick('Lọc cần xem', 'Chỉ lượt cần xem')
  await page.waitText('Cần xem', 'cột cần xem')
  await page.clickInRow(examName, 'Nhật ký')
  await page.waitText('Cho làm tiếp trên thiết bị mới', 'sự kiện mở khóa trong nhật ký', '.ant-drawer')
  await page.waitText('Học viên đổi máy', 'lý do mở khóa', '.ant-drawer')
  await page.shot('t25-admin-timeline')
  await page.eval(`document.querySelector('.ant-drawer-close')?.click(); true`)
  await page.go('/admin/schedules')
  await page.pick('Lọc theo bài thi', examName)
  await page.clickInRow(draftTitle, 'Sửa')
  await page.pick('Mức bảo mật', 'Phòng máy')
  await page.waitText('Phòng này chưa khai báo dải mạng', 'cảnh báo phòng máy chưa có dải mạng', '[data-testid="lab-network-warning"]')
  await page.click('.ant-modal button', 'Khai báo dải mạng của phòng')
  await page.waitText('Dải mạng phòng máy', 'hộp dải mạng')
  await page.fill('textarea[aria-label="Dải mạng được phép"]', '10.20.7.9/16', 'HTMLTextAreaElement')
  await page.click('.ant-modal button', 'Lưu dải mạng')
  // Review T25 #5: phòng còn lượt Phòng máy đang làm → hỏi xác nhận trước khi đổi; bấm "Vẫn lưu" nếu được hỏi
  await eventually(() => page.eval(`(() => {
    if (document.body.innerText.includes('Đã lưu: 10.20.0.0/16')) return true
    const ok = [...document.querySelectorAll('.ant-modal-confirm button')].find((b) => b.innerText.trim() === 'Vẫn lưu' && b.offsetParent)
    if (ok && document.body.innerText.includes('Phòng đang có bài thi Phòng máy')) ok.click()
    return false })()`), 'dải mạng đã chuẩn hóa (qua xác nhận nếu đang thi)')
  await page.shot('t25-room-networks')
  await page.click('.ant-modal button', 'Đóng')
  await eventually(() => page.eval(`![...document.querySelectorAll('.ant-modal-title')].some((x) => x.innerText.startsWith('Dải mạng phòng máy') && x.offsetParent)`), 'networks modal closed')
  await eventually(() => page.eval(`(() => { const modal = [...document.querySelectorAll('.ant-modal')].find((m) => m.offsetParent && m.innerText.includes('Sửa lịch thi'))
    const button = modal?.querySelector('.ant-modal-footer .ant-btn-primary'); if (!button) return false; button.click(); return true })()`), 'save schedule')
  await page.waitText('Đã cập nhật lịch thi', 'lưu lịch')
  await page.waitText('Phòng máy', 'thẻ phòng máy trong danh sách lịch')
  await page.noErrorAlert('schedules')
  pass('admin: lọc "Cần xem" + nhật ký; lịch nháp chuyển mức Phòng máy; dải mạng phòng chuẩn hóa')
  console.log(`T25_INTEGRITY_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag};ATTEMPT=${attemptId}`)
} catch (error) {
  console.error(`T25_INTEGRITY_BROWSER_SMOKE=FAIL: ${error.message}`)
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
