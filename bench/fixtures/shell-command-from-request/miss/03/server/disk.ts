import { exec } from 'node:child_process';
const UPLOAD_DIR = '/var/data/uploads';
export const usage = (req, res) => exec(`du -sh ${UPLOAD_DIR}`, (e, out) => res.send(out));
