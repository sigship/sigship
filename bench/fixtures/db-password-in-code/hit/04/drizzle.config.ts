import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'postgresql', schema: './src/db/schema.ts', dbCredentials: { url: 'postgres://<<SPLIT>>postgres.qwertyuiop:vvS3jl554676@aws-0-us-east-1.pooler.supabase.com:6543/postgres' } });
