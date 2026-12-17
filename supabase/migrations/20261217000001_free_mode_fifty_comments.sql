-- =============================================================================
-- v0.3 (17/12/2026) — chủ dự án xác nhận:
--  * BR-PM: Admin chọn pick THEO vị trí (FOLLOW, như cũ) hoặc KHÔNG theo vị trí (FREE).
--  * BR-FF: danh sách 50/50 — không pick, server quay random chia đều khi bắt đầu.
--  * BR-CM: bình luận trực tiếp — ai cũng gửi được, chỉ cần nhập tên.
-- Đặc tả: src/domain/draftEngine.ts (placeLottery, drawLottery, applyPick), src/domain/comments.ts
-- Chạy SAU 20261216000002. Không sửa các migration cũ.
-- =============================================================================

alter type public.position_rule add value if not exists 'FREE';

alter table public.draft_sessions
  add column if not exists position_mode text not null default 'FOLLOW'
  constraint draft_sessions_position_mode check (position_mode in ('FOLLOW', 'FREE'));

alter table public.players
  add column if not exists is_random boolean not null default false;

-- team_members: mỗi dòng đến từ đúng 1 nguồn — đội trưởng, lượt pick, hoặc quay 50/50.
alter table public.team_members
  add column if not exists is_random boolean not null default false,
  add column if not exists random_order int;

do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.team_members'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%is_captain = (turn_no IS NULL)%';
  if c is not null then execute format('alter table public.team_members drop constraint %I', c); end if;
end $$;

alter table public.team_members
  add constraint team_members_one_source check (num_nonnulls(nullif(is_captain, false), nullif(is_random, false), turn_no) = 1),
  add constraint team_members_random_order check (is_random = (random_order is not null));

-- ---------------------------------------------------------------- bình luận
create table public.session_comments (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.draft_sessions (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 30),
  body        text not null check (char_length(body) between 1 and 300),
  role        public.access_role,           -- NULL = người xem
  side        public.team_side,
  rate_key    bytea not null,               -- sha256(ip | tên) — chống spam, không lưu IP gốc
  ip_key      bytea not null,               -- sha256(ip)
  created_at  timestamptz not null default now()
);
create index session_comments_list on public.session_comments (session_id, created_at desc);
create index session_comments_rate on public.session_comments (session_id, rate_key, created_at desc);
create index session_comments_ip   on public.session_comments (session_id, ip_key, created_at desc);
alter table public.session_comments enable row level security;
revoke all on public.session_comments from anon, authenticated;

-- Realtime: tín hiệu trên kênh riêng `comments:{session_id}`; client tự gọi list_comments.
create function app.broadcast_comments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'changed', 'comments:' || coalesce(new.session_id, old.session_id)::text, false);
  exception when others then
    null;
  end;
  return null;
end $$;
create trigger session_comments_broadcast after insert or delete on public.session_comments
  for each row execute function app.broadcast_comments();

