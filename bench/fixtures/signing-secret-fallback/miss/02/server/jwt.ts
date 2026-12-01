const JWT_SECRET = process.env.JWT_SECRET || 'dev-only';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) throw new Error('Set JWT_SECRET');
export { JWT_SECRET };
