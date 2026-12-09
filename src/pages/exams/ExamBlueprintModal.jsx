import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Col, Input, InputNumber, Modal, Row, Select, Space, Table, Tag, Tooltip, Typography } from 'antd'
import { ExperimentOutlined, MinusSquareOutlined, PlusSquareOutlined, ReloadOutlined, RobotOutlined, SaveOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { createBlueprintVariants, getBlueprint, getBlueprintCells, previewBlueprint, saveBlueprint } from '../../services/examService'
import { blueprintErrorMessage, blueprintPayload, blueprintProblem, candidateMap, cellHint, cellKey, cellStat, codesProblem,
  countsFromCells, countsTotal, formatP, formatShare, MAX_VARIANTS, planSpread, shortageText, swapChoices, swapQuestion,
  variantOverlaps, variantsPayload, warningText } from '../../services/blueprintView'
import AiQuestionDraftModal from '../questions/AiQuestionDraftModal'

const randomSeed = () => Math.floor(Math.random() * 1_000_000) + 1
const paramsOf = (bp) => ({ targetP: bp?.targetP ?? null, exposureDays: bp?.exposureDays ?? 365, allowExposed: Boolean(bp?.allowExposed),
  variantCount: bp?.variantCount ?? 1, maxOverlapPercent: bp?.maxOverlapPercent ?? null })
const sameDraft = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// To-be T29 (Q29-1…8): ma trận chương × mức độ → bộ chọn câu tạo nhiều mã đề cân bằng độ khó, tránh câu đã lộ; giảng viên xem
// trước, đổi câu lẻ trong ô, đặt mã rồi tạo các mã đề nháp trong một lần. Bài đã công khai chỉ xem (server khóa 409).
export default function ExamBlueprintModal({ exam, existingCodes, subjectName, onClose, onCreated }) {
  const [blueprint, setBlueprint] = useState(null)
  const [cellsView, setCellsView] = useState(null)
  const [counts, setCounts] = useState({})
  const [params, setParams] = useState(paramsOf(null))
  const [saved, setSaved] = useState(null)   // { counts, params } đã lưu — xem trước dùng ma trận đã lưu
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [seed, setSeed] = useState(randomSeed)
  const [preview, setPreview] = useState(null)
  const [variants, setVariants] = useState([])
  const [codes, setCodes] = useState([])
  const [draftCell, setDraftCell] = useState(null)
  const requestRef = useRef(0)
  const previewRef = useRef(0)   // chỉ nhận kết quả xem trước mới nhất; lưu ma trận làm mất hiệu lực xem trước đang chạy

  const loadCells = useCallback(async (days) => {
    const value = await getBlueprintCells(exam.id, days)
    setCellsView(value)
  }, [exam.id])

  const load = useCallback(async () => {
    const id = ++requestRef.current
    setLoading(true); setError('')
    try {
      const bp = await getBlueprint(exam.id)
      const cells = await getBlueprintCells(exam.id, bp.exposureDays)
      if (id !== requestRef.current) return
      const c = countsFromCells(bp.cells), p = paramsOf(bp)
      setBlueprint(bp); setCellsView(cells); setCounts(c); setParams(p); setSaved(bp.exists ? { counts: c, params: p } : null)
    } catch (failure) { if (id === requestRef.current) setError(blueprintErrorMessage(failure)) }
    finally { if (id === requestRef.current) setLoading(false) }
  }, [exam.id])
  useEffect(() => { load() }, [load])

  const locked = (blueprint?.examStatus ?? exam.status) === 1
  const dirty = !saved || !sameDraft(saved.counts, counts) || !sameDraft(saved.params, params)
  const total = countsTotal(counts)
  const chapters = cellsView?.chapters || []
  const levels = cellsView?.levels || []
  const rows = [...chapters.map((c) => ({ key: c.id, id: c.id, name: c.name })), { key: 'any', id: null, name: 'Mọi chương' }]

  async function save() {
    const problem = blueprintProblem(counts, exam.numberOfQuestions, params)
    if (problem) { setError(problem); return }
    previewRef.current += 1
    setBusy('save'); setError(''); setNotice('')
    try {
      const bp = await saveBlueprint(exam.id, blueprintPayload(counts, params))
      const c = countsFromCells(bp.cells), p = paramsOf(bp)
      setBlueprint(bp); setCounts(c); setParams(p); setSaved({ counts: c, params: p }); setNotice('Đã lưu ma trận.')
      setPreview(null); setVariants([])
    } catch (failure) { setError(blueprintErrorMessage(failure)) }
    finally { setBusy('') }
  }

  async function runPreview(nextSeed) {
    const value = nextSeed ?? seed
    const id = ++previewRef.current
    setSeed(value); setBusy('preview'); setError(''); setNotice('')
    try {
      const plan = await previewBlueprint(exam.id, value)
      if (id !== previewRef.current) return
      setPreview(plan); setVariants(plan.variants); setCodes(plan.variants.map((v) => v.suggestedCode))
    } catch (failure) { if (id === previewRef.current) setError(blueprintErrorMessage(failure)) }
    finally { if (id === previewRef.current) setBusy('') }
  }

  async function create() {
    const problem = codesProblem(codes, existingCodes)
    if (problem) { setError(problem); return }
    setBusy('create'); setError(''); setNotice('')
    try {
      await createBlueprintVariants(exam.id, variantsPayload(variants, codes))
      setNotice(`Đã tạo ${variants.length} mã đề ở trạng thái nháp.`)
      setPreview(null); setVariants([])
      onCreated?.()
    } catch (failure) { setError(blueprintErrorMessage(failure)) }
    finally { setBusy('') }
  }

  function swap(variantIndex, cellIndex, oldId, newId) {
    setVariants((list) => list.map((v) => (v.index === variantIndex ? swapQuestion(v, cellIndex, oldId, newId, preview.candidates) : v)))
  }

  const byId = candidateMap(preview?.candidates)
  const overlaps = variantOverlaps(variants)
  const spread = planSpread(variants)
  const setParam = (name) => (value) => setParams((old) => ({ ...old, [name]: value }))

  return <Modal title={`Ma trận đề: ${exam.name}`} open onCancel={onClose} footer={null} width={1100} destroyOnHidden className="t29-contrast">
    {locked && <Alert type="info" showIcon className="page-alert" title="Bài thi đã công khai: chỉ xem ma trận, không sửa hay tạo mã đề." />}
    {error && <Alert type="error" showIcon title={error} className="page-alert" data-testid="blueprint-error" />}
    {notice && <Alert type="success" showIcon title={notice} className="page-alert" data-testid="blueprint-notice" />}
    <Typography.Paragraph type="secondary">
      Nhập số câu cho từng ô chương × mức độ (tổng = {exam.numberOfQuestions} câu của bài thi; mỗi câu {formatP(exam.maximmumMark / exam.numberOfQuestions)} điểm).
      Dưới mỗi ô: số câu đang hoạt động, số câu đã lộ trong {cellsView?.exposureDays ?? params.exposureDays} ngày, p trung bình thực nghiệm
      (cần ≥ {cellsView?.minAnswers ?? 10} lượt thi; chưa đủ dùng p trung bình của mức độ).
    </Typography.Paragraph>
    <Table rowKey="key" size="small" loading={loading} pagination={false} dataSource={rows} scroll={{ x: 160 + levels.length * 150 }}
      data-testid="blueprint-grid" columns={[
        { title: 'Chương', dataIndex: 'name', fixed: 'left', width: 180, render: (v, row) => row.id == null ? <em>{v}</em> : v },
        ...levels.map((level) => ({ title: level.name, key: `l${level.id}`, width: 150, render: (_, row) => {
          const key = cellKey(row.id, level.id), stat = cellStat(cellsView, row.id, level.id)
          const short = (counts[key] || 0) > (stat?.available ?? 0)
          return <div className="blueprint-cell">
            <InputNumber size="small" min={0} max={500} precision={0} value={counts[key] || null} placeholder="0" disabled={locked}
              aria-label={`Số câu ${row.name} / ${level.name}`} status={short ? 'error' : undefined}
              onChange={(value) => setCounts((old) => ({ ...old, [key]: value || 0 }))} />
            <div className={short ? 'blueprint-cell__hint blueprint-cell__hint--short' : 'blueprint-cell__hint'}>{cellHint(stat)}</div>
          </div>
        } })),
      ]} />
    <Typography.Paragraph className="mt-2" data-testid="blueprint-total">
      Tổng: <strong>{total}</strong> / {exam.numberOfQuestions} câu{total !== exam.numberOfQuestions && <Tag color="red" className="ml-2">Chưa khớp số câu</Tag>}
    </Typography.Paragraph>
    <Row gutter={12} align="bottom">
      <Col><div className="field-label">p mục tiêu<br />
        <InputNumber min={0} max={1} step={0.05} value={params.targetP} placeholder="Tự động" disabled={locked} aria-label="p mục tiêu"
          onChange={setParam('targetP')} /></div></Col>
      <Col><div className="field-label">Số mã đề<br />
        <InputNumber min={1} max={MAX_VARIANTS} precision={0} value={params.variantCount} disabled={locked} aria-label="Số mã đề"
          onChange={setParam('variantCount')} /></div></Col>
      <Col><div className="field-label">Coi là lộ nếu thi trong (ngày)<br />
        <InputNumber min={0} max={3650} precision={0} value={params.exposureDays} disabled={locked} aria-label="Số ngày lộ đề"
          onChange={setParam('exposureDays')} /></div></Col>
      <Col><div className="field-label">% câu trùng tối đa giữa 2 mã<br />
        <InputNumber min={0} max={100} precision={0} value={params.maxOverlapPercent} placeholder="Không giới hạn" disabled={locked}
          aria-label="Phần trăm trùng tối đa" onChange={setParam('maxOverlapPercent')} /></div></Col>
      <Col><Checkbox checked={params.allowExposed} disabled={locked} onChange={(e) => setParam('allowExposed')(e.target.checked)}>
        Chấp nhận câu đã lộ (không cảnh báo)</Checkbox></Col>
    </Row>
    <div className="page-toolbar mt-2">
      <Button icon={<ReloadOutlined />} onClick={() => loadCells(params.exposureDays).catch((f) => setError(blueprintErrorMessage(f)))}>Tính lại số câu khả dụng</Button>
      {!locked && <Button type="primary" icon={<SaveOutlined />} loading={busy === 'save'} disabled={!dirty || Boolean(busy)} onClick={save}>Lưu ma trận</Button>}
      <Space.Compact>
        <InputNumber min={1} precision={0} value={seed} onChange={(v) => setSeed(v || 1)} aria-label="Seed" prefix="Seed" style={{ width: 150 }} />
        <Tooltip title={dirty ? 'Lưu ma trận trước khi xem trước' : 'Cùng seed cho cùng kết quả'}>
          <Button icon={<ExperimentOutlined />} loading={busy === 'preview'} disabled={dirty} onClick={() => runPreview()}>Xem trước</Button>
        </Tooltip>
        <Button icon={<ThunderboltOutlined />} disabled={dirty || busy === 'preview'} onClick={() => runPreview(randomSeed())}>Seed mới</Button>
      </Space.Compact>
    </div>
    {preview && <div className="blueprint-preview" data-testid="blueprint-preview">
      <Typography.Paragraph>
        p mục tiêu {formatP(preview.targetP)} · chênh p giữa các mã đề {formatP(spread)} (ngưỡng {formatP(preview.maxPSpread)}) · seed {preview.seed}
        {preview.candidatesTruncated && <span className="muted"> · chỉ tải 3000 câu ứng viên để đổi tay</span>}
      </Typography.Paragraph>
      {preview.warnings.map((w) => <Alert key={w} type="warning" showIcon title={warningText(w)} className="page-alert" />)}
      {preview.shortages.length > 0 && <Alert type="error" showIcon className="page-alert" data-testid="blueprint-shortages"
        title="Không đủ câu cho ma trận"
        description={<ul className="blueprint-shortages">{preview.shortages.map((s) => <li key={cellKey(s.chapterId, s.questionLevelId)}>
          {shortageText(s)}{' '}
          {!locked && <Button size="small" icon={<RobotOutlined />} onClick={() => setDraftCell(s)}>AI soạn nháp</Button>}
        </li>)}</ul>} />}
      {variants.length > 0 && <>
        <Table rowKey="index" size="small" pagination={false} dataSource={variants} data-testid="blueprint-variants"
          expandable={{
            // Nút mở rộng có tên cho trình đọc màn hình (axe button-name)
            expandIcon: ({ expanded, onExpand, record }) => <Button size="small" type="text" aria-expanded={expanded}
              aria-label={`${expanded ? 'Ẩn' : 'Xem'} câu của mã đề ${record.index + 1}`}
              icon={expanded ? <MinusSquareOutlined /> : <PlusSquareOutlined />} onClick={(e) => onExpand(record, e)} />,
            expandedRowRender: (variant) => <ol className="blueprint-variant">
            {variant.cells.map((ids, cellIndex) => {
              const cell = preview.blueprintCells[cellIndex]
              const cellName = `${chapters.find((c) => c.id === cell.chapterId)?.name || 'Mọi chương'} / ${levels.find((l) => l.id === cell.questionLevelId)?.name || ''}`
              return ids.map((id) => {
                const q = byId.get(id)
                const choices = locked ? [] : swapChoices(variant, cell, id, preview.candidates)
                return <li key={`${cellIndex}-${id}`}>
                  <span className="muted">[{cellName}]</span> {q?.content || `#${id}`}{' '}
                  <span className="muted">p {formatP(q?.p)}{q?.hasData ? '' : ' (ước lượng)'}</span>
                  {q?.exposed && <Tag color="volcano" className="ml-2">Đã lộ</Tag>}
                  {q?.aiOrigin && <Tag color="purple" className="ml-2">AI</Tag>}
                  {q?.groupId != null && <Tag color="blue" className="ml-2">Đoạn</Tag>}
                  {choices.length > 0 && <Select size="small" className="ml-2" style={{ width: 260 }} placeholder="Đổi câu…" value={null}
                    aria-label={`Đổi câu ${id} của mã đề ${variant.index + 1}`} showSearch={{ optionFilterProp: 'label' }}
                    options={choices.slice(0, 50).map((c) => ({ value: c.id, label: `#${c.id} p ${formatP(c.p)}${c.exposed ? ' · đã lộ' : ''} — ${c.content}` }))}
                    onChange={(newId) => swap(variant.index, cellIndex, id, newId)} />}
                </li>
              })
            })}
          </ol> }}
          columns={[
            { title: 'Mã đề', key: 'code', width: 160, render: (_, v, i) => <Input size="small" maxLength={50} value={codes[i]} disabled={locked}
              aria-label={`Mã đề ${i + 1}`} onChange={(e) => setCodes((old) => old.map((c, j) => (j === i ? e.target.value : c)))} /> },
            { title: 'Số câu', key: 'n', width: 80, align: 'right', render: (_, v) => v.questionIds.length },
            { title: 'p trung bình', dataIndex: 'meanP', width: 110, align: 'right', render: formatP },
            { title: 'Câu có dữ liệu', dataIndex: 'dataShare', width: 120, align: 'right', render: formatShare },
            { title: 'Câu đã lộ', key: 'exposed', width: 100, align: 'right', render: (_, v) => v.exposedIds.length },
            { title: '', key: 'edited', render: (_, v) => v.edited ? <Tag>Đã đổi tay</Tag> : null },
          ]} />
        {overlaps.length > 0 && <Typography.Paragraph type="secondary" className="mt-2">
          Câu trùng giữa các mã đề: {overlaps.filter((o) => o.shared > 0).map((o) => `${codes[o.a] || o.a + 1}–${codes[o.b] || o.b + 1}: ${o.shared} câu (${o.percent}%)`).join(' · ') || 'không có'}
        </Typography.Paragraph>}
        {!locked && <div className="page-toolbar mt-2">
          <Button type="primary" loading={busy === 'create'} onClick={create} data-testid="blueprint-create">
            Tạo {variants.length} mã đề (nháp)</Button>
          <span className="muted">Mã đề tạo ở trạng thái nháp; điểm mỗi câu chia đều. Vẫn sửa được ở danh sách mã đề.</span>
        </div>}
      </>}
    </div>}
    {draftCell && <AiQuestionDraftModal key={cellKey(draftCell.chapterId, draftCell.questionLevelId)} open subjectId={exam.subjectId}
      subjectName={subjectName} chapters={chapters} levels={levels}
      initial={{ chapterId: draftCell.chapterId ?? undefined, questionLevelId: draftCell.questionLevelId,
        count: Math.min(5, Math.max(1, draftCell.needed - draftCell.available)) }}
      onClose={() => setDraftCell(null)} onDone={() => {}} />}
  </Modal>
}
