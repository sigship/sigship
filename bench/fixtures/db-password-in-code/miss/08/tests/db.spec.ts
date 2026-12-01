const url = 'postgresql://<<SPLIT>>app:zYqysY561656@db.qwertyuiopasdf.supabase.co:5432/postgres';
test('url', () => expect(url).toContain('postgres'));
