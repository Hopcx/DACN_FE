import { Descriptions, Table, Tooltip } from 'antd'
import StatusTag from '../ui/StatusTag'
import { discriminationTone, flagView, formatDifficulty, formatIndex, formatPct, visibleFlags } from '../../services/itemAnalysis'

/** Các cờ của một câu (bỏ "Ít dữ liệu" vì đã có nhãn riêng). */
export function ItemFlags({ item }) {
  const flags = visibleFlags(item?.flags)
  return <span className="item-quality__flags">
    {item?.lowData && <Tooltip title={flagView('lowData').hint}><span tabIndex={0} aria-label={`Ít dữ liệu: ${flagView('lowData').hint}`}><StatusTag tone="default">Ít dữ liệu</StatusTag></span></Tooltip>}
    {flags.map((flag) => {
      const view = flagView(flag)
      return <Tooltip key={flag} title={view.hint}><span tabIndex={0} aria-label={`${view.label}: ${view.hint}`}><StatusTag tone={view.tone}>{view.label}</StatusTag></span></Tooltip>
    })}
    {!item?.lowData && flags.length === 0 && <span className="muted">—</span>}
  </span>
}

// To-be T22 (Q22-3): chi tiết một câu — chỉ số và phương án nhiễu theo nhóm trên/dưới (27%). Không có đáp án đúng.
export default function ItemQualityDetail({ item, thresholds }) {
  if (!item) return null
  const groupNote = item.groupSize > 0 ? `Nhóm trên / dưới: ${item.groupSize} lượt có điểm phần còn lại cao nhất / thấp nhất (27%).` : 'Chưa đủ lượt để chia nhóm.'
  return <div className="item-quality__detail">
    <Descriptions size="small" column={{ xs: 1, md: 3 }} items={[
      { key: 'p', label: 'Độ khó p (khoảng 95%)', children: formatDifficulty(item) },
      { key: 'r', label: 'Độ phân biệt r', children: <StatusTag tone={discriminationTone(item.discrimination, thresholds?.weakDiscriminationBelow)}>{formatIndex(item.discrimination)}</StatusTag> },
      { key: 'd', label: 'Chỉ số D', children: formatIndex(item.indexD) },
      { key: 'up', label: 'Nhóm trên làm đúng', children: formatPct(item.keyUpperRate) },
      { key: 'low', label: 'Nhóm dưới làm đúng', children: formatPct(item.keyLowerRate) },
      { key: 'n', label: 'Số lượt', children: item.answers },
    ]} />
    <p className="muted">{groupNote}</p>
    {item.distractors?.length > 0 && <Table className="item-quality__distractors" rowKey="answerId" size="small" pagination={false}
      dataSource={item.distractors} columns={[
        { title: 'Phương án sai', dataIndex: 'content', render: (value, row) => <span>{value}
          {row.ineffective && <> <StatusTag tone="info">Không hiệu quả</StatusTag></>}
          {/* To-be T24: hiểu sai gắn với phương án (liên kết hiện tại) */}
          {row.misconceptionName && <div className="item-quality__misconception" data-testid="distractor-misconception">Hiểu sai: {row.misconceptionName}</div>}</span> },
        { title: 'Số lần chọn', dataIndex: 'count', width: 110, align: 'right' },
        { title: 'Chung', dataIndex: 'rate', width: 90, align: 'right', render: formatPct },
        { title: 'Nhóm trên', dataIndex: 'upperRate', width: 100, align: 'right', render: formatPct },
        { title: 'Nhóm dưới', dataIndex: 'lowerRate', width: 100, align: 'right', render: formatPct },
      ]} />}
    {item.wrongTexts?.length > 0 && <Table rowKey="text" size="small" pagination={false} dataSource={item.wrongTexts} columns={[
      { title: 'Câu trả lời sai phổ biến', dataIndex: 'text', render: (value) => `“${value}”` },
      { title: 'Số lần', dataIndex: 'count', width: 100, align: 'right' },
      { title: 'Tỉ lệ', dataIndex: 'rate', width: 90, align: 'right', render: formatPct },
    ]} />}
  </div>
}
