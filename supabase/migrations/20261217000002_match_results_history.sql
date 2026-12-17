-- =============================================================================
-- v0.4 — Kết quả trận, lịch sử trận, hiệu suất chiến thắng
--   BR-MR  : Admin ghi đội thắng / hòa (không tỉ số), đổi được, cả sau 48h
--   BR-LC-07: phiên ĐÃ CHIA ĐỘI XONG được giữ làm lịch sử tới khi Admin xóa;
--             phiên chưa xong vẫn hết hạn sau 48h và bị dọn như cũ;
--             link đội trưởng vẫn hết tác dụng sau 48h
--   BR-HS  : "/" — phiên đang diễn ra thì chỉ hiện phiên đó; không thì trận gần nhất + lịch sử
--   BR-ST  : % thắng = thắng / số trận đã có kết quả (hòa tính là đã đá), chỉ thành viên trong danh sách đội
-- Chạy SAU 20261217000001_free_mode_fifty_comments.sql. Chạy lại an toàn (idempotent).
-- =============================================================================

-- ---------------------------------------------------------------- schema
alter table public.draft_sessions
  add column if not exists match_result text,
  add column if not exists result_at    timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'draft_sessions_match_result_value') then
    alter table public.draft_sessions
      add constraint draft_sessions_match_result_value check (match_result in ('HOME', 'AWAY', 'DRAW')),
      add constraint draft_sessions_result_pair        check ((match_result is null) = (result_at is null)),
      add constraint draft_sessions_result_completed   check (match_result is null or status = 'COMPLETED');
  end if;
end $$;

create index if not exists draft_sessions_completed
  on public.draft_sessions (created_at desc) where status = 'COMPLETED';

-- Bình luận của trận được giữ lâu dài → bỏ dấu vết chống spam (hash IP) khi phiên hết 48h.
alter table public.session_comments alter column rate_key drop not null;
alter table public.session_comments alter column ip_key   drop not null;

-- ---------------------------------------------------------------- snapshot (+ matchResult, resultAt)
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
    'matchResult', s.match_result,
    'resultAt', app.ms(s.result_at),
    'version', s.version)
  from public.draft_sessions s where s.id = p_session
$$;

-- Phiên xem được: còn hạn, hoặc đã chia đội xong (lịch sử).
create or replace function app.find_viewable(p_code text) returns public.draft_sessions
language plpgsql stable set search_path = '' as $$
declare s public.draft_sessions;
begin
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, ''));
  if not found then perform app.raise('NOT_FOUND'); end if;
  if s.status <> 'COMPLETED' and now() >= s.expires_at then perform app.raise('SESSION_EXPIRED'); end if;
  return s;
end $$;

-- ---------------------------------------------------------------- dọn dẹp (BR-LC-07)
create or replace function app.purge_expired() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Phiên chưa chia đội xong: xóa hẳn 1h sau khi hết hạn (như cũ). Phiên đã xong: giữ làm lịch sử.
  delete from public.draft_sessions
   where status <> 'COMPLETED' and expires_at < now() - interval '1 hour';   -- cascade
  -- Hết 48h thì bình luận không gửi thêm được nữa → bỏ hash IP dùng để chống spam.
  update public.session_comments c set rate_key = null, ip_key = null
    from public.draft_sessions s
   where s.id = c.session_id and s.expires_at < now() and (c.rate_key is not null or c.ip_key is not null);
  delete from public.formations f
   where not f.is_preset
     and not exists (select 1 from public.draft_sessions s where s.formation_id = f.id);
end $$;

-- ---------------------------------------------------------------- reset xóa luôn kết quả trận
create or replace function public.reset_draft(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions := app.lock_session(p_code);
begin
  perform app.require_admin(p_token);
  if s.status not in ('DRAFTING', 'COMPLETED') then perform app.raise('INVALID_STATE'); end if;
  delete from public.draft_picks where session_id = s.id;
  delete from public.team_members where session_id = s.id;
  -- BR-LC-05: giữ kết quả tung đồng xu, không gia hạn phiên. BR-MR-04: đội thay đổi → bỏ kết quả trận.
  update public.draft_sessions
     set status = 'WAITING', next_turn_no = 1, free_position_turn_no = null,
         completed_reason = null, completed_at = null, match_result = null, result_at = null,
         version = version + 1
   where id = s.id;
end $$;

-- ---------------------------------------------------------------- RPC Admin
create or replace function public.list_sessions(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin(p_key);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'code', s.code, 'matchName', s.match_name,
             'status', case when s.status <> 'COMPLETED' and now() >= s.expires_at then 'EXPIRED' else s.status::text end,
             'createdAt', app.ms(s.created_at), 'expiresAt', app.ms(s.expires_at),
             'completedAt', app.ms(s.completed_at), 'matchResult', s.match_result,
             'teams', (select jsonb_object_agg(t.side, jsonb_build_object('name', t.name, 'color', t.color))
                       from public.teams t where t.session_id = s.id),
             'playerCount', (select count(*) from public.players p where p.session_id = s.id))
           order by s.created_at desc)
    from public.draft_sessions s), '[]'::jsonb);
end $$;

