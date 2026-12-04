import type { RequestHandler } from 'express';

/** Dependency failures remove traffic without restarting a healthy process. */
export function createReadinessHandler(check: () => Promise<unknown>, timeoutMs = 3000): RequestHandler {
  return async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(check),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Readiness timeout')), timeoutMs); }),
      ]);
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'not_ready' });
    } finally {
      clearTimeout(timer);
    }
  };
}
