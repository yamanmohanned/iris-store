import type { NextFunction, Request, Response } from 'express';

/** One JSON line per request (method, path without query string, status, ms). The query string is never logged. */
export function requestLogger(write: (line: string) => void = (l) => process.stdout.write(`${l}\n`)) {
  return (req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      write(JSON.stringify({ t: new Date().toISOString(), method: req.method, path: req.path, status: res.statusCode, ms: Number((process.hrtime.bigint() - start) / 1_000_000n) }));
    });
    next();
  };
}
