// To-be T28 — Gia sư AI "Vì sao em sai?" (cổng AI giả của API Development) qua Chrome headless:
//   học viên: phiên luyện tập từng câu đã chốt q1 sai (D1) → thẻ gia sư tự hiện dưới câu → "Hỏi gia sư AI" → nấc 1 + nhãn
//             "chưa được giảng viên kiểm duyệt" → "Gợi ý tiếp" → nấc 2 → "Xem giải thích đầy đủ" → nấc 3 + tự kiểm tra; "Hữu ích"; axe;
//             Sổ lỗi sai → mở q1 → thẻ gia sư dùng lại cùng bản (cùng lựa chọn D1) → "Báo sai" → xác nhận → cảm ơn, bản bị ẩn;
//   admin:    ngân hàng câu → "Gia sư AI câu q1" → bản "Bị báo sai" (báo sai 1, hữu ích 1) → "Duyệt" → "Đã duyệt"; axe modal;
//             tổng quan quản trị có thẻ "Gia sư AI".
// Runner: DACN_Project/tests/TaskToBeT28AiTutorFrontendSmoke.ps1 (fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_ADMIN_EMAIL, DACN_QA_STUDENT_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE, DACN_QA_Q1,
// DACN_QA_PRACTICE; tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const env = (name) => { const value = process.env[name]; if (!value) throw new Error(`Missing ${name}`); return value }
const adminEmail = env('DACN_QA_ADMIN_EMAIL')
const studentEmail = env('DACN_QA_STUDENT_EMAIL')
const password = env('DACN_QA_PASSWORD')
const tag = env('DACN_QA_TAG')
const q1 = env('DACN_QA_Q1')
const practiceId = env('DACN_QA_PRACTICE')
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const axeSource = await readFile(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t28-tutor-'))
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
  // WCAG 2.2 AA: axe-core trên trang hiện tại (hoặc chỉ trong `scope`); lỗi serious/critical → thất bại.
  // Modal admin quét riêng phần modal: layout admin phía sau có lỗi tương phản cũ, ngoài phạm vi T27.
  async axe(label, scope = null) {
    await pause(800)
    if (!await this.eval(`typeof window.axe === 'object'`)) await this.eval(`${axeSource}\n;true`)
    const found = await this.eval(`axe.run(${scope ? `document.querySelector(${JSON.stringify(scope)})` : 'document'}, { runOnly: { type: 'tag', values: ${JSON.stringify(AXE_TAGS)} }, resultTypes: ['violations'] })
      .then((r) => r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 8).map((n) => { const d = n.any?.[0]?.data
          return n.target.join(' ') + (d && d.fgColor ? ' ' + d.fgColor + '/' + d.bgColor + '=' + d.contrastRatio : '') }) })))`)
    if (found.length) throw new Error(`axe ${label}: ${JSON.stringify(found)}`)
  }
}

