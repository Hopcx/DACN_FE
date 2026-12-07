import { Image } from 'antd'
import { apiBaseURL } from '../../services/mediaService'
import { mediaLabel, resolveMediaUrl } from '../../services/mediaView'

// To-be T15 (QT15-3): media của câu (từ snapshot) dưới nội dung — ảnh xem/phóng to, âm thanh nghe không giới hạn.
// onMediaError(mediaId): trang quyết định lấy URL mới (createMediaRetry: mỗi media 1 lần, dùng chung 1 request).
// To-be T26 (Q26-9 a): ảnh dùng mô tả của giáo viên làm alt; âm thanh có mô tả thì hiện bên dưới (aria-describedby).
export default function QuestionMediaView({ media, onMediaError, owner = 'câu hỏi' }) {
  if (!media?.length) return null
  const base = apiBaseURL()
  return <div className="question-media-view">
    {media.map((m, i) => {
      if (m.kind === 'image') return <Image key={m.id} src={resolveMediaUrl(m.url, base)} alt={mediaLabel(m, i, owner)}
        className="question-media-view__image" onError={() => onMediaError?.(m.id)} />
      const describedBy = m.alt ? `media-desc-${m.id}` : undefined
      return <figure key={m.id} className="question-media-view__audio-wrap">
        {/* Âm thanh câu hỏi không có phụ đề dạng track; nội dung (nếu giáo viên nhập) hiện bằng chữ ngay dưới — WCAG 1.2.1 */}
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <audio src={resolveMediaUrl(m.url, base)} controls preload="metadata" className="question-media-view__audio"
          aria-label={mediaLabel(m, i, owner)} aria-describedby={describedBy} onError={() => onMediaError?.(m.id)} />
        {m.alt && <figcaption id={describedBy} className="question-media-view__caption">Nội dung âm thanh: {m.alt}</figcaption>}
      </figure>
    })}
  </div>
}
