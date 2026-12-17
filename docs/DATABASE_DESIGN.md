# Database Design — Supabase PostgreSQL

> Phiên bản: 0.2 (v0.2: thêm danh sách đội + mã Admin chung của CLB; `session_access` chỉ còn token đội trưởng) — thiết kế, **chưa chạy trên Supabase**. Script SQL bên dưới là bản thiết kế. Script sẽ được tách thành migration và kiểm thử ở Phase 3.
> Nguyên tắc: RLS **deny-all**, mọi đọc/ghi đi qua RPC `SECURITY DEFINER` (xem [ARCHITECTURE.md §1, §9](ARCHITECTURE.md)).

> **v0.3 (17/12/2026)** — migration `20261217000001_free_mode_fifty_comments.sql`:
> - `draft_sessions.position_mode` (`FOLLOW` | `FREE`, BR-PM); enum `position_rule` thêm `FREE`.
> - `players.is_random` (người 50/50, BR-FF); `team_members.is_random` + `random_order` (kết quả quay); constraint `team_members_one_source`: mỗi dòng đến từ đúng một nguồn — đội trưởng, lượt pick (`turn_no`) hoặc quay 50/50.
> - `start_draft` quay 50/50 bằng `gen_random_bytes`; `make_pick` / `resolve_blocked` hiểu chế độ FREE.
> - Bảng `session_comments` (RLS deny-all, chỉ lưu hash của IP để giới hạn tốc độ) + RPC `list_comments`, `post_comment`, `delete_comment` + trigger realtime `comments:{session_id}`.

> **v0.4 (17/12/2026)** — migration `20261217000002_match_results_history.sql`:
> - `draft_sessions.match_result` (`HOME` | `AWAY` | `DRAW` | null) + `result_at`; ràng buộc: chỉ có khi `COMPLETED`, đi cặp với `result_at`.
> - `purge_expired` chỉ xóa phiên **chưa xong**; phiên COMPLETED giữ tới khi Admin xóa (BR-LC-07). Bình luận của phiên quá 48h bị bỏ `rate_key` / `ip_key` (2 cột này thành nullable).
> - Helper `app.find_viewable` (còn hạn hoặc COMPLETED) dùng cho `get_session`, `list_comments`. `get_session` chỉ nhận token đội trưởng khi còn hạn.
> - RPC mới: `set_match_result`, `delete_session`, `list_matches`, `get_player_stats` (gom theo `players.roster_member_id`, khách không tính). `reset_draft` xóa cả kết quả trận. `list_sessions` trả thêm `completedAt`, `matchResult`, `teams`.

> **v0.5 (17/12/2026)** — migration `20261217000003_captain_links_recovery.sql`: `session_access.token_enc` = `pgp_sym_encrypt(token, mã Admin, aes256)`. `create_session` / `rotate_captain_links` ghi thêm cột này; RPC `get_captain_links` giải mã bằng mã Admin gửi lên (sai mã / mã đã đổi / chưa có bản mã hóa → null). Xác thực đội trưởng vẫn chỉ dùng `token_hash`.

## 1. ERD

