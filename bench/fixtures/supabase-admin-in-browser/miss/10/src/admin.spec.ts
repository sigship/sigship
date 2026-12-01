import { createClient } from '@supabase/supabase-js';
const admin = createClient('http://127.0.0.1:54321', process.env.SUPABASE_SERVICE_ROLE_KEY!);
test('x', async () => expect(admin).toBeTruthy());
