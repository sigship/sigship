import { createClient } from '@/lib/supabase/server';
test('insert', async () => {
  const req = new Request('http://x', { method: 'POST', body: '{}' });
  const { message } = await req.json();
  await (await createClient()).from('feedback').insert({ message });
});