```mermaid
erDiagram
  roster_members ||--|{ roster_member_positions : "đá được"
  roster_members |o--o{ players : "sao chép vào phiên"
  formations ||--|{ formation_slots : "có"
  formations ||--o{ draft_sessions : "dùng"
  draft_sessions ||--|{ players : "gồm"
  draft_sessions ||--|| teams : "HOME"
  draft_sessions ||--|| teams : "AWAY"
  draft_sessions ||--|{ session_access : "token"
  draft_sessions ||--o{ draft_picks : "lịch sử"
  draft_sessions ||--o{ team_members : "đội hình"
  players ||--|{ player_positions : "đá được"
  player_positions ||--o| teams : "đội trưởng (player, position)"
  player_positions ||--o| team_members : "(player, position)"
  player_positions ||--o{ draft_picks : "(player, position)"
  teams ||--o{ team_members : "thành viên"
  teams ||--o{ draft_picks : "lượt của"

  draft_sessions {
    uuid id PK
    text code UK "10 ký tự, công khai"
    text match_name
    session_status status
    uuid formation_id FK
    team_side coin_winner "NULL = chưa tung"
    timestamptz coin_flipped_at
    int next_turn_no
    int free_position_turn_no
    completed_reason completed_reason
    timestamptz completed_at
    int version
    timestamptz created_at
    timestamptz expires_at "= created_at + 48h (trigger)"
  }
  formations {
    uuid id PK
    text code "2-3-1 | ... | CUSTOM"
    text name
    bool is_preset
  }
  formation_slots {
    uuid formation_id PK,FK
    position_code position PK
    smallint slot_count
  }
  club_settings {
    bool id PK "singleton"
    bytea admin_key_hash "SHA-256(mã Admin)"
  }
  roster_members {
    uuid id PK
    text full_name
    text nickname
    text avatar_url
    int sort_order
  }
  players {
    uuid id PK
    uuid session_id FK
    uuid roster_member_id FK "NULL = khách"
    text full_name
    text nickname
    text avatar_url
    int sort_order
  }
  player_positions {
    uuid session_id FK
    uuid player_id PK,FK
    position_code position PK
  }
  teams {
    uuid id PK
    uuid session_id FK
    team_side side "UK(session_id, side)"
    text name
    text color
    uuid captain_player_id FK
    position_code captain_position FK
  }
  team_members {
    uuid session_id PK
    uuid player_id PK "1 cầu thủ ↔ 1 đội / phiên"
    uuid team_id FK
    position_code position
    squad_role squad_role
    bool is_captain
    int turn_no
  }
  draft_picks {
    bigint id PK
    uuid session_id FK
    int turn_no "UK(session_id, turn_no)"
    int pair_no "generated"
    uuid team_id FK
    pick_action action "PICK | SKIP"
    uuid player_id "UK partial(session_id, player_id)"
    position_code position
    squad_role squad_role
    position_rule position_rule
    access_role actor
    timestamptz created_at
  }
  session_access {
    uuid id PK
    uuid session_id FK
    access_role role
    team_side side
    bytea token_hash UK "SHA-256"
    timestamptz revoked_at
  }
```

## 2. Kiểu dữ liệu

```sql
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_cron;
create schema if not exists app;            -- helper, KHÔNG expose qua PostgREST

create type public.session_status   as enum ('CREATED','WAITING','DRAFTING','COMPLETED');  -- EXPIRED là suy ra
create type public.team_side        as enum ('HOME','AWAY');
create type public.position_code    as enum ('GK','DF','MF','FW');
create type public.squad_role       as enum ('STARTER','SUB');
create type public.pick_action      as enum ('PICK','SKIP');
create type public.position_rule    as enum ('LEADER_CHOICE','FOLLOW','FREE_BY_ADMIN');
create type public.access_role      as enum ('ADMIN','CAPTAIN');
create type public.completed_reason as enum ('ALL_PICKED','ADMIN_ENDED');
```

## 3. Bảng

