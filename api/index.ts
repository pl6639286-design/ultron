import type { Request, Response } from 'express';
import { createApiApp } from '../server.js';

let cachedApp: ReturnType<typeof createApiApp> | null = null;
let initError: string | null = null;

try {
  cachedApp = createApiApp();
} catch (err) {
  initError = err instanceof Error ? err.message : String(err);
}

export default function handler(req: Request, res: Response) {
  if (initError || !cachedApp) {
    res.status(500).json({ error: `Server init failed: ${initError || 'Unknown error'}` });
    return;
  }
  try {
    return cachedApp(req, res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).json({ error: `Server handler error: ${msg}` });
    }
  }
}
