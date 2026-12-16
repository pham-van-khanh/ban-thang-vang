-- =============================================================================
-- Football Draft Sân 7 — schema & RPC (v0.2)
-- Thiết kế: docs/DATABASE_DESIGN.md · Đặc tả nghiệp vụ: src/domain/draftEngine.ts (+ tests)
--
-- Nguyên tắc:
--  * RLS bật cho mọi bảng, KHÔNG có policy ⇒ anon/authenticated không đọc/ghi trực tiếp được.
--  * Mọi thao tác đi qua function `public.*` SECURITY DEFINER, `search_path = ''`.
--  * Admin = một mã chung của CLB (hash trong club_settings). Đội trưởng = token theo phiên.
--  * Lỗi nghiệp vụ: SQLSTATE P0001, MESSAGE = mã lỗi (khớp DraftErrorCode ở frontend).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public;

-- ---------------------------------------------------------------- enums
create type public.session_status   as enum ('CREATED', 'WAITING', 'DRAFTING', 'COMPLETED'); -- EXPIRED là suy ra
create type public.team_side        as enum ('HOME', 'AWAY');
create type public.position_code    as enum ('GK', 'DF', 'MF', 'FW');
create type public.squad_role       as enum ('STARTER', 'SUB');
create type public.pick_action      as enum ('PICK', 'SKIP');
create type public.position_rule    as enum ('LEADER_CHOICE', 'FOLLOW', 'FREE_BY_ADMIN');
create type public.access_role      as enum ('ADMIN', 'CAPTAIN');
create type public.completed_reason as enum ('ALL_PICKED', 'ADMIN_ENDED');

-- ---------------------------------------------------------------- CLB
create table public.club_settings (
  id             boolean primary key default true check (id),   -- singleton
  admin_key_hash bytea not null
);

