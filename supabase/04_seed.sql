-- 04_seed.sql: SAMPLE categories only. Safe to run once; contains no books or users.
insert into public.categories (name, slug, description) values
  ('Fiction',          'fiction',          'Novels and short stories'),
  ('Non-Fiction',      'non-fiction',      'Real-world topics and essays'),
  ('Science',          'science',          'Science and nature'),
  ('Technology',       'technology',       'Programming, computing and engineering'),
  ('History',          'history',          'History and biography'),
  ('Self-Development', 'self-development', 'Personal growth and productivity'),
  ('Poetry',           'poetry',           'Poetry collections'),
  ('Children',         'children',         'Books for young readers')
on conflict (slug) do nothing;

-- To create your first admin: sign up in the app, then run (replace the email):
--   update public.profiles set role = 'admin'
--   where id = (select id from auth.users where email = 'you@example.com');
