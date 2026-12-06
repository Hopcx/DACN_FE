import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Checkbox, Form, Input, Modal, Popconfirm, Select, Space, Table, Typography } from 'antd'
import { ArrowLeftOutlined, DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import PageHeader from '../../components/ui/PageHeader'
import PageCard from '../../components/ui/PageCard'
import StatusTag from '../../components/ui/StatusTag'
import { getChapters, getQuestionSubjects } from '../../services/questionService'
import { createMisconception, getMisconceptions, removeMisconception, updateMisconception } from '../../services/misconceptionService'
import { DESCRIPTION_MAX, misconceptionBody, misconceptionErrorMessage, NAME_MAX, statusLabel, validateMisconception } from '../../services/misconceptionView'
import { ROUTES } from '../../data/constants'

const STATUS_TONES = { 1: 'success', 0: 'warning', 255: 'default' }

// To-be T24 (Q24-1 a): danh mục "hiểu sai khái niệm" theo môn (có thể gắn chương). Đang được phương án dùng thì xóa = ẩn.
export default function MisconceptionCatalogPage() {
  const [form] = Form.useForm()
  const [subjects, setSubjects] = useState([])
  const [subjectId, setSubjectId] = useState(undefined)
  const [chapters, setChapters] = useState([])
  const [rows, setRows] = useState([])
  const [textSearch, setTextSearch] = useState('')
  const [includeHidden, setIncludeHidden] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null)   // null = đóng; {} = tạo mới; row = sửa
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const requestRef = useRef(0)

  useEffect(() => {
    getQuestionSubjects().then((value) => {
      setSubjects(value || [])
      setSubjectId((old) => old ?? value?.[0]?.id)
    }, (failure) => setError(misconceptionErrorMessage(failure)))
  }, [])
  useEffect(() => {
    if (!subjectId) return
    getChapters({ subjectId }).then((value) => setChapters(value || []), () => setChapters([]))
  }, [subjectId])

  const load = useCallback(async () => {
    if (!subjectId) return
    const requestId = ++requestRef.current
    setLoading(true); setError('')
    try {
      const value = await getMisconceptions(subjectId, { textSearch, includeHidden })
      if (requestId === requestRef.current) setRows(value || [])
    } catch (failure) { if (requestId === requestRef.current) setError(misconceptionErrorMessage(failure)) }
    finally { if (requestId === requestRef.current) setLoading(false) }
  }, [subjectId, textSearch, includeHidden])
  useEffect(() => { load() }, [load])

  function open(row) {
    setFormError('')
    setEditing(row || {})
    form.setFieldsValue(row ? { name: row.name, description: row.description || '', chapterId: row.chapterId ?? undefined, status: row.status === 0 || row.status === 255 ? row.status : 1 }
      : { name: '', description: '', chapterId: undefined, status: 1 })
  }

  async function submit(values) {
    const problem = validateMisconception(values)
    if (problem) { setFormError(problem); return }
    setSaving(true); setFormError('')
    try {
      const body = misconceptionBody({ ...values, subjectId })
      if (editing?.id) await updateMisconception(editing.id, body); else await createMisconception(body)
      setNotice(editing?.id ? 'Đã cập nhật hiểu sai.' : 'Đã tạo hiểu sai.')
      setEditing(null); load()
    } catch (failure) { setFormError(misconceptionErrorMessage(failure)) }
    finally { setSaving(false) }
  }

  async function remove(row) {
    setError(''); setNotice('')
    try {
      const result = await removeMisconception(row.id)
      setNotice(result === 'hidden' ? `"${row.name}" đang được dùng nên đã được ẩn.` : `Đã xóa "${row.name}".`)
      load()
    } catch (failure) { setError(misconceptionErrorMessage(failure)) }
  }

  const chapterOptions = chapters.filter((x) => x.status === 1 || x.id === editing?.chapterId).map((x) => ({ value: x.id, label: x.name }))
  return <section className="page-body">
    <PageHeader title="Danh mục hiểu sai"
      description="Các hiểu sai khái niệm thường gặp của từng môn. Gắn vào phương án sai trong ngân hàng câu để báo cáo lớp và gợi ý cho học viên."
      extra={<Link to={ROUTES.questions}><Button icon={<ArrowLeftOutlined />}>Ngân hàng câu hỏi</Button></Link>} />
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    {notice && <Alert type="success" showIcon title={notice} className="page-alert" closable onClose={() => setNotice('')} />}
    <PageCard>
      <div className="page-toolbar">
        <Space wrap>
          <Select aria-label="Môn học" style={{ minWidth: 240 }} placeholder="Chọn môn" value={subjectId} onChange={setSubjectId}
            options={subjects.map((x) => ({ value: x.id, label: x.name }))} />
          <Input.Search aria-label="Tìm hiểu sai" placeholder="Tìm theo tên" allowClear style={{ width: 240 }} onSearch={setTextSearch} />
          <Checkbox checked={includeHidden} onChange={(event) => setIncludeHidden(event.target.checked)}>Hiện cả mục đã ẩn</Checkbox>
        </Space>
        <div className="page-toolbar__end">
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Tải lại</Button>
          <Button type="primary" icon={<PlusOutlined />} disabled={!subjectId} onClick={() => open(null)}>Thêm hiểu sai</Button>
        </div>
      </div>
      <Table rowKey="id" size="small" loading={loading} dataSource={rows} pagination={{ pageSize: 20, showSizeChanger: false }}
        locale={{ emptyText: 'Môn này chưa có hiểu sai nào' }} columns={[
          { title: 'Hiểu sai', dataIndex: 'name', render: (value, row) => <div><strong>{value}</strong>
            {row.description && <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} className="mb-0">{row.description}</Typography.Paragraph>}</div> },
          { title: 'Chương', dataIndex: 'chapterName', width: 180, render: (value) => value || '—' },
          { title: 'Phương án đang gắn', dataIndex: 'optionCount', width: 150, align: 'right' },
          { title: 'Trạng thái', dataIndex: 'status', width: 120, render: (value) => <StatusTag tone={STATUS_TONES[value] || 'default'}>{statusLabel(value)}</StatusTag> },
          { title: 'Thao tác', key: 'actions', width: 170, render: (_, row) => <div className="page-actions">
            <Button size="small" icon={<EditOutlined />} onClick={() => open(row)}>Sửa</Button>
            {row.status !== 255 && <Popconfirm title={row.optionCount > 0 ? 'Hiểu sai đang được dùng — sẽ ẩn thay vì xóa. Tiếp tục?' : 'Xóa hiểu sai này?'}
              okText={row.optionCount > 0 ? 'Ẩn' : 'Xóa'} cancelText="Không" onConfirm={() => remove(row)}>
              <Button size="small" danger icon={<DeleteOutlined />} aria-label={`Xóa ${row.name}`} />
            </Popconfirm>}
          </div> },
        ]} />
    </PageCard>
    <Modal title={editing?.id ? 'Sửa hiểu sai' : 'Thêm hiểu sai'} open={editing != null} onCancel={() => setEditing(null)} destroyOnHidden
      okText="Lưu" cancelText="Hủy" confirmLoading={saving} onOk={() => form.submit()}>
      {formError && <Alert type="error" showIcon title={formError} className="page-alert" />}
      <Form form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="name" label="Tên hiểu sai" rules={[{ required: true, whitespace: true, message: 'Nhập tên hiểu sai' }]}>
          <Input maxLength={NAME_MAX} showCount placeholder="Ví dụ: Nhầm dấu khi chuyển vế" />
        </Form.Item>
        <Form.Item name="description" label="Mô tả / cách sửa (học viên thấy khi xem lại)">
          <Input.TextArea maxLength={DESCRIPTION_MAX} showCount autoSize={{ minRows: 2, maxRows: 6 }} />
        </Form.Item>
        <Form.Item name="chapterId" label="Chương (tùy chọn)">
          <Select allowClear placeholder="Không gắn chương" options={chapterOptions} />
        </Form.Item>
        <Form.Item name="status" label="Trạng thái">
          <Select options={[{ value: 1, label: editing?.status === 255 ? 'Khôi phục: đang dùng' : 'Đang dùng' },
            { value: 0, label: 'Tạm ngừng (không gắn mới, không gợi ý cho học viên)' },
            ...(editing?.status === 255 ? [{ value: 255, label: 'Đã ẩn (giữ nguyên)' }] : [])]} />
        </Form.Item>
      </Form>
    </Modal>
  </section>
}