create table public.roster_members (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (char_length(btrim(full_name)) between 1 and 60),
  nickname    text check (nickname is null or char_length(nickname) <= 30),
  avatar_url  text check (avatar_url is null or avatar_url ~* '^https://'),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.roster_member_positions (
  member_id uuid not null references public.roster_members (id) on delete cascade,
  position  public.position_code not null,
  primary key (member_id, position)
);

-- ---------------------------------------------------------------- formations
create table public.formations (
  id         uuid primary key default gen_random_uuid(),
  code       text not null,
  name       text not null,
  is_preset  boolean not null default false
);
create unique index formations_preset_code on public.formations (code) where is_preset;

create table public.formation_slots (
  formation_id uuid not null references public.formations (id) on delete cascade,
  position     public.position_code not null,
  slot_count   smallint not null check (slot_count between 0 and 7),
  primary key (formation_id, position)
);

-- ---------------------------------------------------------------- sessions
create table public.draft_sessions (
  id                    uuid primary key default gen_random_uuid(),
  code                  text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  match_name            text not null check (char_length(btrim(match_name)) between 1 and 80),
  status                public.session_status not null default 'CREATED',
  formation_id          uuid not null references public.formations (id),
  coin_winner           public.team_side,
  coin_flipped_at       timestamptz,
  next_turn_no          int not null default 1 check (next_turn_no >= 1),
  free_position_turn_no int,
  completed_reason      public.completed_reason,
  completed_at          timestamptz,
  version               int not null default 1,
  created_at            timestamptz not null default now(),
  expires_at            timestamptz not null,                     -- set bởi trigger: created_at + 48h
  constraint coin_pair      check ((coin_winner is null) = (coin_flipped_at is null)),
  constraint draft_has_coin check (status not in ('DRAFTING', 'COMPLETED') or coin_winner is not null),
  constraint completed_pair check ((status = 'COMPLETED') = (completed_at is not null))
);
create index draft_sessions_expires_at on public.draft_sessions (expires_at);
create index draft_sessions_created_at on public.draft_sessions (created_at desc);

create table public.players (
  id               uuid primary key,
  session_id       uuid not null references public.draft_sessions (id) on delete cascade,
  full_name        text not null check (char_length(btrim(full_name)) between 1 and 60),
  nickname         text check (nickname is null or char_length(nickname) <= 30),
  avatar_url       text check (avatar_url is null or avatar_url ~* '^https://'),
  sort_order       int not null default 0,
  roster_member_id uuid references public.roster_members (id) on delete set null,  -- NULL = khách
  unique (session_id, id),
  unique (session_id, roster_member_id)
);
create index players_session on public.players (session_id, sort_order);

create table public.player_positions (
  session_id uuid not null,
  player_id  uuid not null,
  position   public.position_code not null,
  primary key (player_id, position),
  unique (session_id, player_id, position),
  foreign key (session_id, player_id) references public.players (session_id, id) on delete cascade
);

create table public.teams (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references public.draft_sessions (id) on delete cascade,
  side              public.team_side not null,
  name              text not null check (char_length(btrim(name)) between 1 and 24),
  color             text not null check (color ~ '^#[0-9a-f]{6}$'),
  captain_player_id uuid not null,
  captain_position  public.position_code not null,
  unique (session_id, side),
  unique (session_id, id),
  unique (session_id, captain_player_id),
  foreign key (session_id, captain_player_id, captain_position)
    references public.player_positions (session_id, player_id, position)
);
create unique index teams_name_unique  on public.teams (session_id, lower(name));
create unique index teams_color_unique on public.teams (session_id, color);

create table public.team_members (
  session_id  uuid not null,
  player_id   uuid not null,
  team_id     uuid not null,
  position    public.position_code not null,
  squad_role  public.squad_role not null,
  is_captain  boolean not null default false,
  turn_no     int,
  primary key (session_id, player_id),                 -- 1 cầu thủ chỉ thuộc 1 đội / phiên
  foreign key (session_id, team_id) references public.teams (session_id, id) on delete cascade,
  foreign key (session_id, player_id, position)
    references public.player_positions (session_id, player_id, position) on delete cascade,
  check (is_captain = (turn_no is null)),
  check (not is_captain or squad_role = 'STARTER')
);
create index team_members_slots on public.team_members (session_id, team_id, position, squad_role);

create table public.draft_picks (
  id            bigint generated always as identity primary key,
  session_id    uuid not null references public.draft_sessions (id) on delete cascade,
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
  unique (session_id, turn_no),
  foreign key (session_id, team_id) references public.teams (session_id, id) on delete cascade,
  foreign key (session_id, player_id, position)
    references public.player_positions (session_id, player_id, position) on delete cascade,
  check ((action = 'PICK') = (player_id is not null and position is not null
                              and squad_role is not null and position_rule is not null))
);
create unique index draft_picks_player_once on public.draft_picks (session_id, player_id) where player_id is not null;

create table public.session_access (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.draft_sessions (id) on delete cascade,
  side        public.team_side not null,
  token_hash  bytea not null unique,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create unique index session_access_active on public.session_access (session_id, side) where revoked_at is null;

-- ---------------------------------------------------------------- RLS: deny-all
alter table public.club_settings           enable row level security;
alter table public.roster_members          enable row level security;
alter table public.roster_member_positions enable row level security;
alter table public.formations              enable row level security;
alter table public.formation_slots         enable row level security;
alter table public.draft_sessions          enable row level security;
alter table public.players                 enable row level security;
alter table public.player_positions        enable row level security;
alter table public.teams                   enable row level security;
alter table public.team_members            enable row level security;
alter table public.draft_picks             enable row level security;
alter table public.session_access          enable row level security;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ---------------------------------------------------------------- seed: sơ đồ có sẵn
insert into public.formations (code, name, is_preset) values
  ('2-3-1', '2-3-1', true), ('3-2-1', '3-2-1', true), ('2-2-2', '2-2-2', true), ('3-1-2', '3-1-2', true);
insert into public.formation_slots (formation_id, position, slot_count)
select f.id, v.pos::public.position_code, v.n
from public.formations f
join (values
  ('2-3-1', 'GK', 1), ('2-3-1', 'DF', 2), ('2-3-1', 'MF', 3), ('2-3-1', 'FW', 1),
  ('3-2-1', 'GK', 1), ('3-2-1', 'DF', 3), ('3-2-1', 'MF', 2), ('3-2-1', 'FW', 1),
  ('2-2-2', 'GK', 1), ('2-2-2', 'DF', 2), ('2-2-2', 'MF', 2), ('2-2-2', 'FW', 2),
  ('3-1-2', 'GK', 1), ('3-1-2', 'DF', 3), ('3-1-2', 'MF', 1), ('3-1-2', 'FW', 2)
) v (code, pos, n) on v.code = f.code and f.is_preset;

-- =============================================================================
-- Helpers (schema app — không expose qua API)
-- =============================================================================

create function app.raise(p_code text, p_detail text default null) returns void
language plpgsql set search_path = '' as $$
begin
  if p_detail is null then
    raise exception using errcode = 'P0001', message = p_code;
  end if;
  raise exception using errcode = 'P0001', message = p_code, detail = p_detail;
end $$;

create function app.ms(p_ts timestamptz) returns bigint
language sql immutable set search_path = '' as $$
  select (extract(epoch from p_ts) * 1000)::bigint
$$;

create function app.hash(p_token text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(coalesce(p_token, ''), 'sha256')
$$;

create function app.gen_token() returns text
language sql volatile set search_path = '' as $$
  -- 24 byte ngẫu nhiên → 32 ký tự base64url
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_')
$$;

create function app.gen_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- 32 ký tự, bỏ I/O/0/1
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_code  text := '';
begin
  for i in 0..9 loop
    v_code := v_code || substr(v_alpha, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end $$;

create function app.other_side(p_side public.team_side) returns public.team_side
language sql immutable set search_path = '' as $$
  select case p_side when 'HOME' then 'AWAY'::public.team_side else 'HOME'::public.team_side end
$$;

create function app.is_admin(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_key, '') <> ''
     and exists (select 1 from public.club_settings where admin_key_hash = app.hash(p_key))
$$;

create function app.require_admin(p_key text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not app.is_admin(p_key) then perform app.raise('FORBIDDEN'); end if;
end $$;

-- Khóa dòng phiên (tuần tự hóa mọi thao tác của phiên) + kiểm tra hạn.
create function app.lock_session(p_code text) returns public.draft_sessions
language plpgsql set search_path = '' as $$
declare s public.draft_sessions;
begin
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, '')) for update;
  if not found then perform app.raise('NOT_FOUND'); end if;
  if now() >= s.expires_at then perform app.raise('SESSION_EXPIRED'); end if;
  return s;
end $$;

create function app.remaining_count(p_session uuid) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.players p
   where p.session_id = p_session
     and not exists (select 1 from public.team_members m where m.session_id = p_session and m.player_id = p.id)
     and not exists (select 1 from public.teams t where t.session_id = p_session and t.captain_player_id = p.id)
$$;

-- ---------------------------------------------------------------- triggers
create function app.enforce_expiry() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.created_at is distinct from old.created_at then
    perform app.raise('INVALID_STATE', 'created_at không được thay đổi');
  end if;
  new.expires_at := new.created_at + interval '48 hours';     -- BR-LC-02
  return new;
end $$;
create trigger draft_sessions_expiry before insert or update on public.draft_sessions
  for each row execute function app.enforce_expiry();

-- Realtime: chỉ phát tín hiệu {version}; client tự gọi get_session (signal + refetch).
create function app.broadcast_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send(jsonb_build_object('version', new.version), 'changed', 'draft:' || new.id::text, false);
  exception when others then
    null; -- không để lỗi realtime làm hỏng thao tác pick; client còn polling dự phòng
  end;
  return null;
end $$;
create trigger draft_sessions_broadcast after update of version on public.draft_sessions
  for each row when (new.version is distinct from old.version) execute function app.broadcast_change();

-- ---------------------------------------------------------------- setup helpers
-- Validate payload SetupInput (khớp mức "error" của src/domain/setup.ts › validateSetup).
create function app.validate_setup(p jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_errs    text[] := '{}';
  v_players jsonb := coalesce(p -> 'players', '[]'::jsonb);
  v_slots   jsonb := coalesce(p -> 'formation' -> 'slots', '{}'::jsonb);
  v_home    jsonb := p -> 'teams' -> 'HOME';
  v_away    jsonb := p -> 'teams' -> 'AWAY';
  v_team    jsonb;
  v_cap     jsonb;
  v_total   int;
  v_label   text;
begin
  if coalesce(btrim(p ->> 'matchName'), '') = '' then v_errs := v_errs || 'Chưa nhập tên trận đấu.'::text;
  elsif char_length(btrim(p ->> 'matchName')) > 80 then v_errs := v_errs || 'Tên trận đấu tối đa 80 ký tự.'::text;
  end if;

  if jsonb_typeof(v_players) <> 'array' then perform app.raise('INVALID_SETUP', 'players phải là mảng.'); end if;
  if jsonb_array_length(v_players) > 60 then v_errs := v_errs || 'Tối đa 60 cầu thủ mỗi phiên.'::text; end if;
  if exists (select 1 from jsonb_array_elements(v_players) as e (x) where coalesce(btrim(x ->> 'fullName'), '') = '') then
    v_errs := v_errs || 'Có cầu thủ chưa nhập họ tên.'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(v_players) as e (x) where jsonb_array_length(coalesce(x -> 'positions', '[]'::jsonb)) = 0) then
    v_errs := v_errs || 'Có cầu thủ chưa chọn vị trí thi đấu.'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(v_players) as e (x), jsonb_array_elements_text(x -> 'positions') as q (pos)
             where pos not in ('GK', 'DF', 'MF', 'FW')) then
    v_errs := v_errs || 'Vị trí không hợp lệ.'::text;
  end if;
  if (select count(distinct x ->> 'id') from jsonb_array_elements(v_players) as e (x)) <> jsonb_array_length(v_players) then
    v_errs := v_errs || 'Trùng ID cầu thủ.'::text;
  end if;

  v_total := coalesce((v_slots ->> 'GK')::int, 0) + coalesce((v_slots ->> 'DF')::int, 0)
           + coalesce((v_slots ->> 'MF')::int, 0) + coalesce((v_slots ->> 'FW')::int, 0);
  if v_total <> 7 then v_errs := v_errs || format('Sơ đồ phải có đúng 7 vị trí (hiện tại %s).', v_total); end if;
  if coalesce((v_slots ->> 'GK')::int, 0) <> 1 then v_errs := v_errs || 'Sơ đồ phải có đúng 1 thủ môn.'::text; end if;
  if least(coalesce((v_slots ->> 'DF')::int, 0), coalesce((v_slots ->> 'MF')::int, 0), coalesce((v_slots ->> 'FW')::int, 0)) < 0 then
    v_errs := v_errs || 'Số lượng vị trí không được âm.'::text;
  end if;

  if v_home is null or v_away is null then
    perform app.raise('INVALID_SETUP', 'Thiếu thông tin hai đội.');
  end if;
  foreach v_team in array array[v_home, v_away] loop
    v_label := coalesce(nullif(btrim(v_team ->> 'name'), ''), 'một đội');
    if coalesce(v_team ->> 'captainId', '') = '' then
      v_errs := v_errs || format('Chưa chọn đội trưởng cho %s.', v_label);
      continue;
    end if;
    select x into v_cap from jsonb_array_elements(v_players) as e (x) where x ->> 'id' = v_team ->> 'captainId';
    if v_cap is null then
      v_errs := v_errs || format('Đội trưởng của %s không còn trong danh sách cầu thủ.', v_label);
    elsif not (coalesce(v_cap -> 'positions', '[]'::jsonb) ? (v_team ->> 'captainPosition')) then
      v_errs := v_errs || format('Đội trưởng %s không đăng ký vị trí %s.', v_cap ->> 'fullName', v_team ->> 'captainPosition');
    end if;
    if coalesce((v_slots ->> (v_team ->> 'captainPosition'))::int, 0) < 1 then
      v_errs := v_errs || format('Sơ đồ không có slot %s cho đội trưởng %s.', v_team ->> 'captainPosition', v_label);
    end if;
  end loop;
  if coalesce(v_home ->> 'captainId', '') <> '' and v_home ->> 'captainId' = v_away ->> 'captainId' then
    v_errs := v_errs || 'Hai đội không thể chung một đội trưởng.'::text;
  end if;
  if coalesce(btrim(v_home ->> 'name'), '') = '' or coalesce(btrim(v_away ->> 'name'), '') = '' then
    v_errs := v_errs || 'Chưa nhập tên đội.'::text;
  elsif lower(btrim(v_home ->> 'name')) = lower(btrim(v_away ->> 'name')) then
    v_errs := v_errs || 'Tên hai đội phải khác nhau.'::text;
  end if;
  if lower(coalesce(v_home ->> 'color', '')) = lower(coalesce(v_away ->> 'color', '')) then
    v_errs := v_errs || 'Màu hai đội phải khác nhau.'::text;
  end if;
  if not exists (select 1 from jsonb_array_elements(v_players) as e (x)
                 where x ->> 'id' is distinct from v_home ->> 'captainId' and x ->> 'id' is distinct from v_away ->> 'captainId') then
    v_errs := v_errs || 'Cần ít nhất 1 cầu thủ ngoài hai đội trưởng để Draft.'::text;
  end if;

  if cardinality(v_errs) > 0 then
    perform app.raise('INVALID_SETUP', array_to_string(v_errs, ' '));
  end if;
end $$;

-- Tìm sơ đồ có sẵn trùng số slot, nếu không có thì tạo sơ đồ CUSTOM mới.
create function app.resolve_formation(f jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  select fo.id into v_id from public.formations fo
   where fo.is_preset
     and not exists (select 1 from public.formation_slots fs
                      where fs.formation_id = fo.id
                        and fs.slot_count <> coalesce((f -> 'slots' ->> fs.position::text)::int, -1))
   order by (fo.code = f ->> 'id') desc
   limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.formations (code, name, is_preset)
  values ('CUSTOM', coalesce(nullif(f ->> 'name', ''), 'Custom'), false)
  returning id into v_id;
  insert into public.formation_slots (formation_id, position, slot_count)
  select v_id, pos::public.position_code, coalesce((f -> 'slots' ->> pos)::int, 0)
  from unnest(array['GK', 'DF', 'MF', 'FW']) as u (pos);
  return v_id;
end $$;

-- Ghi người tham gia + đội (phiên ở trạng thái CREATED, chưa có lượt pick).
create function app.write_participants(p_session uuid, p jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.teams where session_id = p_session;
  delete from public.players where session_id = p_session;

  insert into public.players (id, session_id, full_name, nickname, avatar_url, sort_order, roster_member_id)
  select (x ->> 'id')::uuid, p_session, btrim(x ->> 'fullName'),
         nullif(btrim(x ->> 'nickname'), ''), nullif(btrim(x ->> 'avatarUrl'), ''), (ord - 1)::int,
         (select rm.id from public.roster_members rm where rm.id::text = x ->> 'rosterId')
  from jsonb_array_elements(p -> 'players') with ordinality as e (x, ord);

  insert into public.player_positions (session_id, player_id, position)
  select distinct p_session, (x ->> 'id')::uuid, pos::public.position_code
  from jsonb_array_elements(p -> 'players') as e (x), jsonb_array_elements_text(x -> 'positions') as q (pos);

  insert into public.teams (session_id, side, name, color, captain_player_id, captain_position)
  select p_session, k::public.team_side, btrim(t ->> 'name'), lower(t ->> 'color'),
         (t ->> 'captainId')::uuid, (t ->> 'captainPosition')::public.position_code
  from jsonb_each(p -> 'teams') as e (k, t);
end $$;

-- Snapshot JSON đúng hình dạng `DraftSnapshot` (src/domain/types.ts).
create function app.snapshot(p_session uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id,
    'code', s.code,
    'matchName', s.match_name,
    'status', s.status,
    'createdAt', app.ms(s.created_at),
    'expiresAt', app.ms(s.expires_at),
    'formation', (
      select jsonb_build_object('id', f.code, 'name', f.name,
               'slots', (select jsonb_object_agg(fs.position, fs.slot_count) from public.formation_slots fs where fs.formation_id = f.id))
      from public.formations f where f.id = s.formation_id),
    'teams', (
      select jsonb_object_agg(t.side, jsonb_build_object(
               'side', t.side, 'name', t.name, 'color', t.color,
               'captainId', t.captain_player_id, 'captainPosition', t.captain_position))
      from public.teams t where t.session_id = s.id),
    'players', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', p.id, 'fullName', p.full_name, 'nickname', p.nickname, 'avatarUrl', p.avatar_url,
               'rosterId', p.roster_member_id,
               'positions', (select jsonb_agg(pp.position order by pp.position) from public.player_positions pp where pp.player_id = p.id)))
             order by p.sort_order)
      from public.players p where p.session_id = s.id), '[]'::jsonb),
    'coinFlip', case when s.coin_winner is null then null
                     else jsonb_build_object('winner', s.coin_winner, 'flippedAt', app.ms(s.coin_flipped_at)) end,
    'turns', coalesce((
      select jsonb_agg(jsonb_build_object(
               'turnNo', d.turn_no, 'pairNo', d.pair_no, 'side', t.side, 'action', d.action,
               'playerId', d.player_id, 'position', d.position, 'squadRole', d.squad_role,
               'positionRule', d.position_rule, 'actor', d.actor, 'createdAt', app.ms(d.created_at))
             order by d.turn_no)
      from public.draft_picks d join public.teams t on t.id = d.team_id
      where d.session_id = s.id), '[]'::jsonb),
    'freePositionTurnNo', s.free_position_turn_no,
    'completedReason', s.completed_reason,
    'completedAt', app.ms(s.completed_at),
    'version', s.version)
  from public.draft_sessions s where s.id = p_session