```sql
-- ===== CLB (v0.2) =====
-- Một dòng duy nhất: mã Admin chung (BR-RL-08). Seed lúc triển khai từ biến môi trường của CI, không có UI "đặt mã lần đầu".
create table public.club_settings (
  id              boolean primary key default true check (id),   -- singleton
  admin_key_hash  bytea not null
);

-- Danh sách đội (BR-RO-01) — không phải danh sách tham gia.
create table public.roster_members (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (char_length(btrim(full_name)) between 1 and 60),
  nickname    text check (nickname is null or char_length(nickname) <= 30),
  avatar_url  text check (avatar_url is null or avatar_url ~* '^https://'),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create table public.roster_member_positions (
  member_id uuid not null references public.roster_members(id) on delete cascade,
  position  public.position_code not null,
  primary key (member_id, position)
);

-- ===== Phiên =====
-- Sơ đồ: preset dùng chung (is_preset=true); custom tạo riêng cho từng phiên, cron dọn khi không còn tham chiếu.
create table public.formations (
  id         uuid primary key default gen_random_uuid(),
  code       text not null,
  name       text not null,
  is_preset  boolean not null default false
);
create unique index formations_preset_code on public.formations (code) where is_preset;

create table public.formation_slots (
  formation_id uuid not null references public.formations(id) on delete cascade,
  position     public.position_code not null,
  slot_count   smallint not null check (slot_count between 0 and 7),
  primary key (formation_id, position)
);
-- Tổng = 7 và GK = 1 (BR-FM-03): kiểm tra trong RPC vì đây là ràng buộc nhiều dòng.

create table public.draft_sessions (
  id                    uuid primary key default gen_random_uuid(),
  code                  text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  match_name            text not null check (char_length(btrim(match_name)) between 1 and 80),
  status                public.session_status not null default 'CREATED',
  formation_id          uuid not null references public.formations(id),
  coin_winner           public.team_side,
  coin_flipped_at       timestamptz,
  next_turn_no          int not null default 1 check (next_turn_no >= 1),
  free_position_turn_no int,
  completed_reason      public.completed_reason,
  completed_at          timestamptz,
  version               int not null default 1,
  created_at            timestamptz not null default now(),
  expires_at            timestamptz not null,                      -- set bởi trigger (§4)
  constraint coin_pair      check ((coin_winner is null) = (coin_flipped_at is null)),
  constraint draft_has_coin check (status not in ('DRAFTING','COMPLETED') or coin_winner is not null),
  constraint completed_pair check ((status = 'COMPLETED') = (completed_at is not null))
);
create index draft_sessions_expires_at on public.draft_sessions (expires_at);   -- cron dọn dẹp

create table public.players (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.draft_sessions(id) on delete cascade,
  full_name   text not null check (char_length(btrim(full_name)) between 1 and 60),
  nickname    text check (nickname is null or char_length(nickname) <= 30),
  avatar_url  text check (avatar_url is null or avatar_url ~* '^https://'),
  sort_order  int not null default 0,
  roster_member_id uuid references public.roster_members(id) on delete set null,  -- NULL = khách (BR-RO-04)
  unique (session_id, id),                               -- đích cho FK tổ hợp
  unique (session_id, roster_member_id)                  -- 1 thành viên tối đa 1 lần / phiên
);
create index players_session on public.players (session_id, sort_order);

create table public.player_positions (
  session_id uuid not null,
  player_id  uuid not null,
  position   public.position_code not null,
  primary key (player_id, position),
  unique (session_id, player_id, position),             -- đích cho FK (session, player, position)
  foreign key (session_id, player_id) references public.players(session_id, id) on delete cascade
);

create table public.teams (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references public.draft_sessions(id) on delete cascade,
  side              public.team_side not null,
  name              text not null check (char_length(btrim(name)) between 1 and 24),
  color             text not null check (color ~* '^#[0-9a-f]{6}$'),
  captain_player_id uuid not null,
  captain_position  public.position_code not null,
  unique (session_id, side),                             -- đúng 2 đội / phiên
  unique (session_id, id),
  unique (session_id, captain_player_id),                -- BR-CP-01: không chung đội trưởng
  -- BR-CP-02: vị trí đội trưởng phải nằm trong vị trí đã đăng ký
  foreign key (session_id, captain_player_id, captain_position)
    references public.player_positions(session_id, player_id, position)
);
create unique index teams_name_unique  on public.teams (session_id, lower(name));
create unique index teams_color_unique on public.teams (session_id, lower(color));

-- Đội hình hiện tại (bảng materialized từ draft_picks + đội trưởng để truy vấn và ràng buộc nhanh).
create table public.team_members (
  session_id  uuid not null,
  player_id   uuid not null,
  team_id     uuid not null,
  position    public.position_code not null,
  squad_role  public.squad_role not null,
  is_captain  boolean not null default false,
  turn_no     int,
  primary key (session_id, player_id),                   -- ⭐ BR-PL-05: 1 cầu thủ chỉ thuộc 1 đội / phiên
  foreign key (session_id, team_id) references public.teams(session_id, id) on delete cascade,
  foreign key (session_id, player_id, position)
    references public.player_positions(session_id, player_id, position) on delete cascade,
  check (is_captain = (turn_no is null)),
  check (not is_captain or squad_role = 'STARTER')
);
create index team_members_slots on public.team_members (session_id, team_id, position, squad_role);

create table public.draft_picks (
  id            bigint generated always as identity primary key,
  session_id    uuid not null references public.draft_sessions(id) on delete cascade,
  turn_no       int not null check (turn_no >= 1),
  pair_no       int generated always as ((turn_no + 1) / 2) stored,
  team_id       uuid not null,
  action        public.pick_action not null,
  player_id     uuid,
  position      public.position_code,
  squad_role    public.squad_role,
  position_rule public.position_rule,
  actor         public.access_role not null,
  created_at    timestamptz not null default now(),
  unique (session_id, turn_no),                          -- ⭐ chống 2 pick cùng lượt
  foreign key (session_id, team_id) references public.teams(session_id, id) on delete cascade,
  foreign key (session_id, player_id, position)          -- MATCH SIMPLE: bỏ qua khi SKIP (player_id NULL)
    references public.player_positions(session_id, player_id, position) on delete cascade,
  check ((action = 'PICK') = (player_id is not null and position is not null
                              and squad_role is not null and position_rule is not null))
);
-- ⭐ chống double pick (BR-PL-04): mỗi cầu thủ tối đa 1 lượt PICK / phiên
create unique index draft_picks_player_once on public.draft_picks (session_id, player_id) where player_id is not null;

-- Token ĐỘI TRƯỞNG của từng phiên (Admin dùng mã chung trong club_settings — v0.2).
create table public.session_access (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.draft_sessions(id) on delete cascade,
  role        public.access_role not null default 'CAPTAIN' check (role = 'CAPTAIN'),
  side        public.team_side not null,
  token_hash  bytea not null unique,                     -- SHA-256(token); token gốc không lưu
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
-- Mỗi đội chỉ 1 token còn hiệu lực (rotate = revoke cũ + insert mới)
create unique index session_access_active on public.session_access (session_id, side) where revoked_at is null;
```

