export const isPrivateKey = (s: string) => /-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(s);
