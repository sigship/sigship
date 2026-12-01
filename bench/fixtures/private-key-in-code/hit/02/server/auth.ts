import { readFileSync } from 'node:fs';
export const privateKey = readFileSync(new URL('./keys/jwt-private.pem', import.meta.url));
