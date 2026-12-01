import fs from 'node:fs';
export default { server: { https: { key: fs.readFileSync('certs/localhost-key.pem'), cert: fs.readFileSync('certs/localhost.pem') } } };
