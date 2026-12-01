import type { Express } from 'express';
import { exec } from 'node:child_process';
export function register(app: Express) {
  app.post('/api/convert', (req, res) => {
    const { fileId, format } = req.body;
    exec(`ffmpeg -i uploads/${fileId} -y converted/${fileId}.${format}`, () => res.json({ ok: true }));
  });
}
