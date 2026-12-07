import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Input, Popconfirm, Space, Tag, Typography, Upload } from 'antd'
import { DeleteOutlined, PaperClipOutlined, ReloadOutlined } from '@ant-design/icons'
import { getApiError } from '../../api/response'
import { apiBaseURL, attachQuestionMedia, detachQuestionMedia, getQuestionMedia, updateQuestionMediaAlt, uploadMedia } from '../../services/mediaService'
import { ACCEPT, altTextError, clientCheck, formatBytes, kindOfName, MAX_ALT_LENGTH, MAX_PER_QUESTION, mediaErrorMessage, resolveMediaUrl } from '../../services/mediaView'

// To-be T14 (QT14-3): ảnh/âm thanh đính kèm câu hỏi — tải lên (server kiểm magic bytes), xem trước bằng URL ký tạm, gỡ.
// Thay đổi lưu ngay (không chờ nút Lưu của câu hỏi). onChanged: để trang tải lại số media trong danh sách.
// Review T14: câu bị khóa (đã trong đề/đã có bài làm) → chỉ xem, không tải lên (tránh file mồ côi); URL hết hạn → tự tải lại 1 lần.
// To-be T18: source (tùy chọn, đã memo) = { load, attach(mediaId, altText), detach(mediaId), updateAlt(mediaId, altText), lockedText, detachTitle } — dùng cho media của đoạn dùng chung.
// To-be T26 (Q26-9 a): ảnh mới bắt buộc mô tả (nhập trước khi tải lên); mô tả sửa được cả khi câu/đoạn đã khóa; ảnh thiếu mô tả có nhãn.
export default function QuestionMediaPanel({ questionId, onChanged, source }) {
  const api = useMemo(() => source || {
    load: () => getQuestionMedia(questionId),
    attach: (mediaId, altText) => attachQuestionMedia(questionId, mediaId, altText),
    updateAlt: (mediaId, altText) => updateQuestionMediaAlt(questionId, mediaId, altText),
    detach: (mediaId) => detachQuestionMedia(questionId, mediaId),
    lockedText: 'Câu hỏi đã nằm trong đề thi hoặc đã có bài làm nên không thêm/gỡ ảnh, âm thanh được (chỉ xem).',
    detachTitle: 'Gỡ media khỏi câu hỏi?',
  }, [source, questionId])
  const [data, setData] = useState({ locked: false, items: [] })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [altDraft, setAltDraft] = useState('')
  const requestRef = useRef(0)
  const refreshedRef = useRef(false)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true); setError('')
    try {
      const result = await api.load()
      if (requestId === requestRef.current) setData(result)
    } catch (failure) {
      if (requestId === requestRef.current) setError(mediaErrorMessage(failure, getApiError(failure)))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [api])
  useEffect(() => { load() }, [load])

  async function run(operation) {
    const requestId = ++requestRef.current
    setBusy(true); setError('')
    try {
      const result = await operation()
      if (requestId === requestRef.current) { setData(result); refreshedRef.current = false }
      onChanged?.()
      return true
    } catch (failure) {
      if (requestId === requestRef.current) setError(mediaErrorMessage(failure, getApiError(failure)))
      return false
    } finally { setBusy(false) }
  }

  const items = data.items || []
  async function upload({ file, onSuccess, onError }) {
    const problem = clientCheck(file, items) || altTextError(kindOfName(file?.name), altDraft)
    if (problem) { setError(problem); onError?.(new Error(problem)); return }
    const altText = altDraft.trim() || null
    const ok = await run(async () => {
      const media = await uploadMedia(file)
      return api.attach(media.id, altText)
    })
    if (ok) { setAltDraft(''); onSuccess?.({}) } else onError?.(new Error('upload failed'))
  }

  // URL ký tạm hết hạn (modal mở lâu) → ảnh/âm thanh lỗi: tải lại danh sách một lần để lấy URL mới
  function mediaFailed() {
    if (refreshedRef.current || loading) return
    refreshedRef.current = true
    load()
  }

  const base = apiBaseURL()
  const disabled = busy || loading || data.locked
  return <div className="question-media">
    <Space className="question-media__toolbar" wrap>
      <Typography.Text strong>Hình ảnh / Âm thanh ({items.length}/{MAX_PER_QUESTION})</Typography.Text>
      <Upload accept={ACCEPT} showUploadList={false} customRequest={upload} disabled={disabled}>
        <Button icon={<PaperClipOutlined />} loading={busy} disabled={disabled}>Thêm ảnh/âm thanh</Button>
      </Upload>
      <Button icon={<ReloadOutlined />} onClick={load} disabled={busy} aria-label="Tải lại media">Làm mới</Button>
    </Space>
    {!data.locked && <Input className="question-media__alt-input" data-testid="media-alt-input" value={altDraft} maxLength={MAX_ALT_LENGTH} showCount
      onChange={(event) => setAltDraft(event.target.value)} disabled={disabled} aria-label="Mô tả ảnh sắp tải lên"
      placeholder="Mô tả ảnh sắp tải lên (bắt buộc với ảnh), ví dụ: Biểu đồ cột doanh thu 2020–2024" />}
    {data.locked
      ? <Alert type="info" showIcon className="page-alert"
        title={api.lockedText} />
      : <Typography.Paragraph type="secondary" className="question-media__hint">
        Ảnh JPEG/PNG/WebP ≤ 2 MB (tối đa 4096 × 4096 px, không nhận ảnh động), âm thanh MP3/M4A/OGG ≤ 10 MB; tối đa {MAX_PER_QUESTION} file, 1 âm thanh.
        Ảnh có thể chứa thông tin vị trí (EXIF) — hãy xóa trước khi tải lên. Thay đổi được lưu ngay.
        Mô tả ảnh được trình đọc màn hình đọc cho học viên khiếm thị; hãy nêu điều cần thấy để trả lời câu hỏi.
      </Typography.Paragraph>}
    {error && <Alert type="error" showIcon title={error} className="page-alert" closable onClose={() => setError('')} />}
    <div className="question-media__list">
      {items.map((item) => <div key={item.id} className="question-media__item">
        {item.kind === 'image'
          ? <img src={resolveMediaUrl(item.url, base)} alt={item.altText || item.originalName} className="question-media__image" loading="lazy" onError={mediaFailed} />
          // eslint-disable-next-line jsx-a11y/media-has-caption -- xem trước cho giáo viên; nội dung âm thanh ghi ở ô mô tả
          : <audio src={resolveMediaUrl(item.url, base)} controls preload="none" className="question-media__audio" onError={mediaFailed} aria-label={item.originalName} />}
        <div className="question-media__meta">
          <span title={item.originalName}>{item.originalName}</span>
          <small className="muted">{item.kind === 'image' && item.width ? `${item.width}×${item.height} · ` : ''}{formatBytes(item.sizeBytes)}</small>
          {item.missingAlt && <Tag color="red" data-testid="media-missing-alt">Ảnh thiếu mô tả</Tag>}
          {api.updateAlt && <Typography.Paragraph className="question-media__alt" data-testid="media-alt"
            editable={{ maxLength: MAX_ALT_LENGTH, tooltip: 'Sửa mô tả', text: item.altText || '', triggerType: ['icon'],
              onChange: (text) => {
                const problem = altTextError(item.kind, text)
                if (problem) { setError(problem); return }
                if ((text || '').trim() !== (item.altText || '')) run(() => api.updateAlt(item.id, text.trim() || null))
              } }}>
            {item.altText || <span className="muted">{item.kind === 'image' ? 'Chưa có mô tả' : 'Mô tả nội dung âm thanh (không bắt buộc)'}</span>}
          </Typography.Paragraph>}
        </div>
        {!data.locked && <Popconfirm title={api.detachTitle} onConfirm={() => run(() => api.detach(item.id))}>
          <Button size="small" danger icon={<DeleteOutlined />} disabled={busy}>Gỡ</Button>
        </Popconfirm>}
      </div>)}
      {!loading && items.length === 0 && <span className="muted">Chưa có media.</span>}
    </div>
  </div>
}