### Bảng tóm tắt khóa & index

| Bảng | PK | Unique | FK chính | Index |
|---|---|---|---|---|
| draft_sessions | id | code | formation_id | expires_at |
| formations | id | code (preset) | — | — |
| formation_slots | (formation_id, position) | — | formations | — |
| players | id | (session_id, id) | draft_sessions | (session_id, sort_order) |
| player_positions | (player_id, position) | (session_id, player_id, position) | players (tổ hợp) | — |
| teams | id | (session_id, side), (session_id, captain_player_id), lower(name), lower(color) | player_positions (đội trưởng + vị trí) | — |
| team_members | **(session_id, player_id)** | — | teams, player_positions | (session_id, team_id, position, squad_role) |
| draft_picks | id | **(session_id, turn_no)**, **(session_id, player_id) partial** | teams, player_positions | — |
| session_access | id | token_hash; (session_id, role, side) active | draft_sessions | — |

## 4. Trigger

```sql
create function app.raise(p_code text) returns void language plpgsql as $$
begin raise exception using errcode = 'P0001', message = p_code; end $$;

-- BR-LC-02: expires_at luôn = created_at + 48h; không cho sửa created_at.
-- (Không dùng generated column vì timestamptz + interval là STABLE, không phải IMMUTABLE.)
create function app.enforce_expiry() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.created_at is distinct from old.created_at then
    perform app.raise('INVALID_STATE');
  end if;
  new.expires_at := new.created_at + interval '48 hours';
  return new;
end $$;
create trigger draft_sessions_expiry before insert or update on public.draft_sessions
  for each row execute function app.enforce_expiry();

-- Realtime: phát tín hiệu khi version tăng (signal + refetch).
create function app.broadcast_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('version', new.version), 'changed', 'draft:' || new.id::text, false);
  return null;
end $$;
create trigger draft_sessions_broadcast after update of version on public.draft_sessions
  for each row execute function app.broadcast_change();
```

## 5. Row Level Security & quyền

```sql
alter table public.draft_sessions   enable row level security;
alter table public.formations       enable row level security;
alter table public.formation_slots  enable row level security;
alter table public.players          enable row level security;
alter table public.player_positions enable row level security;
alter table public.teams            enable row level security;
alter table public.team_members     enable row level security;
alter table public.draft_picks      enable row level security;
alter table public.session_access   enable row level security;
-- KHÔNG tạo policy nào cho anon/authenticated ⇒ mọi SELECT/INSERT/UPDATE/DELETE trực tiếp bị từ chối.

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public;
grant execute on function
  public.verify_admin(text), public.get_roster(text), public.save_roster(text, jsonb), public.list_sessions(text),
  public.get_current_session(),
  public.create_session(text, jsonb), public.get_session(text, text), public.update_setup(text, text, jsonb),
  public.open_waiting_room(text, text), public.reopen_setup(text, text), public.rotate_captain_links(text, text),
  public.flip_coin(text, text), public.start_draft(text, text), public.make_pick(text, text, uuid, public.position_code, int),
  public.resolve_blocked(text, text, text, int), public.reset_draft(text, text), public.end_draft(text, text)
to anon, authenticated;
```

