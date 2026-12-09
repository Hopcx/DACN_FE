// To-be T29 — Ma trận đề + AI soạn nháp câu (cổng AI giả của API Development) qua Chrome headless (admin):
//   Quản lý bài thi → "Mã đề" → "Ma trận đề": lưới chương × mức độ (số câu khả dụng), tổng lệch → nhãn "Chưa khớp số câu";
//   lưu ma trận thiếu câu → xem trước báo ô thiếu → "AI soạn nháp" cho ô đó (1 câu) → Ngân hàng câu hỏi: nhãn "AI – chưa duyệt",
//   mục "Câu AI chờ duyệt" → Duyệt → nhãn "AI"; quay lại ma trận → xem trước 2 mã đề, đổi tay 1 câu lẻ ("Đã đổi tay") → tạo 2 mã đề nháp;
//   tổng quan quản trị có dòng "Soạn nháp câu hỏi". axe WCAG 2.2 AA trên modal ma trận và modal AI.
// Runner: DACN_Project/tests/TaskToBeT29BlueprintFrontendSmoke.ps1 (fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_ADMIN_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE, DACN_QA_SUBJECT_NAME;
// tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'


const env = (name) => { const value = process.env[name]; if (!value) throw new Error(`Missing ${name}`); return value }
const adminEmail = env('DACN_QA_ADMIN_EMAIL')
const password = env('DACN_QA_PASSWORD')
const tag = env('DACN_QA_TAG')
const subjectName = env('DACN_QA_SUBJECT_NAME')
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const axeSource = await readFile(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t29-blueprint-'))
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
const examName = `T29 FE de ${tag}`
const grid = '[data-testid="blueprint-grid"]'
// antd InputNumber: đặt giá trị bằng setter gốc + sự kiện input, rồi blur để chốt
async function setNumber(ariaLabel, value) {
  const sel = `input[aria-label=${JSON.stringify(ariaLabel)}]`
  await page.eval(`document.querySelector(${JSON.stringify(sel)})?.focus(); true`)
  await page.fill(sel, value)
  await page.eval(`document.querySelector(${JSON.stringify(sel)})?.blur(); true`)
  await eventually(() => page.eval(`document.querySelector(${JSON.stringify(sel)})?.value === ${JSON.stringify(String(value))}`), `value ${ariaLabel}`)
}
async function openBlueprint() {
  await page.go('/admin/exams')
  await page.fill('input[aria-label="Tìm bài thi"]', examName)
  await page.eval(`document.querySelector('input[aria-label="Tìm bài thi"]').focus(); true`)
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await page.clickInRow(examName, 'Mã đề')
  await page.click('button', 'Ma trận đề')
  await page.waitText('Mọi chương', 'lưới ma trận', grid)
}
let page
try {
  const target = await eventually(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
    return response.ok ? response.json() : null
  }, 'Chrome endpoint')
  page = new Page(target.webSocketDebuggerUrl)
  await page.ready(); await page.call('Runtime.enable'); await page.call('Page.enable'); await page.call('Network.enable')

  // ---- Ma trận thiếu câu → AI soạn nháp cho ô thiếu
  await page.login(adminEmail, '/admin/')
  await openBlueprint()
  await page.waitText('còn 4', 'C1/mức 1 còn 4 câu', grid)
  const cells = await eventually(() => page.eval(`(() => { const l = [...document.querySelectorAll('${grid} input[aria-label^="Số câu T29 FE C1 ${tag} / "]')]
    .map((x) => x.getAttribute('aria-label')); return l.length >= 2 ? l : null })()`), 'ô chương C1')
  await setNumber(cells[0], 1)
  await setNumber(cells[1], 3)
  await page.waitText('Chưa khớp số câu', 'tổng lệch', '[data-testid="blueprint-total"]')
  await setNumber(cells[1], 2)
  await eventually(async () => !(await page.text('[data-testid="blueprint-total"]')).includes('Chưa khớp'), 'tổng khớp')
  if (!await page.eval(`!!document.querySelector('${grid} .blueprint-cell__hint--short')`)) throw new Error('Ô thiếu câu không được tô đỏ')
  await setNumber('Số mã đề', 2)
  await page.click('.ant-modal button', 'Lưu ma trận')
  await page.waitText('Đã lưu ma trận.', 'đã lưu', '[data-testid="blueprint-notice"]')
  await page.axe('modal ma trận', '.ant-modal')
  pass('ma trận: lưới chương × mức độ có số câu khả dụng, tổng lệch bị báo, ô thiếu tô đỏ, lưu được; axe sạch')

  await page.click('.ant-modal button', 'Xem trước')
  await page.waitText('Không đủ câu cho ma trận', 'báo thiếu', '[data-testid="blueprint-shortages"]')
  await page.waitText('còn 1/2 câu', 'ô thiếu 1/2', '[data-testid="blueprint-shortages"]')
  await page.click('[data-testid="blueprint-shortages"] button', 'AI soạn nháp')
  await page.waitText(`AI soạn nháp câu hỏi — ${subjectName}`, 'modal AI', 'body')
  await page.fill('.ant-modal textarea', `ham so ${tag}`, 'HTMLTextAreaElement')
  await page.axe('modal AI soạn nháp', '.ant-modal:has(textarea)')
  await page.click('.ant-modal button', 'Soạn nháp')
  await page.waitText('Đã tạo 1 câu nháp', 'kết quả nháp', '[data-testid="ai-draft-result"]')
  await page.shot('t29-ai-draft')
  await page.click('.ant-modal button', 'Đóng')
  await eventually(() => page.eval(`!document.querySelector('[data-testid="ai-draft-result"]')`), 'đóng modal AI')
  pass('xem trước báo ô thiếu (còn 1/2) → AI soạn nháp 1 câu cho đúng ô')

  // ---- Ngân hàng câu hỏi: duyệt câu nháp
  await page.go('/admin/questions')
  await page.pick('Lọc theo môn học', subjectName)
  await page.waitText('[Thử nghiệm] Câu 1', 'câu nháp trong danh sách chờ duyệt', '[data-testid="ai-draft-panel"]')
  await eventually(() => page.eval(`[...document.querySelectorAll('[data-testid="question-ai-origin"]')].some((x) => x.innerText.trim() === 'AI – chưa duyệt')`), 'nhãn AI – chưa duyệt')
  await page.axe('khu câu AI chờ duyệt', '[data-testid="ai-draft-panel"]')
  await page.clickSel('[data-testid="ai-draft-panel"] button[aria-label^="Duyệt câu"]')
  await page.click('.ant-popover button', 'Duyệt')
  await page.waitText('Đã duyệt câu', 'đã duyệt', '[data-testid="ai-draft-notice"]')
  await eventually(() => page.eval(`[...document.querySelectorAll('[data-testid="question-ai-origin"]')].some((x) => x.innerText.trim() === 'AI')`), 'nhãn AI')
  await page.noErrorAlert('question bank')
  pass('ngân hàng: nhãn "AI – chưa duyệt" → Duyệt → nhãn "AI"; axe sạch')

  // ---- Xem trước 2 mã đề, đổi tay 1 câu, tạo mã đề
  await openBlueprint()
  await page.click('.ant-modal button', 'Xem trước')
  await eventually(() => page.eval(`document.querySelectorAll('[data-testid="blueprint-variants"] tr.ant-table-row').length === 2`), 'hai mã đề')
  const codes = await page.eval(`[...document.querySelectorAll('[data-testid="blueprint-variants"] input[aria-label^="Mã đề"]')].map((x) => x.value).join(',')`)
  if (codes !== 'MD01,MD02') throw new Error(`Mã gợi ý lệch: ${codes}`)
  await page.clickSel('[data-testid="blueprint-variants"] button[aria-label="Xem câu của mã đề 1"]')
  const swapLabel = await eventually(() => page.eval(`document.querySelector('input[aria-label^="Đổi câu "]')?.getAttribute('aria-label') || ''`), 'ô đổi câu')
  // Ô "Đổi câu…" tự trở về trống sau khi chọn → không dùng page.pick (chờ ô hiện giá trị); kiểm bằng nhãn "Đã đổi tay"
  const swapInput = JSON.stringify(`input[aria-label=${JSON.stringify(swapLabel)}]`)
  await page.eval(`(() => { const box = document.querySelector(${swapInput}).closest('.ant-select')
    ;(box.querySelector('.ant-select-selector, .ant-select-content') || box).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true })()`)
  await eventually(() => page.eval(`(() => {
    const listId = document.querySelector(${swapInput})?.getAttribute('aria-controls')
    const opt = listId && document.getElementById(listId)?.closest('.ant-select-dropdown')?.querySelector('.ant-select-item-option')
    if (!opt) return false; opt.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true })()`), 'chọn câu thay')
  await page.waitText('Đã đổi tay', 'đã đổi tay', '[data-testid="blueprint-variants"]')
  await page.axe('modal xem trước mã đề', '.ant-modal')
  await page.shot('t29-preview')
  await page.click('.ant-modal button', 'Tạo 2 mã đề (nháp)')
  await page.waitText('Đã tạo 2 mã đề ở trạng thái nháp.', 'đã tạo', '[data-testid="blueprint-notice"]')
  await page.clickSel('.ant-modal-close')
  await page.waitText('MD02', 'mã đề trong danh sách')
  await page.noErrorAlert('exam page')
  pass('xem trước 2 mã đề (MD01, MD02), đổi tay 1 câu lẻ, tạo 2 mã đề nháp; axe sạch')

  await page.go('/admin/dashboard')
  await page.waitText('Soạn nháp câu hỏi: 1 lượt, 1 câu (đã duyệt 1', 'chi phí soạn nháp câu')
  pass('tổng quan: dòng "Soạn nháp câu hỏi" tách riêng')
  console.log(`T29_BLUEPRINT_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag}`)
} catch (error) {
  console.error(`T29_BLUEPRINT_BROWSER_SMOKE=FAIL: ${error.message}`)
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
