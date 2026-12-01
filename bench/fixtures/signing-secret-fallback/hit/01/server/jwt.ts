import jwt from 'jsonwebtoken';
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
export const signToken = (sub: string) => jwt.sign({ sub }, JWT_SECRET, { expiresIn: '7d' });