$$;

create function app.purge_expired() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.draft_sessions where expires_at < now() - interval '1 hour';   -- cascade
  delete from public.formations f
   where not f.is_preset
     and not exists (select 1 from public.draft_sessions s where s.formation_id = f.id);
end $$;

-- =============================================================================
-- Public RPC — Admin (CLB)
-- =============================================================================

create function public.verify_admin(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_admin(p_key)
$$;

create function public.get_roster(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin(p_key);
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', m.id, 'fullName', m.full_name, 'nickname', m.nickname, 'avatarUrl', m.avatar_url,
             'positions', coalesce((select jsonb_agg(rp.position order by rp.position)
                                    from public.roster_member_positions rp where rp.member_id = m.id), '[]'::jsonb)))
           order by m.sort_order, m.created_at)
    from public.roster_members m), '[]'::jsonb);
end $$;

-- Thay toàn bộ danh sách đội (thêm / sửa / xóa) trong một transaction.
create function public.save_roster(p_key text, p_members jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin(p_key);
  if jsonb_typeof(p_members) <> 'array' then perform app.raise('INVALID_SETUP', 'Dữ liệu không hợp lệ.'); end if;
  if exists (select 1 from jsonb_array_elements(p_members) as e (x)
             where coalesce(btrim(x ->> 'fullName'), '') = ''
                or jsonb_array_length(coalesce(x -> 'positions', '[]'::jsonb)) = 0) then
    perform app.raise('INVALID_SETUP', 'Mỗi thành viên cần có họ tên và ít nhất 1 vị trí.');
  end if;

  delete from public.roster_members m
   where m.id::text not in (select x ->> 'id' from jsonb_array_elements(p_members) as e (x) where x ->> 'id' is not null);

  insert into public.roster_members as m (id, full_name, nickname, avatar_url, sort_order)
  select (x ->> 'id')::uuid, btrim(x ->> 'fullName'), nullif(btrim(x ->> 'nickname'), ''),
         nullif(btrim(x ->> 'avatarUrl'), ''), (ord - 1)::int
  from jsonb_array_elements(p_members) with ordinality as e (x, ord)
  on conflict (id) do update
    set full_name = excluded.full_name, nickname = excluded.nickname,
        avatar_url = excluded.avatar_url, sort_order = excluded.sort_order;

  delete from public.roster_member_positions rp
   where rp.member_id in (select (x ->> 'id')::uuid from jsonb_array_elements(p_members) as e (x));
  insert into public.roster_member_positions (member_id, position)
  select distinct (x ->> 'id')::uuid, pos::public.position_code
  from jsonb_array_elements(p_members) as e (x), jsonb_array_elements_text(x -> 'positions') as q (pos);
end $$;

create function public.list_sessions(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin(p_key);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'code', s.code, 'matchName', s.match_name,
             'status', case when now() >= s.expires_at then 'EXPIRED' else s.status::text end,
             'createdAt', app.ms(s.created_at), 'expiresAt', app.ms(s.expires_at),
             'playerCount', (select count(*) from public.players p where p.session_id = s.id))
           order by s.created_at desc)
    from public.draft_sessions s), '[]'::jsonb);