-- IP người gọi (do Supabase/Cloudflare gắn vào header). Chỉ dùng để giới hạn tốc độ.
create function app.client_ip() returns text
language sql stable set search_path = '' as $$
  with h as (select nullif(current_setting('request.headers', true), '')::json as j)
  select coalesce(
    nullif(btrim(h.j ->> 'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(h.j ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'unknown')
  from h
$$;

-- =============================================================================
-- Cập nhật hàm cũ
-- =============================================================================

create or replace function app.remaining_count(p_session uuid) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.players p
   where p.session_id = p_session
     and not p.is_random
     and not exists (select 1 from public.team_members m where m.session_id = p_session and m.player_id = p.id)
     and not exists (select 1 from public.teams t where t.session_id = p_session and t.captain_player_id = p.id)
$$;

create or replace function app.validate_setup(p jsonb) returns void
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
  if coalesce(p ->> 'positionMode', 'FOLLOW') not in ('FOLLOW', 'FREE') then
    v_errs := v_errs || 'Chế độ pick không hợp lệ.'::text;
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
    v_cap := null;
    select x into v_cap from jsonb_array_elements(v_players) as e (x) where x ->> 'id' = v_team ->> 'captainId';
    if v_cap is null then
      v_errs := v_errs || format('Đội trưởng của %s không còn trong danh sách cầu thủ.', v_label);
    elsif coalesce((v_cap ->> 'fiftyFifty')::boolean, false) then
      v_errs := v_errs || format('Đội trưởng %s không thể nằm trong danh sách 50/50.', v_cap ->> 'fullName');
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
    v_errs := v_errs || 'Cần ít nhất 1 cầu thủ ngoài hai đội trưởng.'::text;
  end if;

  if cardinality(v_errs) > 0 then
    perform app.raise('INVALID_SETUP', array_to_string(v_errs, ' '));
  end if;
end $$;

create or replace function app.write_participants(p_session uuid, p jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.teams where session_id = p_session;
  delete from public.players where session_id = p_session;

  insert into public.players (id, session_id, full_name, nickname, avatar_url, sort_order, roster_member_id, is_random)
  select (x ->> 'id')::uuid, p_session, btrim(x ->> 'fullName'),
         nullif(btrim(x ->> 'nickname'), ''), nullif(btrim(x ->> 'avatarUrl'), ''), (ord - 1)::int,
         (select rm.id from public.roster_members rm where rm.id::text = x ->> 'rosterId'),
         coalesce((x ->> 'fiftyFifty')::boolean, false)
  from jsonb_array_elements(p -> 'players') with ordinality as e (x, ord);

  insert into public.player_positions (session_id, player_id, position)
  select distinct p_session, (x ->> 'id')::uuid, pos::public.position_code
  from jsonb_array_elements(p -> 'players') as e (x), jsonb_array_elements_text(x -> 'positions') as q (pos);

  insert into public.teams (session_id, side, name, color, captain_player_id, captain_position)
  select p_session, k::public.team_side, btrim(t ->> 'name'), lower(t ->> 'color'),
         (t ->> 'captainId')::uuid, (t ->> 'captainPosition')::public.position_code
  from jsonb_each(p -> 'teams') as e (k, t);
end $$;

create or replace function app.snapshot(p_session uuid) returns jsonb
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
    'positionMode', s.position_mode,
    'teams', (
      select jsonb_object_agg(t.side, jsonb_build_object(
               'side', t.side, 'name', t.name, 'color', t.color,
               'captainId', t.captain_player_id, 'captainPosition', t.captain_position))
      from public.teams t where t.session_id = s.id),
    'players', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', p.id, 'fullName', p.full_name, 'nickname', p.nickname, 'avatarUrl', p.avatar_url,
               'rosterId', p.roster_member_id,
               'fiftyFifty', case when p.is_random then true end,
               'positions', (select jsonb_agg(pp.position order by pp.position) from public.player_positions pp where pp.player_id = p.id)))
             order by p.sort_order)
      from public.players p where p.session_id = s.id), '[]'::jsonb),
    'coinFlip', case when s.coin_winner is null then null
                     else jsonb_build_object('winner', s.coin_winner, 'flippedAt', app.ms(s.coin_flipped_at)) end,
    'lottery', coalesce((
      select jsonb_agg(jsonb_build_object('playerId', m.player_id, 'side', t.side, 'position', m.position, 'squadRole', m.squad_role)
             order by m.random_order)
      from public.team_members m join public.teams t on t.id = m.team_id
      where m.session_id = s.id and m.is_random), '[]'::jsonb),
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

create or replace function public.create_session(p_key text, p_payload jsonb) returns jsonb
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

  insert into public.draft_sessions (code, match_name, formation_id, position_mode)
  values (v_code, btrim(p_payload ->> 'matchName'), app.resolve_formation(p_payload -> 'formation'),
          coalesce(p_payload ->> 'positionMode', 'FOLLOW'))
  returning id, expires_at into v_id, v_expiry;

  perform app.write_participants(v_id, p_payload);

  insert into public.session_access (session_id, side, token_hash)
  values (v_id, 'HOME', app.hash(v_home)), (v_id, 'AWAY', app.hash(v_away));

  return jsonb_build_object('code', v_code,
                            'captainTokens', jsonb_build_object('HOME', v_home, 'AWAY', v_away),
                            'expiresAt', app.ms(v_expiry));
end $$;

create or replace function public.update_setup(p_code text, p_token text, p_payload jsonb) returns void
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
     set match_name = btrim(p_payload ->> 'matchName'), formation_id = v_new,
         position_mode = coalesce(p_payload ->> 'positionMode', 'FOLLOW'), version = version + 1
   where id = s.id;
  perform app.write_participants(s.id, p_payload);
  if v_new <> s.formation_id then
    delete from public.formations f where f.id = s.formation_id and not f.is_preset;
  end if;
end $$;

