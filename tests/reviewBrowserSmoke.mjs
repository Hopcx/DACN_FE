// To-be T23 — Ôn tập + Sổ lỗi sai qua Chrome headless: menu "Ôn tập" → thẻ đến hạn theo môn, dự báo 7 ngày;
// bật CBM → "Bắt đầu ôn" mở phiên ôn (Kind review); kiểm tra câu phải chọn độ chắc chắn; menu "Sổ lỗi sai" → bảng,
// mở chi tiết (đáp án + lời giải), lưu ghi chú, bỏ khỏi sổ, lọc theo lý do qua URL.
// Runner: DACN_Project/tests/TaskToBeT23ReviewFrontendSmoke.ps1 (tạo fixture theo tag, kiểm DB, dọn trong finally).
// Biến môi trường: DACN_QA_STUDENT_EMAIL, DACN_QA_PASSWORD, DACN_QA_TAG, DACN_QA_DATABASE,
// tùy chọn DACN_FE_ORIGIN, DACN_CHROME_PATH, DACN_QA_SHOT_DIR.
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const env = (name) => { const value = process.env[name]; if (!value) throw new Error(`Missing ${name}`); return value }
const studentEmail = env('DACN_QA_STUDENT_EMAIL')
const password = env('DACN_QA_PASSWORD')
const tag = env('DACN_QA_TAG')
if (env('DACN_QA_DATABASE') !== 'ProjectDACN_Task04Task09_Test') throw new Error('Only the named clone is writable')
const origin = process.env.DACN_FE_ORIGIN || 'https://localhost:5173'
const subjectName = `T23 FE môn ${tag}`

