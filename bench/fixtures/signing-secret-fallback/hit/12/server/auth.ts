import jwt from 'jsonwebtoken';
const JWT_SECRET = 'hardcoded-secret-value';
export const verify = (token: string) => jwt.verify(token, JWT_SECRET);
