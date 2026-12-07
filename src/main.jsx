import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App as AntApp, ConfigProvider, theme } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import AppProvider from './context/AppProvider'
import { store } from './redux/store'
import 'antd/dist/reset.css'
import './index.css'
import './pages/student.css'
import './notice.css'
import App from './App.jsx'
import NotifyBridge from './utils/NotifyBridge'

dayjs.locale('vi')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ConfigProvider
      locale={viVN}
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: '#00796b',   // To-be T26: đậm hơn #26a69a để chữ trắng/chữ màu đạt tương phản 4.5:1 (WCAG 2.2 AA)
          colorInfo: '#00796b',
          colorLink: '#00796b',
          colorTextBase: '#16263a',
          colorBgLayout: '#f3f6fa',
          borderRadius: 10,
          fontFamily: "Inter, 'Segoe UI', Roboto, sans-serif",
        },
        components: {
          Table: { headerBg: '#f1f5f9', headerColor: '#334155', borderColor: '#e8edf3', rowHoverBg: '#f8fafc' },
          Button: { fontWeight: 500 },
          Modal: { titleFontSize: 18 },
        },
      }}
    >
      {/* div.ant-app tự đặt cỡ chữ/font; giữ kế thừa từ :root như trước khi có App */}
      <AntApp notification={{ placement: 'top', duration: 6, maxCount: 3 }}
        style={{ color: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', fontFamily: 'inherit' }}>
        <NotifyBridge />
        <Provider store={store}>
          <AppProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </AppProvider>
        </Provider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
)
