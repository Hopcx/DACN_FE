import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Empty, Modal, Spin, Typography } from 'antd'
import ItemQualityDetail, { ItemFlags } from '../../components/analysis/ItemQualityDetail'
import { getApiError } from '../../api/response'
import { getQuestionStatistics } from '../../services/questionService'

// To-be T22 (Q22-4): thống kê chất lượng của một câu trong ngân hàng, trên mọi lượt thi đã chốt và chưa hủy.
export default function QuestionStatisticsModal({ question, onClose }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const requestRef = useRef(0)

  const load = useCallback(async () => {
    if (!question) return
    const requestId = ++requestRef.current
    setLoading(true); setError(''); setData(null)
    try {
      const result = await getQuestionStatistics(question.id)
      if (requestId === requestRef.current) setData(result)
    } catch (failure) {
      if (requestId === requestRef.current) setError(getApiError(failure))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }, [question])
  useEffect(() => { load() }, [load])

  return <Modal title={question ? `Thống kê câu #${question.id}` : 'Thống kê câu'} open={Boolean(question)} onCancel={onClose}
    footer={null} width={860} destroyOnHidden>
    {error && <Alert type="error" showIcon title={error} className="page-alert" />}
    <Spin spinning={loading}>
      {data && !data.item && <Empty description="Câu chưa có trong lượt thi nào đã chốt." />}
      {data?.item && <>
        <Typography.Paragraph>
          {data.attemptCount} lượt thi ở {data.scheduleCount} lịch{data.attemptCount >= 2000 ? ' (2000 lượt gần nhất)' : ''} · <ItemFlags item={data.item} />
        </Typography.Paragraph>
        <ItemQualityDetail item={data.item} thresholds={data.thresholds} />
        <Typography.Paragraph type="secondary" className="mt-2">
          Gộp mọi lớp và lịch thi; điểm phần còn lại tính trong từng lượt. Số liệu cập nhật sau tối đa 5 phút.
        </Typography.Paragraph>
      </>}
    </Spin>
  </Modal>
}
