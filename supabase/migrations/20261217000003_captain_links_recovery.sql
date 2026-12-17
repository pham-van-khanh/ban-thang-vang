-- =============================================================================
-- v0.5 — Admin xem lại link đội trưởng trên bất kỳ thiết bị nào (BR-RL-10)
--   Token đội trưởng vẫn được xác thực bằng hash như cũ. Thêm một bản MÃ HÓA bằng chính mã Admin
--   (pgp_sym_encrypt) → chỉ người có mã Admin giải mã được; lộ dữ liệu DB cũng không lộ token.
--   Phiên tạo trước file này chưa có bản mã hóa → Admin bấm "Tạo lại link đội trưởng".
--   Đổi mã Admin thì các bản mã hóa cũ không giải được nữa → cũng tạo lại link.
-- Chạy SAU 20261217000002_match_results_history.sql. Chạy lại an toàn (idempotent).
-- =============================================================================

alter table public.session_access add column if not exists token_enc bytea;

create or replace function app.encrypt_token(p_token text, p_key text) returns bytea
language sql volatile set search_path = '' as $$
  select extensions.pgp_sym_encrypt(p_token, p_key, 'cipher-algo=aes256')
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

  insert into public.session_access (session_id, side, token_hash, token_enc)
  values (v_id, 'HOME', app.hash(v_home), app.encrypt_token(v_home, p_key)),
         (v_id, 'AWAY', app.hash(v_away), app.encrypt_token(v_away, p_key));

  return jsonb_build_object('code', v_code,
                            'captainTokens', jsonb_build_object('HOME', v_home, 'AWAY', v_away),
                            'expiresAt', app.ms(v_expiry));
end $$;

create or replace function public.rotate_captain_links(p_code text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s      public.draft_sessions := app.lock_session(p_code);
  v_home text := app.gen_token();
  v_away text := app.gen_token();
begin
  perform app.require_admin(p_token);
  update public.session_access set revoked_at = now() where session_id = s.id and revoked_at is null;
  insert into public.session_access (session_id, side, token_hash, token_enc)
  values (s.id, 'HOME', app.hash(v_home), app.encrypt_token(v_home, p_token)),
         (s.id, 'AWAY', app.hash(v_away), app.encrypt_token(v_away, p_token));
  update public.draft_sessions set version = version + 1 where id = s.id;   -- đẩy đội trưởng cũ về chế độ xem
  return jsonb_build_object('HOME', v_home, 'AWAY', v_away);
end $$;

-- Link hiện hành của 2 đội trưởng. null = phiên cũ chưa có bản mã hóa / mã Admin đã đổi / phiên quá 48h.
create or replace function public.get_captain_links(p_code text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s      public.draft_sessions;
  v_home text;
  v_away text;
begin
  perform app.require_admin(p_token);
  select * into s from public.draft_sessions where code = upper(coalesce(p_code, ''));
  if not found then perform app.raise('NOT_FOUND'); end if;
  if now() >= s.expires_at then return null; end if;   -- link đội trưởng hết tác dụng sau 48h
  begin
    select extensions.pgp_sym_decrypt(a.token_enc, p_token) into v_home
      from public.session_access a where a.session_id = s.id and a.side = 'HOME' and a.revoked_at is null;
    select extensions.pgp_sym_decrypt(a.token_enc, p_token) into v_away
      from public.session_access a where a.session_id = s.id and a.side = 'AWAY' and a.revoked_at is null;
  exception when others then
    return null;   -- mã Admin đã đổi kể từ lúc tạo link
  end;
  if v_home is null or v_away is null then return null; end if;
  return jsonb_build_object('HOME', v_home, 'AWAY', v_away);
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
  public.get_captain_links(text, text),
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
