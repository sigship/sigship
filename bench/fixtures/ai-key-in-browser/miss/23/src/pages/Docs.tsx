const SUPABASE = import.meta.env.VITE_SUPABASE_URL;
export const links = { models: 'https://openrouter.ai/api/v1/models', status: `${SUPABASE}/functions/v1/status` };
