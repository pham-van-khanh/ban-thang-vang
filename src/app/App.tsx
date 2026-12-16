import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { AdminNewSessionPage, AdminPage, AdminSessionPage } from '@/pages/AdminPages'
import { ExpiredPage } from '@/pages/ExpiredPage'
import { CurrentSessionPage, PublicSessionPage } from '@/pages/PublicPages'

/**
 * Phân quyền theo đường dẫn (BR-RL-02):
 *  - "/"              → phiên hiện tại, CHỈ XEM
 *  - "/s/:code"       → xem; kèm "#k=token đội trưởng" thì pick được
 *  - "/admin/*"       → cần mã Admin
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<CurrentSessionPage />} />
        <Route path="/s/:code" element={<PublicSessionPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/new" element={<AdminNewSessionPage />} />
        <Route path="/admin/s/:code" element={<AdminSessionPage />} />
        <Route path="/expired" element={<ExpiredPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
    </BrowserRouter>
  )
}
