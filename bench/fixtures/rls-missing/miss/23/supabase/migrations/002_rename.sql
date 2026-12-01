alter table public.notes rename to entries;
alter table public.entries enable row level security;
create policy "own" on public.entries for all using (auth.uid() is not null);
