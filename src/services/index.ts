import { createClient } from '@supabase/supabase-js'
import type { DevTools, DraftService } from './draftService'
import { MockDevTools, MockDraftService } from './mock/mockDraftService'
import { SupabaseDraftService } from './supabase/supabaseDraftService'

/**
 * Chọn implementation theo VITE_DATA_SOURCE:
 *  - `mock` (mặc định): server giả lập trong trình duyệt — chỉ dùng thử trên 1 máy.
 *  - `supabase`: backend thật — cần VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (chỉ anon key!).
 */
function createService(): DraftService {
  const source = import.meta.env.VITE_DATA_SOURCE ?? 'mock'
  if (source === 'supabase') {
    const url = import.meta.env.VITE_SUPABASE_URL
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
    if (!url || !anonKey) throw new Error('Thiếu VITE_SUPABASE_URL hoặc VITE_SUPABASE_ANON_KEY')
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    return new SupabaseDraftService(client)
  }
  return new MockDraftService()
}

export const draftService: DraftService = createService()
/** Dev Panel chỉ có ở mock — production không có cửa hậu nào. */
export const devTools: DevTools | null = draftService.kind === 'mock' ? new MockDevTools() : null
export type * from './draftService'
