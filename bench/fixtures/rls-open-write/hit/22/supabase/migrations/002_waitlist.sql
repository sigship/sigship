create table public.waitlist (id uuid primary key default gen_random_uuid(), email text not null);
alter table public.waitlist enable row level security;
create policy "Anyone can join the waitlist" on public.waitlist for insert to anon with check (true);
