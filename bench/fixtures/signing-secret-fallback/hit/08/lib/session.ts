import { SignJWT } from 'jose';
const key = new TextEncoder().encode('my-secret-key-for-sessions');
export const seal = (sub: string) => new SignJWT({ sub }).setProtectedHeader({ alg: 'HS256' }).sign(key);
