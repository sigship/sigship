module.exports = {
  expo: {
    name: 'Crew',
    extra: {
      supabaseUrl: process.env.SUPABASE_URL,
      supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    },
  },
};
