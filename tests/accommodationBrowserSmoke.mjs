// To-be T26 — Gia hạn thời gian theo học viên + cộng giờ + WCAG 2.2 AA (axe-core) qua Chrome headless:
//   giảng viên: lớp → Thành viên → "Gia hạn thời gian" +50%;
//   học viên: lịch hiện "(+15 phút gia hạn)" → làm bài: thẻ "Gia hạn +50%", đồng hồ role=timer, vùng aria-live, link "Bỏ qua tới câu hỏi",
//             chuyển câu → tiêu điểm về tiêu đề câu, aria-current trên bảng câu; axe không có lỗi serious/critical (lịch, bài thi, thi thử);
//   giảng viên: Giám sát → Nhật ký → "Cộng giờ" 10 phút (lý do) → học viên thấy "Giảng viên đã cộng thêm 10 phút".
// Runner: DACN_Project/tests/TaskToBeT26AccommodationFrontendSmoke.ps1 (fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_TEACHER_EMAIL, DACN_QA_STUDENT_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE;
// tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const env = (name) => { const value = process.env[name]; if (!value) throw new Error(`Missing ${name}`); return value }
const teacherEmail = env('DACN_QA_TEACHER_EMAIL')
const studentEmail = env('DACN_QA_STUDENT_EMAIL')
const password = env('DACN_QA_PASSWORD')
const tag = env('DACN_QA_TAG')
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const examName = `T26FE de ${tag}`
const className = `T26FE ${tag}`
const subjectName = `T26FE mon ${tag}`
const axeSource = await readFile(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t26-accommodation-'))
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
  choose(labelText) {
    return eventually(() => this.eval(`(() => {
      const label = [...document.querySelectorAll('label')].find((node) => node.innerText.trim() === ${JSON.stringify(labelText)})
      const input = label?.querySelector('input'); if (!input || input.disabled) return false; input.click(); return true })()`), `choose "${labelText}"`)
  }
  // Ô chọn antd (mở lại tới khi có tùy chọn; chọn tùy chọn bắt đầu bằng chữ)
  async select(ariaLabel, optionText) {
    await eventually(() => this.eval(`(() => {
      if (document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')) return true
      const select = document.querySelector('[aria-label=${JSON.stringify(ariaLabel)}]')?.closest('.ant-select'); if (!select) return false
      const target = select.querySelector('.ant-select-selector') || select.querySelector('.ant-select-content') || select.firstElementChild || select
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); return false })()`), `open ${ariaLabel}`, 40)
    await eventually(() => this.eval(`(() => {
      const option = [...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')]
        .find((node) => node.innerText.trim().startsWith(${JSON.stringify(optionText)})); if (!option) return false
      option.click(); return true })()`), `choose ${optionText}`)
  }
  // WCAG 2.2 AA: axe-core trên trang hiện tại; lỗi serious/critical → thất bại
  async axe(label) {
    await pause(800)   // chờ hiệu ứng chuyển màu của antd (nút vừa hết vô hiệu) để đo màu cuối
    if (!await this.eval(`typeof window.axe === 'object'`)) await this.eval(`${axeSource}\n;true`)
    const found = await this.eval(`axe.run(document, { runOnly: { type: 'tag', values: ${JSON.stringify(AXE_TAGS)} }, resultTypes: ['violations'] })
      .then((r) => r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 8).map((n) => { const d = n.any?.[0]?.data
          return n.target.join(' ') + (d && d.fgColor ? ' ' + d.fgColor + '/' + d.bgColor + '=' + d.contrastRatio : '') }) })))`)
    if (found.length) throw new Error(`axe ${label}: ${JSON.stringify(found)}`)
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

  // ---- Giảng viên: đặt gia hạn +50% cho học viên trong tab Thành viên
  await page.login(teacherEmail, '/teacher/')
  await page.go('/teacher/classes')
  await page.clickInRow(className, 'Quản lý lớp')
  await page.waitText('Gia hạn thời gian', 'cột gia hạn')
  await page.pick('Gia hạn thời gian cho T26FE seed', '+50%')
  await eventually(() => page.eval(`![...document.querySelectorAll('.ant-select-loading')].length`), 'saved accommodation')
  await page.noErrorAlert('accommodation')
  await page.shot('t26-teacher-members')
  pass('giảng viên: đặt gia hạn +50% cho học viên trong lớp')

  // ---- Học viên: lịch hiện phần gia hạn; axe trên danh sách lịch
  await page.login(studentEmail, '/student/')
  await page.go('/student/schedules')
  await page.waitText(examName, 'lịch thi')
  await page.waitText('(+15 phút gia hạn)', 'gia hạn trên lịch', '[data-testid="schedule-extra"]')
  if ((await page.eval(`document.documentElement.lang`)) !== 'vi') throw new Error('html lang is not vi')
  await page.axe('danh sách lịch thi')
  pass('học viên: lịch hiện "Thời lượng 30 phút (+15 phút gia hạn)"; html lang=vi; axe lịch thi sạch')

  // ---- Bài thi: thẻ gia hạn, đồng hồ, vùng thông báo, bỏ qua tới câu hỏi, tiêu điểm khi chuyển câu
  await page.click('button', 'Vào làm bài', 'body', true)
  await page.click('.ant-modal button', 'Tôi đã hiểu, bắt đầu')
  const attemptId = await eventually(() => page.eval(`(location.pathname.match(/^\\/student\\/attempts\\/([0-9a-f-]{36})$/) || [])[1] || ''`), 'open attempt')
  await page.waitText('Gia hạn +50%', 'thẻ gia hạn', '[data-testid="attempt-extra"]')
  const a11y = await page.eval(`({
    timer: document.querySelector('[role="timer"]')?.getAttribute('aria-live'),
    status: Boolean(document.querySelector('[role="status"][aria-live="polite"][data-testid="attempt-announce"]')),
    alert: Boolean(document.querySelector('[role="alert"][data-testid="attempt-timeup"]')),
    skip: document.querySelector('a.skip-link')?.innerText.trim(),
    current: document.querySelector('.palette-item[aria-current="step"]')?.innerText.trim() })`)
  if (a11y.timer !== 'off' || !a11y.status || !a11y.alert || a11y.skip !== 'Bỏ qua tới câu hỏi' || a11y.current !== '1')
    throw new Error(`a11y structure: ${JSON.stringify(a11y)}`)
  // Deadline = bắt đầu + 30 + 15 phút (lịch còn 60 phút) → đồng hồ > 44 phút
  const clock = await page.eval(`document.querySelector('[role="timer"]').innerText.trim()`)
  const [mm] = clock.split(':').map(Number)
  if (!(clock.split(':').length === 2 ? mm >= 44 : true)) throw new Error(`clock ${clock}`)
  await page.clickSel('a.skip-link')
  await eventually(() => page.eval(`document.activeElement?.classList.contains('attempt-question__heading')`), 'skip link focuses question')
  await page.clickSel('.palette-item[aria-label^="Câu 2"]')
  await eventually(() => page.eval(`document.activeElement?.classList.contains('attempt-question__heading') && document.activeElement.innerText.includes('2/2')`), 'focus after navigation')
  await eventually(() => page.eval(`document.querySelector('.palette-item[aria-current="step"]')?.innerText.trim() === '2'`), 'aria-current moves')
  // Thứ tự đáp án có thể bị xáo → chọn theo nội dung
  await eventually(() => page.eval(`(() => { const label = [...document.querySelectorAll('.attempt-question label')].find((n) => n.innerText.trim().endsWith('OK 2'))
    const input = label?.querySelector('input'); if (!input) return false; input.click(); return true })()`), 'choose OK 2')
  await page.axe('trang làm bài')
  await page.shot('t26-attempt')
  pass('bài thi: thẻ gia hạn, role=timer (không đọc từng giây), vùng aria-live/alert, bỏ qua tới câu hỏi, tiêu điểm + aria-current khi chuyển câu; axe sạch')

  // ---- Giảng viên: cộng giờ 10 phút từ nhật ký liêm chính
  await page.login(teacherEmail, '/teacher/')
  await page.go('/teacher/classes')
  await page.clickInRow(className, 'Quản lý lớp')
  await page.clickTab('Giám sát & liêm chính')
  await page.waitText('+50%', 'thẻ gia hạn trong giám sát', '.ant-tabs-tabpane-active .ant-table')
  await page.clickInRow('T26FE seed', 'Nhật ký')
  await page.waitText('Gia hạn +50%', 'gia hạn trong nhật ký', '[data-testid="timeline-extra"]')
  await page.clickSel('[data-testid="extend-open"]')
  await page.waitText('Cộng thêm giờ làm bài', 'hộp cộng giờ', '.ant-modal')
  await page.fill('#extend-minutes', 10)
  await page.fill('.ant-modal textarea[aria-label="Lý do"]', 'Mất điện phòng thi', 'HTMLTextAreaElement')
  await page.click('.ant-modal button', 'Xác nhận')
  await page.waitText('Đã cộng 10 phút (tổng 10 phút)', 'thông báo cộng giờ', '.ant-drawer')
  await page.waitText('+10 phút · tổng 10 phút · lý do: Mất điện phòng thi', 'sự kiện cộng giờ', '.ant-drawer')
  await page.noErrorAlert('extend')
  await page.shot('t26-extend')
  pass('giảng viên: cộng 10 phút (có lý do) từ nhật ký; sự kiện "Cộng thêm giờ làm bài" hiện trong dòng thời gian')

  // ---- Học viên thấy giờ cộng thêm
  await page.login(studentEmail, '/student/')
  await page.go(`/student/attempts/${attemptId}`)
  await page.waitText('Giảng viên đã cộng thêm 10 phút', 'giờ cộng thêm', '[data-testid="attempt-extra"]')
  pass('học viên: trang bài thi hiện "Giảng viên đã cộng thêm 10 phút"')

  // ---- Thi thử: thời lượng được gia hạn theo hồ sơ; axe trang thi thử
  await page.go('/student/practice')
  await page.waitText('Tạo phiên luyện tập')
  await page.select('Môn luyện tập', subjectName)
  await page.choose('Thi thử (có giới hạn giờ)')
  await eventually(() => page.eval(`!!document.querySelector('input[aria-label="Thời lượng thi thử"]')`), 'duration field')
  await page.fill('input[aria-label="Số câu"]', 1)
  await page.click('button', 'Bắt đầu thi thử')
  await eventually(() => page.eval(`/^\\/student\\/practice\\/[0-9a-f-]{36}$/.test(location.pathname)`), 'start mock')
  await page.waitText('Gia hạn +50%', 'gia hạn thi thử', '[data-testid="practice-extra"]')
  if (!await page.eval(`document.querySelector('[role="timer"]')?.getAttribute('aria-live') === 'off' && Boolean(document.querySelector('[data-testid="practice-announce"][aria-live="polite"]'))`))
    throw new Error('practice timer/live region missing')
  await page.axe('trang thi thử')
  await page.shot('t26-mock')
  pass('thi thử: thẻ "Gia hạn +50%", đồng hồ role=timer, vùng aria-live; axe sạch')
  console.log(`T26_ACCOMMODATION_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag};ATTEMPT=${attemptId}`)
} catch (error) {
  console.error(`T26_ACCOMMODATION_BROWSER_SMOKE=FAIL: ${error.message}`)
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