const results = []
const pass = (step) => { results.push(step); console.log(`  PASS ${step}`) }
const card = '[data-testid="tutor-card"]'
let page
try {
  const target = await eventually(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
    return response.ok ? response.json() : null
  }, 'Chrome endpoint')
  page = new Page(target.webSocketDebuggerUrl)
  await page.ready(); await page.call('Runtime.enable'); await page.call('Page.enable'); await page.call('Network.enable')

  // ---- Học viên: luyện tập từng câu, q1 đã chốt sai (D1)
  await page.login(studentEmail, '/student/')
  await page.go(`/student/practice/${practiceId}`)
  await page.waitText(`T28 FE ${tag} cau q1`, 'câu q1')
  await page.waitText('Vì sao em sai?', 'thẻ gia sư tự hiện', card)
  await page.waitText('dịch vụ AI bên ngoài', 'ghi chú gửi dữ liệu', card)
  await page.axe('thẻ gia sư (thu gọn)')
  await page.clickSel('[data-testid="tutor-ask"]')
  await page.waitText('Nấc 1', 'nấc 1', card)
  await page.waitText('chưa được giảng viên kiểm duyệt', 'nhãn chưa duyệt', '[data-testid="tutor-badge"]')
  const level1 = await page.text('[data-testid="tutor-level-1"]')
  if (!level1.includes(`D1-${tag}`)) throw new Error(`Nấc 1 không nhắc lựa chọn D1: ${level1}`)
  if (await page.eval(`!!document.querySelector('[data-testid="tutor-level-2"]')`)) throw new Error('Nấc 2 mở sẵn')
  await page.click(`${card} button`, 'Gợi ý tiếp')
  await page.waitText('Nấc 2', 'nấc 2', '[data-testid="tutor-level-2"]')
  await page.click(`${card} button`, 'Xem giải thích đầy đủ')
  await page.waitText('Tự kiểm tra', 'nấc 3 + tự kiểm tra', '[data-testid="tutor-level-3"]')
  if (await page.eval(`!!document.querySelector('[data-testid="tutor-next"]')`)) throw new Error('Còn nút mở nấc sau nấc 3')
  await page.click(`${card} button`, 'Hữu ích')
  await eventually(() => page.eval(`[...document.querySelectorAll('${card} button')].some((b) => b.innerText.trim() === 'Hữu ích' && b.getAttribute('aria-pressed') === 'true')`), 'aria-pressed hữu ích')
  await page.noErrorAlert('practice tutor')
  await page.axe('thẻ gia sư 3 nấc')
  await page.shot('t28-practice-tutor')
  pass('học viên: luyện tập — thẻ tự hiện dưới câu sai; mở dần 3 nấc theo lựa chọn D1, nhãn chưa duyệt, tự kiểm tra; hữu ích; axe sạch')

  // ---- Học viên: sổ lỗi sai — cùng lựa chọn D1 → dùng lại bản đã có; báo sai
  await page.go('/student/notebook')
  await eventually(() => page.eval(`(() => { const r = [...document.querySelectorAll('.notebook-table tr.ant-table-row')].find((x) => x.innerText.includes(${JSON.stringify(`T28 FE ${tag} cau q1`)}))
    if (!r) return false; r.click(); return true })()`), 'expand q1')
  await page.waitText('Vì sao em sai?', 'thẻ gia sư trong sổ', `.notebook-detail ${card}`)
  await page.clickSel(`.notebook-detail [data-testid="tutor-ask"]`)
  await page.waitText('Nấc 1', 'nấc 1 trong sổ', `.notebook-detail ${card}`)
  await page.clickSel(`.notebook-detail [data-testid="tutor-report"]`)
  // Review R3: báo sai cần xác nhận — chưa xác nhận thì chưa ẩn
  await page.waitText('Gợi ý sẽ được ẩn với mọi học viên', 'hộp xác nhận báo sai', '.ant-popconfirm')
  if (await page.eval(`!!document.querySelector('[data-testid="tutor-reported"]')`)) throw new Error('Báo sai trước khi xác nhận')
  await page.click('.ant-popconfirm button', 'Báo sai')
  await page.waitText('Cảm ơn bạn đã báo', 'đã báo sai', '[data-testid="tutor-reported"]')
  await page.noErrorAlert('notebook tutor')
  // Trang sổ lỗi sai có lỗi axe cũ (nút mở rộng bảng, tương phản placeholder) ngoài phạm vi T28 → quét riêng thẻ gia sư
  await page.axe('thẻ gia sư trong sổ lỗi sai sau khi báo sai', '.notebook-detail [data-testid="tutor-card"]')
  pass('học viên: sổ lỗi sai — thẻ gia sư dùng lựa chọn lần sai gần nhất; báo sai → cảm ơn, ẩn nội dung')

  // ---- Admin: ngân hàng câu → modal gia sư AI → duyệt bản bị báo sai
  await page.login(adminEmail, '/admin/')
  await page.go('/admin/questions')
  await page.fill('input[aria-label="Tìm câu hỏi"]', `T28 FE ${tag} cau q1`)
  await page.eval(`document.querySelector('input[aria-label="Tìm câu hỏi"]').focus(); true`)
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await page.clickSel(`[aria-label="Gia sư AI câu ${q1}"]`)
  await page.waitText('Bị báo sai', 'trạng thái bị báo sai', '[data-testid="tutor-hint-item"]')
  const meta = await page.text('[data-testid="tutor-hint-item"]')
  if (!meta.includes(`D1-${tag}`) || !meta.includes('báo sai 1') || !meta.includes('hữu ích 1')) throw new Error(`Thống kê bản gợi ý lệch: ${meta}`)
  await page.axe('modal gia sư AI', '.ant-modal')
  await page.click('[data-testid="tutor-hint-item"] button', 'Duyệt')
  await page.waitText('Đã duyệt', 'đã duyệt', '[data-testid="tutor-hint-item"]')
  await page.noErrorAlert('approve tutor hint')
  await page.shot('t28-admin-modal')
  pass('admin: modal gia sư AI — bản bị báo sai kèm lựa chọn + thống kê; Duyệt → Đã duyệt; axe sạch')

  await page.go('/admin/dashboard')
  await page.waitText('Gia sư AI', 'thẻ gia sư trên tổng quan')
  await eventually(() => page.eval(`!!document.querySelector('[data-testid="tutor-usage"]')`), 'tutor usage card')
  await page.noErrorAlert('dashboard')
  pass('admin: tổng quan có thẻ mức dùng Gia sư AI')
  console.log(`T28_AI_TUTOR_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag}`)
} catch (error) {
  console.error(`T28_AI_TUTOR_BROWSER_SMOKE=FAIL: ${error.message}`)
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