const profile = await mkdtemp(path.join(tmpdir(), 'dacn-t23-review-'))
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
  waitText(text, label = text, scope = 'body') {
    const needle = text.toLocaleLowerCase('vi')
    return eventually(async () => (await this.eval(`document.querySelector(${JSON.stringify(scope)})?.innerText || ''`))
      .toLocaleLowerCase('vi').includes(needle), `text "${label}"`)
  }
  fill(selector, value, proto = 'HTMLInputElement') {
    return eventually(() => this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false
      Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(String(value))})
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true })()`), `fill ${selector}`)
  }
  // Bấm phần tử khớp selector có chữ đúng bằng `text` (trong scope)
  click(selector, text, scope = 'body') {
    return eventually(() => this.eval(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)}); if (!root) return false
      const el = [...root.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.innerText.trim() === ${JSON.stringify(text)} && !node.disabled)
      if (!el) return false; el.click(); return true })()`), `click "${text}"`)
  }
  menu(text) {
    return eventually(() => this.eval(`(() => { const el = [...document.querySelectorAll('a')].find((a) => a.innerText.trim().toLocaleLowerCase('vi') === ${JSON.stringify(text.toLocaleLowerCase('vi'))})
      if (!el) return false; el.click(); return true })()`), `menu ${text}`)
  }
  rows() { return this.eval(`[...document.querySelectorAll('.notebook-table .ant-table-tbody tr.ant-table-row')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim())`) }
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

  await page.login(studentEmail, '/student/')
  await page.menu('Ôn tập')
  await eventually(() => page.eval(`location.pathname === '/student/review'`), 'open review')
  await page.waitText('Ôn tập hôm nay')
  const card = await eventually(() => page.eval(`(() => { const el = [...document.querySelectorAll('.review-subject')].find((x) => x.innerText.includes(${JSON.stringify(subjectName)}))
    return el ? el.innerText.replace(/\\s+/g, ' ') : null })()`), 'subject card')
  if (!/1 câu đến hạn/.test(card) || !/2 câu trong sổ/.test(card)) throw new Error(`Thẻ môn lệch: ${card}`)
  const bars = await page.eval(`document.querySelectorAll('.review-subject .review-forecast__day').length`)
  if (bars < 7) throw new Error(`Dự báo thiếu ngày: ${bars}`)
  await page.noErrorAlert('review overview')
  await page.shot('t23-review-today')
  pass('menu Ôn tập: môn có 1 câu đến hạn, 2 câu trong sổ, dự báo 7 ngày')

  // Bấm một lần rồi chờ (bấm lặp trong eventually sẽ bật/tắt qua lại)
  await eventually(() => page.eval(`(() => { const el = document.querySelector('[aria-label="Chấm theo độ chắc chắn"]'); if (!el) return false; el.click(); return true })()`), 'toggle CBM')
  await eventually(() => page.eval(`document.querySelector('[aria-label="Chấm theo độ chắc chắn"]')?.getAttribute('aria-checked') === 'true'`), 'CBM on')
  await page.click('.review-subject button', 'Bắt đầu ôn', `.review-subject[data-subject]`)
  await eventually(() => page.eval(`/^\\/student\\/practice\\/[0-9a-f-]{36}$/.test(location.pathname)`), 'open review session')
  await page.waitText('Ôn các câu đến hạn', 'tiêu đề phiên ôn')
  await page.waitText('Chấm theo độ chắc chắn', 'phiên CBM')
  await eventually(() => page.eval(`!!document.querySelector('.cbm-picker')`), 'CBM picker')
  await page.click('.attempt-options label', 'A. OK')
  await page.click('button', 'Kiểm tra câu này')
  await page.waitText('Hãy chọn độ chắc chắn', 'thiếu độ chắc chắn')
  await page.click('.cbm-picker label', 'Rất chắc')
  await page.click('button', 'Kiểm tra câu này')
  await page.waitText('Đáp án đúng', 'kết quả kiểm tra')
  await eventually(() => page.eval(`!document.querySelector('.cbm-picker')`), 'CBM picker hidden after check')
  await page.waitText(`EXPL-${tag} n1`, 'lời giải')
  await page.shot('t23-review-session')
  pass('bật CBM → "Bắt đầu ôn" mở phiên ôn; kiểm tra phải chọn độ chắc chắn; sau kiểm tra hiện đáp án + lời giải')

  await page.menu('Sổ lỗi sai')
  await eventually(() => page.eval(`location.pathname === '/student/notebook'`), 'open notebook')
  const rows = await eventually(async () => { const list = await page.rows(); return list.length === 2 ? list : null }, 'notebook rows')
  const n1 = rows.find((r) => r.includes(`T23 FE ${tag} n1`)); const n2 = rows.find((r) => r.includes(`T23 FE ${tag} n2`))
  if (!n1 || !n1.includes('Hiểu sai khái niệm') || !n1.includes('Đến hạn')) throw new Error(`Dòng n1 lệch: ${n1}`)
  if (!n2 || !n2.includes('Chưa ghi') || !n2.includes('Sau 3 ngày')) throw new Error(`Dòng n2 lệch: ${n2}`)
  pass('menu Sổ lỗi sai: 2 dòng với lý do, hạn ôn')

  await eventually(() => page.eval(`(() => { const row = [...document.querySelectorAll('.notebook-table tr.ant-table-row')].find((r) => r.innerText.includes(${JSON.stringify(`T23 FE ${tag} n2`)}))
    if (!row) return false; row.click(); return true })()`), 'expand n2')
  await page.waitText(`EXPL-${tag} n2`, 'lời giải n2', '.notebook-detail')
  await page.waitText('Đáp án đúng', 'đáp án n2', '.notebook-detail')
  await page.fill('.notebook-detail textarea', 'QA note T23', 'HTMLTextAreaElement')
  await page.click('.notebook-detail button', 'Lưu lý do & ghi chú')
  await page.waitText('Đã lưu.', 'đã lưu', '.notebook-detail')
  await page.shot('t23-notebook-detail')
  await page.click('.notebook-detail button', 'Bỏ khỏi sổ')
  await page.click('.ant-popconfirm button', 'Bỏ khỏi sổ')
  await eventually(async () => (await page.rows()).length === 1, 'row removed')
  await page.noErrorAlert('notebook')
  pass('mở chi tiết có đáp án + lời giải, lưu ghi chú, bỏ khỏi sổ')

  await page.go('/student/notebook?reason=misconception')
  await eventually(async () => { const list = await page.rows(); return list.length === 1 && list[0].includes(`T23 FE ${tag} n1`) }, 'filter by reason')
  await page.go('/student/notebook?reason=misread')
  await page.waitText('Sổ đang trống', 'lọc không có kết quả')
  pass('lọc theo lý do qua URL')
  console.log(`T23_REVIEW_BROWSER_SMOKE=PASS;STEPS=${results.length};TAG=${tag}`)
} catch (error) {
  console.error(`T23_REVIEW_BROWSER_SMOKE=FAIL: ${error.message}`)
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
