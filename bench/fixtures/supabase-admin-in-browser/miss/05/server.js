import express from 'express';
import { createClient } from '@supabase/supabase-js';
const app = express();
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
app.get('/health', (req, res) => res.json({ ok: true }));
app.listen(3000);