-- BR-MR: ghi / đổi / xóa kết quả (p_result null = xóa). Không giới hạn 48h.
create or replace function public.set_match_result(p_code text, p_token text, p_result text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.draft_sessions;
begin
  perform app.require_admin(p_token);
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, '')) for update;
  if not found then perform app.raise('NOT_FOUND'); end if;
  if s.status <> 'COMPLETED' then perform app.raise('INVALID_STATE', 'Chỉ cập nhật kết quả khi đã chia đội xong.'); end if;
  if p_result is not null and p_result not in ('HOME', 'AWAY', 'DRAW') then
    perform app.raise('INVALID_INPUT', 'Kết quả không hợp lệ.');
  end if;
  if s.match_result is not distinct from p_result then return; end if;
  update public.draft_sessions
     set match_result = p_result,
         result_at = case when p_result is null then null else now() end,
         version = version + 1
   where id = s.id;
end $$;

-- BR-HS-04: xóa hẳn một phiên / trận (cascade: người chơi, đội, lượt pick, bình luận…).
create or replace function public.delete_session(p_code text, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_formation uuid;
begin
  perform app.require_admin(p_token);
  delete from public.draft_sessions where code = upper(coalesce(p_code, ''))
  returning formation_id into v_formation;
  if not found then perform app.raise('NOT_FOUND'); end if;
  delete from public.formations f
   where f.id = v_formation and not f.is_preset
     and not exists (select 1 from public.draft_sessions s where s.formation_id = f.id);
end $$;

-- ---------------------------------------------------------------- RPC công khai
-- BR-HS-01: phiên đang diễn ra (chưa xong, còn hạn) mới nhất; không có thì trận đã xong gần nhất.
create or replace function public.get_current_session() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.code from public.draft_sessions s
      where s.status <> 'COMPLETED' and s.expires_at > now()
      order by s.created_at desc limit 1),
    (select s.code from public.draft_sessions s
      where s.status = 'COMPLETED'
      order by s.created_at desc limit 1))
$$;

create or replace function public.get_session(p_code text, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s      public.draft_sessions := app.find_viewable(p_code);
  v_role text := 'SPECTATOR';
  v_side public.team_side;
begin
  if app.is_admin(p_token) then
    v_role := 'ADMIN';
  elsif now() < s.expires_at then              -- link đội trưởng chỉ có tác dụng trong 48h
    select a.side into v_side from public.session_access a
     where a.session_id = s.id and a.revoked_at is null and a.token_hash = app.hash(p_token);
    if found then v_role := 'CAPTAIN'; end if;
  end if;

  return jsonb_build_object(
    'snapshot', app.snapshot(s.id),
    'viewer', jsonb_build_object('role', v_role, 'side', v_side),
    'serverNow', app.ms(clock_timestamp()));
end $$;

-- BR-HS-02: các trận đã chia đội xong, mới nhất trước.
create or replace function public.list_matches() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', s.code, 'matchName', s.match_name,
           'createdAt', app.ms(s.created_at), 'completedAt', app.ms(s.completed_at),
           'result', s.match_result,
           'teams', (select jsonb_object_agg(t.side, jsonb_build_object('name', t.name, 'color', t.color))
                     from public.teams t where t.session_id = s.id),
           'playerCount', (select count(*) from public.players p where p.session_id = s.id))
         order by s.created_at desc), '[]'::jsonb)
  from (select * from public.draft_sessions where status = 'COMPLETED' order by created_at desc limit 500) s
$$;

-- BR-ST: thống kê theo thành viên danh sách đội; chỉ trận đã có kết quả. Khách (roster_member_id null) không tính.
create or replace function public.get_player_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  with part as (
    select p.roster_member_id as rid, t.side::text as side, s.match_result as result
      from public.draft_sessions s
      join public.team_members m on m.session_id = s.id
      join public.teams t on t.id = m.team_id
      join public.players p on p.session_id = s.id and p.id = m.player_id
     where s.status = 'COMPLETED' and s.match_result is not null and p.roster_member_id is not null
  ), agg as (
    select rid,
           count(*)::int                                                as played,
           count(*) filter (where result = side)::int                   as wins,
           count(*) filter (where result = 'DRAW')::int                 as draws,
           count(*) filter (where result <> side and result <> 'DRAW')::int as losses
      from part group by rid
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'rosterId', r.id, 'fullName', r.full_name, 'nickname', r.nickname, 'avatarUrl', r.avatar_url,
           'played', a.played, 'wins', a.wins, 'draws', a.draws, 'losses', a.losses))
         order by a.wins::numeric / a.played desc, a.played desc, r.full_name), '[]'::jsonb)
  from agg a join public.roster_members r on r.id = a.rid
$$;

-- Bình luận của trận đã xong vẫn đọc được sau 48h (gửi thêm thì không — post_comment giữ nguyên).
create or replace function public.list_comments(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.draft_sessions := app.find_viewable(p_code);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'authorName', c.author_name, 'body', c.body,
             'role', coalesce(c.role::text, 'SPECTATOR'), 'side', c.side,
             'createdAt', app.ms(c.created_at))
           order by c.created_at, c.id)
    from (select * from public.session_comments where session_id = s.id order by created_at desc limit 200) c), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- quyền
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema app from public, anon, authenticated;

grant execute on function
  public.verify_admin(text),
  public.get_roster(text),
  public.save_roster(text, jsonb),
  public.list_sessions(text),
  public.delete_session(text, text),
  public.get_current_session(),
  public.get_session(text, text),
  public.list_matches(),
  public.get_player_stats(),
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
  public.set_match_result(text, text, text),
  public.make_pick(text, text, uuid, public.position_code, int),
  public.list_comments(text),
  public.post_comment(text, text, text, text),
  public.delete_comment(text, text, uuid)
to anon, authenticated;
