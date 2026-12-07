// To-be T27 — Lời giải từng phương án + nháp AI (cổng AI giả của API Development) qua Chrome headless:
//   admin: ngân hàng câu → nút "Lời giải từng phương án" của q1 (câu đã dùng trong đề) → thấy cảnh báo gửi dữ liệu ra ngoài + lượt còn lại;
//          "Gợi ý giải thích bằng AI" → nhãn "AI – chưa duyệt", ô lời giải điền sẵn nháp; sửa phương án A rồi "Duyệt và lưu";
//          sửa tay phương án B → "Lưu (1 thay đổi)"; axe WCAG 2.2 AA trên modal; tổng quan quản trị có thẻ "Trợ lý AI" ($0.014);
//   học viên: xem lại bài → "Vì sao" dưới đáp án đúng + phương án sai đã chọn của q2 (không có ở phương án không chọn);
//             Sổ lỗi sai → mở q2 → lời giải mọi phương án.
// Runner: DACN_Project/tests/TaskToBeT27AiExplanationFrontendSmoke.ps1 (fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_ADMIN_EMAIL, DACN_QA_STUDENT_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE, DACN_QA_Q1,
// DACN_QA_ATTEMPT; tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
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
const attemptId = env('DACN_QA_ATTEMPT')
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const axeSource = await readFile(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t27-ai-'))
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
const modal = '[data-testid="option-explanations"]'
const area = (letter) => `textarea[aria-label="Lời giải phương án ${letter}"]`
let page
try {
  const target = await eventually(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
    return response.ok ? response.json() : null
  }, 'Chrome endpoint')
  page = new Page(target.webSocketDebuggerUrl)
  await page.ready(); await page.call('Runtime.enable'); await page.call('Page.enable'); await page.call('Network.enable')

  // ---- Admin: modal lời giải từng phương án, nháp AI, duyệt, sửa tay
  await page.login(adminEmail, '/admin/')
  await page.go('/admin/questions')
  await page.fill('input[aria-label="Tìm câu hỏi"]', `T27 FE ${tag} cau q1`)
  await page.eval(`document.querySelector('input[aria-label="Tìm câu hỏi"]').focus(); true`)
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await page.clickSel(`[aria-label="Lời giải từng phương án câu ${q1}"]`)
  await page.waitText('Đáp án đúng', 'phương án trong modal', modal)
  const rows = await eventually(() => page.eval(`document.querySelectorAll('${modal} .option-explanations__row').length`), 'rows')
  if (rows !== 4) throw new Error(`Cần 4 phương án, có ${rows}`)
  await page.waitText('Câu đã dùng trong đề', 'ghi chú câu đã dùng', '.ant-modal')
  await page.waitText('Anthropic', 'cảnh báo gửi dữ liệu ra ngoài', '[data-testid="ai-assist"]')
  await page.waitText('Còn 50/50 lượt', 'lượt còn lại', '[data-testid="ai-assist"]')
  await page.axe('modal lời giải phương án', '.ant-modal')
  pass('admin: modal 4 phương án, ghi chú câu đã dùng, cảnh báo dữ liệu gửi Anthropic, còn 50/50 lượt; axe sạch')

  await page.click('.ant-modal button', 'Gợi ý giải thích bằng AI')
  await page.waitText('AI – chưa duyệt', 'nhãn nháp', '[data-testid="ai-draft-banner"]')
  const drafted = await eventually(() => page.eval(`document.querySelector(${JSON.stringify(area('A'))})?.value || ''`), 'draft text A')
  if (!drafted.includes('[Thử nghiệm]')) throw new Error(`Nháp A lệch: ${drafted}`)
  await page.fill(area('A'), `Đúng vì FE ${tag}`, 'HTMLTextAreaElement')
  await page.shot('t27-ai-draft')
  await page.axe('modal có nháp AI', '.ant-modal')
  await page.click('.ant-modal button', 'Duyệt và lưu')
  await page.waitText('Đã duyệt và lưu lời giải.', 'đã duyệt', '.ant-modal')
  if (await page.eval(`!!document.querySelector('[data-testid="ai-draft-banner"]')`)) throw new Error('Còn nhãn nháp sau khi duyệt')
  await page.waitText('Còn 49/50 lượt', 'trừ một lượt', '[data-testid="ai-assist"]')
  await page.noErrorAlert('approve')
  pass('admin: gợi ý AI → nhãn "AI – chưa duyệt" + nháp điền sẵn; sửa A rồi duyệt; còn 49/50 lượt')

  await page.fill(area('B'), `B sai vì FE ${tag}`, 'HTMLTextAreaElement')
  await page.click('.ant-modal button', 'Lưu (1 thay đổi)')
  await page.waitText('Đã lưu lời giải phương án.', 'đã lưu tay', '.ant-modal')
  await page.noErrorAlert('manual save')
  pass('admin: sửa tay phương án B → Lưu (1 thay đổi)')

  await page.go('/admin/dashboard')
  await page.waitText('$0.014', 'chi phí AI', '[data-testid="ai-usage"]')
  await page.noErrorAlert('dashboard')
  await page.shot('t27-dashboard')
  pass('admin: tổng quan có thẻ Trợ lý AI ($0.014)')

  // ---- Học viên: xem lại bài (q2: chọn D1) — lời giải đáp án đúng + phương án đã chọn
  await page.login(studentEmail, '/student/')
  await page.go(`/student/attempts/${attemptId}?review=1`)
  // Xem lại hiện từng câu (thứ tự có thể xáo) → chọn câu q2 trên bảng câu
  await page.waitText(`T27 FE ${tag} cau q`, 'nội dung câu xem lại')
  for (let i = 1; i <= 2 && !(await page.text()).includes(`T27 FE ${tag} cau q2`); i += 1) {
    await page.clickSel(`.palette-item[aria-label^="Câu ${i}"]`)
    await pause(300)
  }
  await page.waitText(`T27 FE ${tag} cau q2`, 'câu q2')
  const shown = await eventually(() => page.eval(`(() => { const t = [...document.querySelectorAll('[data-testid="option-explanation"]')].map((x) => x.innerText)
    return t.length ? t.join(' | ') : '' })()`), 'review explanations')
  if (!shown.includes(`Q2 OK vi ${tag}`) || !shown.includes(`Q2 D1 vi ${tag}`)) throw new Error(`Thiếu lời giải: ${shown}`)
  if (shown.includes(`Q2 D2 vi ${tag}`)) throw new Error(`Lộ lời giải phương án không chọn: ${shown}`)
  if (!shown.includes('Vì sao')) throw new Error(`Thiếu nhãn "Vì sao": ${shown}`)
  await page.noErrorAlert('attempt review')
  await page.axe('xem lại bài có lời giải phương án')
  await page.shot('t27-attempt-review')
  pass('học viên: xem lại bài hiện "Vì sao" cho đáp án đúng + phương án đã chọn, không lộ phương án khác; axe sạch')

  await page.go('/student/notebook')
  await eventually(() => page.eval(`(() => { const r = [...document.querySelectorAll('.notebook-table tr.ant-table-row')].find((x) => x.innerText.includes(${JSON.stringify(`T27 FE ${tag} cau q2`)}))
    if (!r) return false; r.click(); return true })()`), 'expand q2')
  await page.waitText(`Q2 D2 vi ${tag}`, 'lời giải mọi phương án trong sổ', '.notebook-detail')
  await page.noErrorAlert('notebook')
  pass('học viên: sổ lỗi sai hiện lời giải từng phương án')
  console.log(`T27_AI_EXPLANATION_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag}`)
} catch (error) {
  console.error(`T27_AI_EXPLANATION_BROWSER_SMOKE=FAIL: ${error.message}`)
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