Chống race condition gồm 3 lớp:
1. **`SELECT … FOR UPDATE`** trên dòng `draft_sessions`: mọi mutation của một phiên chạy tuần tự.
2. **`p_expected_turn_no`** phải bằng `next_turn_no`: request đến muộn hoặc gửi trùng bị từ chối với `STALE_TURN`.
3. **Unique constraint** `(session_id, turn_no)`, `(session_id, player_id)` trên `draft_picks` và PK `(session_id, player_id)` trên `team_members`: lớp phòng thủ cuối, kể cả khi code RPC có lỗi.

## 6. RPC functions

### 6.1 Helper xác thực

```sql
-- Mã Admin chung của CLB (BR-RL-08).
create function app.is_admin(p_key text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.club_settings
                 where admin_key_hash = extensions.digest(coalesce(p_key, ''), 'sha256')) $$;

create function app.require_admin(p_key text) returns void language plpgsql as $$
begin if not app.is_admin(p_key) then perform app.raise('FORBIDDEN'); end if; end $$;

-- Khóa phiên + xác định token đội trưởng. Mọi RPC ghi của phiên gọi hàm này đầu tiên;
-- RPC của Admin gọi thêm app.require_admin(p_token).
create function app.lock_session(p_code text, p_token text, out s public.draft_sessions, out acc public.session_access)
language plpgsql security definer set search_path = '' as $$
begin
  select * into s from public.draft_sessions where code = upper(p_code) for update;
  if not found then perform app.raise('NOT_FOUND'); end if;
  if now() >= s.expires_at then perform app.raise('SESSION_EXPIRED'); end if;
  select * into acc from public.session_access
   where session_id = s.id and revoked_at is null
     and token_hash = extensions.digest(coalesce(p_token, ''), 'sha256');
  -- không tìm thấy ⇒ acc NULL ⇒ không phải đội trưởng
end $$;

create function app.other_side(s public.team_side) returns public.team_side language sql immutable as $$
  select case s when 'HOME' then 'AWAY'::public.team_side else 'HOME'::public.team_side end $$;
```

### 6.2 `make_pick` — transaction pick (đặc tả: `src/domain/draftEngine.ts › applyPick`)

```sql
create function public.make_pick(
  p_code text, p_token text, p_player_id uuid, p_position public.position_code, p_expected_turn_no int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_s public.draft_sessions; v_acc public.session_access;
  v_turn int; v_is_leader bool; v_side public.team_side; v_team_id uuid;
  v_required public.position_code; v_rule public.position_rule;
  v_starters int; v_slots int; v_role public.squad_role; v_remaining int;
begin
  select s, acc into v_s, v_acc from app.lock_session(p_code, p_token);        -- (1) khóa + hạn phiên
  if v_acc.role is distinct from 'CAPTAIN' then perform app.raise('FORBIDDEN'); end if;
  if v_s.status <> 'DRAFTING' then perform app.raise('INVALID_STATE'); end if;

  v_turn      := v_s.next_turn_no;
  v_is_leader := v_turn % 2 = 1;
  v_side      := case when v_is_leader then v_s.coin_winner else app.other_side(v_s.coin_winner) end;
  if p_expected_turn_no <> v_turn then perform app.raise('STALE_TURN'); end if;   -- (2) chống double submit
  if v_acc.side <> v_side       then perform app.raise('NOT_YOUR_TURN'); end if;   -- (3) đúng lượt

  -- (4) cầu thủ hợp lệ
  if not exists (select 1 from public.players where id = p_player_id and session_id = v_s.id) then
    perform app.raise('PLAYER_NOT_FOUND'); end if;
  if exists (select 1 from public.teams where session_id = v_s.id and captain_player_id = p_player_id) then
    perform app.raise('PLAYER_IS_CAPTAIN'); end if;
  if exists (select 1 from public.team_members where session_id = v_s.id and player_id = p_player_id) then
    perform app.raise('PLAYER_ALREADY_PICKED'); end if;
  if not exists (select 1 from public.player_positions where player_id = p_player_id and position = p_position) then
    perform app.raise('POSITION_NOT_PLAYABLE'); end if;

  -- (5) quy tắc đối ứng vị trí
  if v_is_leader then
    v_rule := 'LEADER_CHOICE';
  elsif v_s.free_position_turn_no = v_turn then
    v_rule := 'FREE_BY_ADMIN';
  else
    select position into v_required from public.draft_picks where session_id = v_s.id and turn_no = v_turn - 1;
    if p_position <> v_required then perform app.raise('POSITION_MISMATCH'); end if;
    v_rule := 'FOLLOW';
  end if;

  -- (6) chính thức / dự bị
  select id into v_team_id from public.teams where session_id = v_s.id and side = v_side;
  select count(*) into v_starters from public.team_members
   where session_id = v_s.id and team_id = v_team_id and position = p_position and squad_role = 'STARTER';
  select slot_count into v_slots from public.formation_slots
   where formation_id = v_s.formation_id and position = p_position;
  v_role := case when v_starters < coalesce(v_slots, 0) then 'STARTER' else 'SUB' end;

  -- (7) ghi
  insert into public.draft_picks (session_id, turn_no, team_id, action, player_id, position, squad_role, position_rule, actor)
  values (v_s.id, v_turn, v_team_id, 'PICK', p_player_id, p_position, v_role, v_rule, 'CAPTAIN');
  insert into public.team_members (session_id, player_id, team_id, position, squad_role, is_captain, turn_no)
  values (v_s.id, p_player_id, v_team_id, p_position, v_role, false, v_turn);

  -- (8) còn ai chưa vào đội? (đội trưởng đã có trong team_members từ start_draft)
  select count(*) into v_remaining from public.players p
   where p.session_id = v_s.id
     and not exists (select 1 from public.team_members m where m.session_id = v_s.id and m.player_id = p.id);

  update public.draft_sessions set
    next_turn_no          = v_turn + 1,
    free_position_turn_no = null,
    version               = version + 1,                           -- ⇒ trigger broadcast
    status                = case when v_remaining = 0 then 'COMPLETED' else status end,
    completed_reason      = case when v_remaining = 0 then 'ALL_PICKED'::public.completed_reason end,
    completed_at          = case when v_remaining = 0 then now() end
  where id = v_s.id;

  return jsonb_build_object('turn_no', v_turn, 'squad_role', v_role, 'completed', v_remaining = 0);
exception
  when unique_violation then perform app.raise('STALE_TURN');          -- lớp phòng thủ cuối
end $$;
```

