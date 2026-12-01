import { Pool } from 'pg';
// e.g. postgresql://<<SPLIT>>postgres.ref:[YOUR-PASSWORD]@aws-0-us-east-1.pooler.supabase.com:6543/postgres
export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
