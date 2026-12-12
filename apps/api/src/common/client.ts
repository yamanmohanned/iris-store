import type { Request } from 'express';

/** عنوان الزائر لحدود المعدل؛ يعتمد على TRUST_PROXY (انظر main.ts). */
export const clientIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? 'unknown';