end $$;

-- =============================================================================
-- Public RPC — công khai
-- =============================================================================

-- Trang "/" hiển thị phiên mới nhất còn hạn (BR-RO-05).
create function public.get_current_session() returns text
language sql stable security definer set search_path = '' as $$
  select s.code from public.draft_sessions s where s.expires_at > now() order by s.created_at desc limit 1
$$;

create function public.get_session(p_code text, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s      public.draft_sessions;
  v_role text := 'SPECTATOR';
  v_side public.team_side;
begin
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, ''));
  if not found then perform app.raise('NOT_FOUND'); end if;
  if now() >= s.expires_at then perform app.raise('SESSION_EXPIRED'); end if;

  if app.is_admin(p_token) then
    v_role := 'ADMIN';
  else
    select a.side into v_side from public.session_access a
     where a.session_id = s.id and a.revoked_at is null and a.token_hash = app.hash(p_token);
    if found then v_role := 'CAPTAIN'; end if;
  end if;

  return jsonb_build_object(
    'snapshot', app.snapshot(s.id),
    'viewer', jsonb_build_object('role', v_role, 'side', v_side),
    'serverNow', app.ms(clock_timestamp()));
end $$;

-- =============================================================================
-- Public RPC — Admin điều phối phiên
-- =============================================================================