-- BR-FF-02/03: quay 50/50 khi bắt đầu. Thuật toán = draftEngine.ts › drawLottery + placeLottery.
create or replace function public.start_draft(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s           public.draft_sessions := app.lock_session(p_code);
  v_remaining int;
  v_first     public.team_side;
  v_side      public.team_side;
  v_team      uuid;
  v_pos       public.position_code;
  v_role      public.squad_role;
  v_i         int := 0;
  r           record;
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

  v_first := case when get_byte(extensions.gen_random_bytes(1), 0) & 1 = 0 then 'HOME' else 'AWAY' end::public.team_side;
  for r in
    select p.id from public.players p
     where p.session_id = s.id and p.is_random
       and not exists (select 1 from public.teams t where t.session_id = s.id and t.captain_player_id = p.id)
     order by extensions.gen_random_bytes(8)          -- xáo trộn bằng CSPRNG
  loop
    v_side := case when v_i % 2 = 0 then v_first else app.other_side(v_first) end;
    select t.id into v_team from public.teams t where t.session_id = s.id and t.side = v_side;

    -- vị trí đầu tiên (GK → DF → MF → FW) mà người này đăng ký và đội còn slot chính thức
    v_pos := null;
    select pp.position into v_pos
      from public.player_positions pp
      join public.formation_slots fs on fs.formation_id = s.formation_id and fs.position = pp.position
     where pp.player_id = r.id
       and (select count(*) from public.team_members m
             where m.session_id = s.id and m.team_id = v_team and m.position = pp.position and m.squad_role = 'STARTER') < fs.slot_count
     order by pp.position
     limit 1;
    if v_pos is not null then
      v_role := 'STARTER';
    else
      select min(pp.position) into v_pos from public.player_positions pp where pp.player_id = r.id;
      v_role := 'SUB';
    end if;

    v_i := v_i + 1;
    insert into public.team_members (session_id, player_id, team_id, position, squad_role, is_captain, is_random, random_order, turn_no)
    values (s.id, r.id, v_team, v_pos, v_role, false, true, v_i, null);
  end loop;

  v_remaining := app.remaining_count(s.id);
  update public.draft_sessions
     set status = case when v_remaining = 0 then 'COMPLETED' else 'DRAFTING' end::public.session_status,
         next_turn_no = 1, free_position_turn_no = null,
         completed_reason = case when v_remaining = 0 then 'ALL_PICKED'::public.completed_reason end,
         completed_at = case when v_remaining = 0 then now() end,
         version = version + 1
   where id = s.id;
end $$;

create or replace function public.resolve_blocked(p_code text, p_token text, p_resolution text, p_expected_turn_no int) returns void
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

  if s.position_mode = 'FOLLOW' then   -- BR-PM-02: chế độ FREE không bao giờ bị chặn
    select d.position into v_required from public.draft_picks d where d.session_id = s.id and d.turn_no = v_turn - 1;
  end if;
  v_remaining := app.remaining_count(s.id);
  select count(*) into v_eligible from public.players p
   where p.session_id = s.id
     and not p.is_random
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

create or replace function public.make_pick(
  p_code text, p_token text, p_player_id uuid, p_position public.position_code, p_expected_turn_no int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s           public.draft_sessions := app.lock_session(p_code);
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
  if p_expected_turn_no is distinct from v_turn then perform app.raise('STALE_TURN'); end if;
  if v_side_tok <> v_side then perform app.raise('NOT_YOUR_TURN'); end if;

  if not exists (select 1 from public.players where id = p_player_id and session_id = s.id) then
    perform app.raise('PLAYER_NOT_FOUND');
  end if;
  if exists (select 1 from public.teams where session_id = s.id and captain_player_id = p_player_id) then
    perform app.raise('PLAYER_IS_CAPTAIN');
  end if;
  if exists (select 1 from public.players where id = p_player_id and is_random) then
    perform app.raise('PLAYER_ALREADY_PICKED', 'Người này thuộc danh sách 50/50 — được quay random, không pick.');
  end if;
  if exists (select 1 from public.team_members where session_id = s.id and player_id = p_player_id) then
    perform app.raise('PLAYER_ALREADY_PICKED');
  end if;
  if not exists (select 1 from public.player_positions where player_id = p_player_id and position = p_position) then
    perform app.raise('POSITION_NOT_PLAYABLE');
  end if;

  if s.position_mode = 'FREE' then
    v_rule := 'FREE';                                    -- BR-PM-02
  elsif v_is_leader then
    v_rule := 'LEADER_CHOICE';
  elsif s.free_position_turn_no = v_turn then
    v_rule := 'FREE_BY_ADMIN';
  else
    select d.position into v_required from public.draft_picks d where d.session_id = s.id and d.turn_no = v_turn - 1;
    if p_position is distinct from v_required then perform app.raise('POSITION_MISMATCH'); end if;
    v_rule := 'FOLLOW';
  end if;

  select t.id into v_team_id from public.teams t where t.session_id = s.id and t.side = v_side;
  select count(*) into v_starters from public.team_members m
   where m.session_id = s.id and m.team_id = v_team_id and m.position = p_position and m.squad_role = 'STARTER';
  select fs.slot_count into v_slots from public.formation_slots fs
   where fs.formation_id = s.formation_id and fs.position = p_position;
  v_role := case when v_starters < coalesce(v_slots, 0) then 'STARTER' else 'SUB' end;

  insert into public.draft_picks (session_id, turn_no, team_id, action, player_id, position, squad_role, position_rule, actor)
  values (s.id, v_turn, v_team_id, 'PICK', p_player_id, p_position, v_role, v_rule, 'CAPTAIN');
  insert into public.team_members (session_id, player_id, team_id, position, squad_role, is_captain, turn_no)
  values (s.id, p_player_id, v_team_id, p_position, v_role, false, v_turn);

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
  when unique_violation then perform app.raise('STALE_TURN');
end $$;

-- =============================================================================
-- RPC bình luận (BR-CM)
-- =============================================================================

create function public.list_comments(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.draft_sessions;
begin
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, ''));
  if not found then perform app.raise('NOT_FOUND'); end if;
  if now() >= s.expires_at then perform app.raise('SESSION_EXPIRED'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'authorName', c.author_name, 'body', c.body,
             'role', coalesce(c.role::text, 'SPECTATOR'), 'side', c.side,
             'createdAt', app.ms(c.created_at))
           order by c.created_at, c.id)
    from (select * from public.session_comments where session_id = s.id order by created_at desc limit 200) c), '[]'::jsonb);
