create table public.waitlist (id uuid primary key, email text);
alter table public.waitlist enable row level security;
create policy "open" on public.waitlist for update using (true);
