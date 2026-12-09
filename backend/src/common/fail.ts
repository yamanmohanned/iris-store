/** A deliberate, user-facing error: becomes `{ok:false,error}` with the given HTTP status (PHP `iris_fail`). */
export class Fail extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'Fail';
  }
}

export function fail(message: string, status = 400): never {
  throw new Fail(message, status);
}

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** `{ok:true, ...data}` — the success envelope of every JSON route. */
export const ok = (data: Json = {}): Json => ({ ok: true, ...data });
