#!/usr/bin/env bash
# Integration test vào Supabase LOCAL (cần Docker + `npx supabase start`).
# Chỉ dùng khóa demo công khai của môi trường local — KHÔNG dùng cho production.
set -euo pipefail
cd "$(dirname "$0")/.."

DB_CONTAINER="${SUPABASE_TEST_DB_CONTAINER:-supabase_db_btv}"
ADMIN_KEY="${SUPABASE_TEST_ADMIN_KEY:-local-admin-key-123456}"
# JWT anon mặc định của Supabase CLI (local, công khai trong tài liệu Supabase)
LOCAL_ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"

docker exec "$DB_CONTAINER" psql -U postgres -qAt -v key="$ADMIN_KEY" -c "" >/dev/null
docker exec -i "$DB_CONTAINER" psql -U postgres -qAt -v key="$ADMIN_KEY" <<'SQL'
insert into public.club_settings (admin_key_hash) values (extensions.digest(:'key', 'sha256'))
on conflict (id) do update set admin_key_hash = excluded.admin_key_hash;
SQL

SUPABASE_TEST_URL="${SUPABASE_TEST_URL:-http://127.0.0.1:54321}" \
SUPABASE_TEST_ANON_KEY="${SUPABASE_TEST_ANON_KEY:-$LOCAL_ANON}" \
SUPABASE_TEST_ADMIN_KEY="$ADMIN_KEY" \
SUPABASE_TEST_DB_CONTAINER="$DB_CONTAINER" \
  npx vitest run src/services/supabase "$@"
