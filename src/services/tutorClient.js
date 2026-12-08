import { store } from '../redux/store'
import { getTutorStatus, sendTutorEvents } from './aiService'
import { groupShown, targetKey } from './tutorView'

// To-be T28: trạng thái gia sư (nhớ 60 giây) + gom sự kiện "shown" thành lô để không gửi một yêu cầu cho mỗi câu.
// Review N12: nhớ theo người dùng (đổi tài khoản trên cùng tab không dùng trạng thái cũ); lỗi mạng không được nhớ.
let statusCache = null
const STATUS_TTL_MS = 60000

export function loadTutorStatus() {
  const now = Date.now()
  const user = store.getState().auth?.user?.userId || ''
  if (statusCache && statusCache.user === user && now - statusCache.at < STATUS_TTL_MS) return statusCache.promise
  const entry = { at: now, user, promise: null }
  entry.promise = getTutorStatus().catch(() => {
    if (statusCache === entry) statusCache = null
    return { enabled: false, locked: false }
  })
  statusCache = entry
  return entry.promise
}

const sent = new Set()
let pending = []
let timer = null

/** Ghi "thẻ đã hiện" (mỗi câu một lần trong phiên trình duyệt; máy chủ cũng chống trùng). */
export function queueTutorShown(target) {
  const key = targetKey(target)
  if (sent.has(key)) return
  sent.add(key)
  pending.push(target)
  if (timer) return
  timer = setTimeout(() => {
    const batch = pending
    pending = []; timer = null
    for (const body of groupShown(batch)) sendTutorEvents(body).catch(() => {})
  }, 400)
}

/** Ghi một hành động (mở nấc, hữu ích, báo sai). Lỗi đo đếm không làm hỏng giao diện. */
export const sendTutorAction = (body) => sendTutorEvents(body).catch(() => null)
