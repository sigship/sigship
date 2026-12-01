test('signup', async () => { await supabase.auth.signUp({ email: 'a@b.co', password: 'x' }); });