### 6.3 Các RPC còn lại (tóm tắt logic)

| RPC | Logic chính (luôn bắt đầu bằng `app.lock_session`) |
|---|---|
| `verify_admin(key)` · `get_roster(key)` · `save_roster(key, members jsonb)` · `list_sessions(key)` | `app.require_admin` → đọc/ghi `roster_members` (+ positions) / tóm tắt các phiên. `save_roster` thay toàn bộ trong 1 transaction |
| `get_current_session()` | Công khai. `select code from draft_sessions where expires_at > now() order by created_at desc limit 1` (BR-RO-05) |
| `create_session(key, payload)` | `app.require_admin` → validate (giống `validateSetup` mức *error*) → sinh `code` (retry khi trùng) → insert sessions, formation (custom nếu cần), players (kèm `roster_member_id`), player_positions, teams → sinh 2 token đội trưởng (`gen_random_bytes(24)` → base64url) → insert `session_access` (hash) → trả token gốc **một lần duy nhất** |
| `get_session(code, token)` | Không `FOR UPDATE`. Kiểm hạn phiên → trả `jsonb` gồm snapshot (players kèm positions, teams, formation slots, turns từ `draft_picks` theo `turn_no`, coin, status…), `viewer {role, side}`, `server_now`. **Không bao giờ trả token hay hash** |
| `update_setup` | Admin, `CREATED` → xóa và ghi lại players, positions, teams, formation trong cùng transaction → `version+1` |
| `open_waiting_room` | Admin, `CREATED`, validate lại → `WAITING` |
| `reopen_setup` | Admin, `WAITING`, `coin_winner IS NULL` → `CREATED` |
| `rotate_captain_links` | Admin → `revoked_at = now()` cho 2 token đội trưởng cũ → insert 2 token mới → trả token gốc |
| `flip_coin` | Admin, `WAITING`, `coin_winner IS NULL` → `coin_winner = case when get_byte(gen_random_bytes(1),0) & 1 = 0 then 'HOME' else 'AWAY' end`, `coin_flipped_at = now()` |
| `start_draft` | Admin, `WAITING`, đã tung → xóa `team_members` và `draft_picks` cũ → insert 2 dòng đội trưởng (`is_captain`, `STARTER`) → `next_turn_no = 1` → `DRAFTING` (hoặc `COMPLETED` nếu không có ai để pick) |
| `resolve_blocked(resolution, expected_turn_no)` | Admin, `DRAFTING`, kiểm tra `STALE_TURN`, tính lại *blocked* bằng SQL (lượt chẵn, có cầu thủ còn lại, không ai đá được vị trí bắt buộc). `FREE_POSITION`: set `free_position_turn_no`. `SKIP_TURN`: insert `draft_picks(action='SKIP', actor='ADMIN')`, `next_turn_no+1` |
| `reset_draft` | Admin, `DRAFTING`/`COMPLETED` → xóa `draft_picks` và `team_members` → `WAITING`, giữ `coin_*`, xóa `completed_*` |
| `end_draft` | Admin, `DRAFTING` → `COMPLETED`, `ADMIN_ENDED` |

