import { exec } from 'node:child_process';
test('convert', () => { const req = { body: { f: 'a' } }; exec(`echo ${req.body.f}`); });
