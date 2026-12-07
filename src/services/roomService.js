import axiosClient from '../api/axiosClient'
import { readPayload } from '../api/response'

export async function getRooms(page = 1, pageSize = 10) {
  const data = readPayload(await axiosClient.get('/rooms', { params: { page, pageSize } }))
  if (!Array.isArray(data.items) || !Number.isInteger(data.totalCount)) {
    throw new Error('Danh sách phòng từ máy chủ không hợp lệ.')
  }
  return data
}

// To-be T25 (Q25-5 a): dải mạng được phép của phòng máy (CIDR, ≤ 20; rỗng = không giới hạn)
export const getRoomNetworks = async (roomId) => readPayload(await axiosClient.get(`/rooms/${roomId}/networks`))
export const saveRoomNetworks = async (roomId, allowedNetworks, force = false) =>
  readPayload(await axiosClient.put(`/rooms/${roomId}/networks`, force ? { allowedNetworks, force: true } : { allowedNetworks }))
