const LIMIT = 20;
export const recent = () => pool.query('SELECT * FROM posts ORDER BY created_at DESC LIMIT ' + LIMIT);