end $$;

create function public.post_comment(p_code text, p_token text, p_author_name text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s       public.draft_sessions;
  v_name  text := btrim(regexp_replace(coalesce(p_author_name, ''), '\s+', ' ', 'g'));
  v_body  text := btrim(regexp_replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\n{3,}', E'\n\n', 'g'), E' \t\n\r');
  v_role  public.access_role;
  v_side  public.team_side;
  v_ip    text := app.client_ip();
  v_rate  bytea;
  v_ipkey bytea;
begin
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, ''));
  if not found then perform app.raise('NOT_FOUND'); end if;
  if now() >= s.expires_at then perform app.raise('SESSION_EXPIRED'); end if;

  if v_name = '' then perform app.raise('INVALID_INPUT', 'Nhập tên của bạn trước khi bình luận.'); end if;
  if char_length(v_name) > 30 then perform app.raise('INVALID_INPUT', 'Tên tối đa 30 ký tự.'); end if;
  if v_body = '' then perform app.raise('INVALID_INPUT', 'Bình luận đang để trống.'); end if;
  if char_length(v_body) > 300 then perform app.raise('INVALID_INPUT', 'Bình luận tối đa 300 ký tự.'); end if;

  if (select count(*) from public.session_comments where session_id = s.id) >= 1000 then
    perform app.raise('INVALID_STATE', 'Phiên đã đạt giới hạn số bình luận.');
  end if;

  -- BR-CM-04: chống spam theo (IP + tên) và theo IP
  v_rate  := extensions.digest(v_ip || '|' || lower(v_name), 'sha256');
  v_ipkey := extensions.digest(v_ip, 'sha256');
  if exists (select 1 from public.session_comments
              where session_id = s.id and rate_key = v_rate and created_at > now() - interval '2 seconds')
     or (select count(*) from public.session_comments
          where session_id = s.id and rate_key = v_rate and created_at > now() - interval '1 minute') >= 15
     or (select count(*) from public.session_comments
          where session_id = s.id and ip_key = v_ipkey and created_at > now() - interval '1 minute') >= 40 then
    perform app.raise('RATE_LIMITED');
  end if;

  -- Nhãn vai trò do server xác định từ token → không ai giả được "Admin"/"Đội trưởng"
  if app.is_admin(p_token) then
    v_role := 'ADMIN';
  else
    select 'CAPTAIN'::public.access_role, a.side into v_role, v_side from public.session_access a
     where a.session_id = s.id and a.revoked_at is null and a.token_hash = app.hash(p_token);
  end if;

  insert into public.session_comments (session_id, author_name, body, role, side, rate_key, ip_key)
  values (s.id, v_name, v_body, v_role, v_side, v_rate, v_ipkey);
end $$;

create function public.delete_comment(p_code text, p_token text, p_comment_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions;
begin
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, ''));
  if not found then perform app.raise('NOT_FOUND'); end if;
  perform app.require_admin(p_token);
  delete from public.session_comments where id = p_comment_id and session_id = s.id;
end $$;

-- ---------------------------------------------------------------- quyền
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
  public.make_pick(text, text, uuid, public.position_code, int),
  public.list_comments(text),
  public.post_comment(text, text, text, text),
  public.delete_comment(text, text, uuid)
to anon, authenticated;
