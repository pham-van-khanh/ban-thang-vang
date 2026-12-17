import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { draftService } from '@/services'
import { AdminNewSessionPage, AdminPage, AdminSessionPage } from '@/pages/AdminPages'
import { ExpiredPage } from '@/pages/ExpiredPage'
import { CurrentSessionPage, MatchDetailPage, PublicSessionPage } from '@/pages/PublicPages'

/**
 * Phân quyền theo đường dẫn (BR-RL-02):
 *  - "/"              → phiên hiện tại, CHỈ XEM (+ lịch sử trận khi không có phiên đang diễn ra)
 *  - "/m/:code"       → chi tiết một trận đã qua, CHỈ XEM
 *  - "/s/:code"       → xem; kèm "#k=token đội trưởng" thì pick được
 *  - "/admin/*"       → cần mã Admin
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<CurrentSessionPage />} />
        <Route path="/s/:code" element={<PublicSessionPage />} />
        <Route path="/m/:code" element={<MatchDetailPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/new" element={<AdminNewSessionPage />} />
        <Route path="/admin/s/:code" element={<AdminSessionPage />} />
        <Route path="/expired" element={<ExpiredPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
      {draftService.kind === 'mock' && !isLocalHost() && <MockModeBanner />}
    </BrowserRouter>
  )
}

const isLocalHost = () => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

/**
 * Bản deploy mà thiếu biến môi trường Supabase sẽ rơi về mock (dữ liệu chỉ trong trình duyệt này).
 * Hiện cảnh báo rõ ràng để Admin không tưởng nhầm là đã chạy thật.
 */
function MockModeBanner() {
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[60] bg-red-600 px-3 py-1.5 text-center text-xs font-semibold text-white">
      Chế độ DEMO: chưa kết nối Supabase, dữ liệu chỉ lưu trên trình duyệt này. Admin: kiểm tra biến môi trường VITE_DATA_SOURCE=supabase trên Vercel rồi Redeploy.
    </div>
  )
}