## 7. Dọn dẹp dữ liệu hết hạn

```sql
select cron.schedule('purge-expired-drafts', '7 * * * *', $$
  delete from public.draft_sessions where expires_at < now() - interval '1 hour';     -- CASCADE mọi bảng con
  delete from public.formations f
   where not f.is_preset
     and not exists (select 1 from public.draft_sessions s where s.formation_id = f.id);
$$);
```

- **Truy cập** bị chặn ngay tại thời điểm `expires_at` (RPC kiểm tra `now()`); job dọn dẹp chỉ giải phóng dung lượng.
- Khoảng đệm 1 giờ giúp người dùng đang mở trang vẫn nhận `SESSION_EXPIRED` (thông báo rõ ràng) thay vì `NOT_FOUND`.
- Không cần sao lưu dữ liệu phiên: đây là dữ liệu tạm 48 giờ theo nghiệp vụ.

## 8. Seed

```sql
insert into public.formations (code, name, is_preset) values
  ('2-3-1','2-3-1',true), ('3-2-1','3-2-1',true), ('2-2-2','2-2-2',true), ('3-1-2','3-1-2',true);
insert into public.formation_slots (formation_id, position, slot_count)
select f.id, v.pos::public.position_code, v.n
from public.formations f
join (values
  ('2-3-1','GK',1),('2-3-1','DF',2),('2-3-1','MF',3),('2-3-1','FW',1),
  ('3-2-1','GK',1),('3-2-1','DF',3),('3-2-1','MF',2),('3-2-1','FW',1),
  ('2-2-2','GK',1),('2-2-2','DF',2),('2-2-2','MF',2),('2-2-2','FW',2),
  ('3-1-2','GK',1),('3-1-2','DF',3),('3-1-2','MF',1),('3-1-2','FW',2)
) v(code, pos, n) on v.code = f.code and f.is_preset;
```

### Seed danh sách đội (23 thành viên, khớp `src/services/mock/clubSeed.ts`)

```sql
with m(sort_order, full_name, pos) as (values
  (1,'Bem','DF'),(2,'Hoàng Minh','DF'),(3,'Sơn Nguyễn','MF'),(4,'Vu Dao','DF'),(5,'Thịnh Nguyễn','DF'),
  (6,'Đức Anh','FW'),(7,'Ngọc Hưng','FW'),(8,'Hải Lợi','DF'),(9,'Hamt','DF'),(10,'Tuan SB','DF'),
  (11,'Hoàng Việt','MF'),(12,'Quang Anh','DF'),(13,'Phan Vũ','DF'),(14,'Phong','MF'),(15,'Pukgy','FW'),
  (16,'Thanh Chu','GK'),(17,'Trần Nghĩa','DF'),(18,'Truong Bui','FW'),(19,'Tùng Nguyễn','DF'),
  (20,'Hoàng Sơn','MF'),(21,'Ngọc Hiếu','FW'),(22,'Phạm Khánh','MF'),(23,'Quân Trần','MF')
), ins as (
  insert into public.roster_members (full_name, sort_order) select full_name, sort_order from m returning id, sort_order
)
insert into public.roster_member_positions (member_id, position)
select ins.id, m.pos::public.position_code from ins join m using (sort_order);

-- Mã Admin: CI chạy với biến ADMIN_KEY (không commit vào repo)
-- insert into public.club_settings (admin_key_hash) values (extensions.digest(:'ADMIN_KEY', 'sha256'));
```

## 9. Ước lượng dung lượng

Một phiên (30 cầu thủ, khoảng 30 lượt) chiếm khoảng 30–50 KB tính cả index. 1.000 phiên trong cùng 48 giờ chiếm khoảng 50 MB, vẫn nằm trong gói Free.
