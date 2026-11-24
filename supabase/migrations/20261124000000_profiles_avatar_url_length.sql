-- Caps avatar_url at 2048 characters (a normal web address limit), so nobody can store a huge
-- string there. People can update this column themselves, so the database enforces it.
alter table public.profiles
  add constraint profiles_avatar_url_length
  check (avatar_url is null or char_length(avatar_url) <= 2048);
