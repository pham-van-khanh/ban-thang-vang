-- Dọn phiên hết hạn > 1 giờ (BR-LC-03) — chạy mỗi giờ.
create extension if not exists pg_cron;

select cron.schedule('purge-expired-drafts', '7 * * * *', $$select app.purge_expired()$$);

-- Danh sách đội của CLB (BR-RO-01). Admin chỉnh sửa tiếp trong /admin.
-- Chỉ chèn khi danh sách đang trống để không ghi đè dữ liệu thật.
do $$
begin
  if exists (select 1 from public.roster_members) then return; end if;

  with src (ord, full_name, pos) as (values
    ( 1, 'Bem',          'DF'), ( 2, 'Hoàng Minh',  'DF'), ( 3, 'Sơn Nguyễn',  'MF'),
    ( 4, 'Vu Dao',       'DF'), ( 5, 'Thịnh Nguyễn','DF'), ( 6, 'Đức Anh',     'FW'),
    ( 7, 'Ngọc Hưng',    'FW'), ( 8, 'Hải Lợi',     'DF'), ( 9, 'Hamt',        'DF'),
    (10, 'Tuan SB',      'DF'), (11, 'Hoàng Việt',  'MF'), (12, 'Quang Anh',   'DF'),
    (13, 'Phan Vũ',      'DF'), (14, 'Phong',       'MF'), (15, 'Pukgy',       'FW'),
    (16, 'Thanh Chu',    'GK'), (17, 'Trần Nghĩa',  'DF'), (18, 'Truong Bui',  'FW'),
    (19, 'Tùng Nguyễn',  'DF'), (20, 'Hoàng Sơn',   'MF'), (21, 'Ngọc Hiếu',   'FW'),
    (22, 'Phạm Khánh',   'MF'), (23, 'Quân Trần',   'MF')
  ), ins as (
    insert into public.roster_members (full_name, sort_order)
    select full_name, ord - 1 from src order by ord
    returning id, sort_order
  )
  insert into public.roster_member_positions (member_id, position)
  select ins.id, src.pos::public.position_code
  from ins join src on src.ord - 1 = ins.sort_order;
end $$;