create function public.create_session(p_key text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id     uuid;
  v_code   text;
  v_home   text := app.gen_token();
  v_away   text := app.gen_token();
  v_expiry timestamptz;
begin
  perform app.require_admin(p_key);
  perform app.validate_setup(p_payload);

  loop
    v_code := app.gen_code();
    exit when not exists (select 1 from public.draft_sessions where code = v_code);
  end loop;

  insert into public.draft_sessions (code, match_name, formation_id)
  values (v_code, btrim(p_payload ->> 'matchName'), app.resolve_formation(p_payload -> 'formation'))
  returning id, expires_at into v_id, v_expiry;

  perform app.write_participants(v_id, p_payload);

  insert into public.session_access (session_id, side, token_hash)
  values (v_id, 'HOME', app.hash(v_home)), (v_id, 'AWAY', app.hash(v_away));

  return jsonb_build_object('code', v_code,
                            'captainTokens', jsonb_build_object('HOME', v_home, 'AWAY', v_away),
                            'expiresAt', app.ms(v_expiry));
end $$;

create function public.update_setup(p_code text, p_token text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s     public.draft_sessions := app.lock_session(p_code);
  v_new uuid;
begin
  perform app.require_admin(p_token);
  if s.status <> 'CREATED' then
    perform app.raise('INVALID_STATE', 'Chỉ chỉnh sửa được khi phiên đang ở trạng thái thiết lập.');
  end if;
  perform app.validate_setup(p_payload);

  v_new := app.resolve_formation(p_payload -> 'formation');
  update public.draft_sessions
     set match_name = btrim(p_payload ->> 'matchName'), formation_id = v_new, version = version + 1
   where id = s.id;
  perform app.write_participants(s.id, p_payload);
  if v_new <> s.formation_id then
    delete from public.formations f where f.id = s.formation_id and not f.is_preset;
  end if;
end $$;

create function public.open_waiting_room(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions := app.lock_session(p_code);
begin
  perform app.require_admin(p_token);
  if s.status <> 'CREATED' then perform app.raise('INVALID_STATE'); end if;
  update public.draft_sessions set status = 'WAITING', version = version + 1 where id = s.id;
end $$;

create function public.reopen_setup(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions := app.lock_session(p_code);
begin
  perform app.require_admin(p_token);
  if s.status <> 'WAITING' then perform app.raise('INVALID_STATE'); end if;
  if s.coin_winner is not null then   -- BR-LC-04
    perform app.raise('INVALID_STATE', 'Đã tung đồng xu — không thể quay lại chỉnh sửa thiết lập.');
  end if;
  update public.draft_sessions set status = 'CREATED', version = version + 1 where id = s.id;
end $$;

create function public.rotate_captain_links(p_code text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s      public.draft_sessions := app.lock_session(p_code);
  v_home text := app.gen_token();
  v_away text := app.gen_token();
begin
  perform app.require_admin(p_token);
  update public.session_access set revoked_at = now() where session_id = s.id and revoked_at is null;
  insert into public.session_access (session_id, side, token_hash)
  values (s.id, 'HOME', app.hash(v_home)), (s.id, 'AWAY', app.hash(v_away));
  update public.draft_sessions set version = version + 1 where id = s.id;   -- đẩy đội trưởng cũ về chế độ xem
  return jsonb_build_object('HOME', v_home, 'AWAY', v_away);
end $$;

create function public.flip_coin(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions := app.lock_session(p_code);
begin
  perform app.require_admin(p_token);
  if s.status <> 'WAITING' then perform app.raise('INVALID_STATE'); end if;
  if s.coin_winner is not null then perform app.raise('INVALID_STATE', 'Đã tung đồng xu rồi.'); end if;  -- BR-RD-03
  update public.draft_sessions
     set coin_winner = case when get_byte(extensions.gen_random_bytes(1), 0) & 1 = 0 then 'HOME' else 'AWAY' end::public.team_side,
         coin_flipped_at = now(),
         version = version + 1
   where id = s.id;
end $$;

create function public.start_draft(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s           public.draft_sessions := app.lock_session(p_code);
  v_remaining int;
begin
  perform app.require_admin(p_token);
  if s.status <> 'WAITING' or s.coin_winner is null then
    perform app.raise('INVALID_STATE', 'Cần tung đồng xu trước khi bắt đầu.');
  end if;
  delete from public.draft_picks where session_id = s.id;
  delete from public.team_members where session_id = s.id;
  insert into public.team_members (session_id, player_id, team_id, position, squad_role, is_captain, turn_no)
  select t.session_id, t.captain_player_id, t.id, t.captain_position, 'STARTER', true, null
  from public.teams t where t.session_id = s.id;

  v_remaining := app.remaining_count(s.id);
  update public.draft_sessions
     set status = case when v_remaining = 0 then 'COMPLETED' else 'DRAFTING' end::public.session_status,
         next_turn_no = 1, free_position_turn_no = null,
         completed_reason = case when v_remaining = 0 then 'ALL_PICKED'::public.completed_reason end,
         completed_at = case when v_remaining = 0 then now() end,
         version = version + 1
   where id = s.id;
end $$;

create function public.reset_draft(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions := app.lock_session(p_code);
begin
  perform app.require_admin(p_token);
  if s.status not in ('DRAFTING', 'COMPLETED') then perform app.raise('INVALID_STATE'); end if;
  delete from public.draft_picks where session_id = s.id;
  delete from public.team_members where session_id = s.id;
  -- BR-LC-05: giữ kết quả tung đồng xu, không gia hạn phiên
  update public.draft_sessions
     set status = 'WAITING', next_turn_no = 1, free_position_turn_no = null,
         completed_reason = null, completed_at = null, version = version + 1
   where id = s.id;
end $$;

create function public.end_draft(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions := app.lock_session(p_code);
begin
  perform app.require_admin(p_token);
  if s.status <> 'DRAFTING' then perform app.raise('INVALID_STATE'); end if;
  update public.draft_sessions
     set status = 'COMPLETED', completed_reason = 'ADMIN_ENDED', completed_at = now(), version = version + 1
   where id = s.id;
end $$;

-- BR-EX-01: Admin xử lý lượt đối ứng bị chặn (phương án đề xuất BR-OPEN-01 A/B).
create function public.resolve_blocked(p_code text, p_token text, p_resolution text, p_expected_turn_no int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s           public.draft_sessions := app.lock_session(p_code);
  v_turn      int;
  v_required  public.position_code;
  v_remaining int;
  v_eligible  int;
  v_team_id   uuid;
begin
  perform app.require_admin(p_token);
  if s.status <> 'DRAFTING' then perform app.raise('INVALID_STATE'); end if;
  v_turn := s.next_turn_no;
  if p_expected_turn_no is distinct from v_turn then perform app.raise('STALE_TURN'); end if;

  select d.position into v_required from public.draft_picks d where d.session_id = s.id and d.turn_no = v_turn - 1;
  v_remaining := app.remaining_count(s.id);
  select count(*) into v_eligible from public.players p
   where p.session_id = s.id
     and not exists (select 1 from public.team_members m where m.session_id = s.id and m.player_id = p.id)
     and not exists (select 1 from public.teams t where t.session_id = s.id and t.captain_player_id = p.id)
     and exists (select 1 from public.player_positions pp where pp.player_id = p.id and pp.position = v_required);

  if not (v_turn % 2 = 0 and s.free_position_turn_no is distinct from v_turn
          and v_required is not null and v_remaining > 0 and v_eligible = 0) then
    perform app.raise('TURN_NOT_BLOCKED');
  end if;

  if p_resolution = 'FREE_POSITION' then
    update public.draft_sessions set free_position_turn_no = v_turn, version = version + 1 where id = s.id;
  elsif p_resolution = 'SKIP_TURN' then
    select t.id into v_team_id from public.teams t where t.session_id = s.id and t.side = app.other_side(s.coin_winner);
    insert into public.draft_picks (session_id, turn_no, team_id, action, player_id, position, squad_role, position_rule, actor)
    values (s.id, v_turn, v_team_id, 'SKIP', null, v_required, null, null, 'ADMIN');
    update public.draft_sessions
       set next_turn_no = v_turn + 1, free_position_turn_no = null, version = version + 1
     where id = s.id;
  else
    perform app.raise('INVALID_STATE', 'Cách xử lý không hợp lệ.');
  end if;
end $$;

-- =============================================================================
-- Public RPC — Đội trưởng: transaction pick (đặc tả: draftEngine.ts › applyPick)
-- =============================================================================

create function public.make_pick(
  p_code text, p_token text, p_player_id uuid, p_position public.position_code, p_expected_turn_no int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s           public.draft_sessions := app.lock_session(p_code);     -- (1) khóa + hạn phiên
  v_side_tok  public.team_side;
  v_turn      int;
  v_is_leader boolean;
  v_side      public.team_side;
  v_team_id   uuid;
  v_required  public.position_code;
  v_rule      public.position_rule;
  v_starters  int;
  v_slots     int;
  v_role      public.squad_role;
  v_remaining int;
begin
  select a.side into v_side_tok from public.session_access a
   where a.session_id = s.id and a.revoked_at is null and a.token_hash = app.hash(p_token);
  if not found then perform app.raise('FORBIDDEN'); end if;
  if s.status <> 'DRAFTING' then perform app.raise('INVALID_STATE'); end if;

  v_turn      := s.next_turn_no;
  v_is_leader := v_turn % 2 = 1;
  v_side      := case when v_is_leader then s.coin_winner else app.other_side(s.coin_winner) end;
  if p_expected_turn_no is distinct from v_turn then perform app.raise('STALE_TURN'); end if;   -- (2)
  if v_side_tok <> v_side then perform app.raise('NOT_YOUR_TURN'); end if;                      -- (3)

  -- (4) cầu thủ hợp lệ
  if not exists (select 1 from public.players where id = p_player_id and session_id = s.id) then
    perform app.raise('PLAYER_NOT_FOUND');
  end if;
  if exists (select 1 from public.teams where session_id = s.id and captain_player_id = p_player_id) then
    perform app.raise('PLAYER_IS_CAPTAIN');
  end if;
  if exists (select 1 from public.team_members where session_id = s.id and player_id = p_player_id) then
    perform app.raise('PLAYER_ALREADY_PICKED');
  end if;
  if not exists (select 1 from public.player_positions where player_id = p_player_id and position = p_position) then
    perform app.raise('POSITION_NOT_PLAYABLE');
  end if;

  -- (5) quy tắc đối ứng vị trí
  if v_is_leader then
    v_rule := 'LEADER_CHOICE';
  elsif s.free_position_turn_no = v_turn then
    v_rule := 'FREE_BY_ADMIN';
  else
    select d.position into v_required from public.draft_picks d where d.session_id = s.id and d.turn_no = v_turn - 1;
    if p_position is distinct from v_required then perform app.raise('POSITION_MISMATCH'); end if;
    v_rule := 'FOLLOW';
  end if;

  -- (6) chính thức / dự bị
  select t.id into v_team_id from public.teams t where t.session_id = s.id and t.side = v_side;
  select count(*) into v_starters from public.team_members m
   where m.session_id = s.id and m.team_id = v_team_id and m.position = p_position and m.squad_role = 'STARTER';
  select fs.slot_count into v_slots from public.formation_slots fs
   where fs.formation_id = s.formation_id and fs.position = p_position;
  v_role := case when v_starters < coalesce(v_slots, 0) then 'STARTER' else 'SUB' end;

  -- (7) ghi
  insert into public.draft_picks (session_id, turn_no, team_id, action, player_id, position, squad_role, position_rule, actor)
  values (s.id, v_turn, v_team_id, 'PICK', p_player_id, p_position, v_role, v_rule, 'CAPTAIN');
  insert into public.team_members (session_id, player_id, team_id, position, squad_role, is_captain, turn_no)
  values (s.id, p_player_id, v_team_id, p_position, v_role, false, v_turn);

  -- (8) chuyển lượt / hoàn thành
  v_remaining := app.remaining_count(s.id);
  update public.draft_sessions
     set next_turn_no          = v_turn + 1,
         free_position_turn_no = null,
         status                = case when v_remaining = 0 then 'COMPLETED' else status end,
         completed_reason      = case when v_remaining = 0 then 'ALL_PICKED'::public.completed_reason end,
         completed_at          = case when v_remaining = 0 then now() end,
         version               = version + 1
   where id = s.id;

  return jsonb_build_object('turnNo', v_turn, 'squadRole', v_role, 'completed', v_remaining = 0);
exception
  when unique_violation then perform app.raise('STALE_TURN');   -- lớp phòng thủ cuối
end $$;

-- =============================================================================
-- Quyền thực thi: chỉ các RPC public được phép gọi từ API
-- =============================================================================
grant usage on schema public to anon, authenticated;   -- project mới có thể không cấp sẵn
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema app from public, anon, authenticated;

grant execute on function
  public.verify_admin(text),
  public.get_roster(text),
  public.save_roster(text, jsonb),
  public.list_sessions(text),
  public.get_current_session(),
  public.get_session(text, text),
  public.create_session(text, jsonb),
  public.update_setup(text, text, jsonb),
  public.open_waiting_room(text, text),
  public.reopen_setup(text, text),
  public.rotate_captain_links(text, text),
  public.flip_coin(text, text),
  public.start_draft(text, text),
  public.reset_draft(text, text),
  public.end_draft(text, text),
  public.resolve_blocked(text, text, text, int),
  public.make_pick(text, text, uuid, public.position_code, int)
to anon, authenticated;
