/** What goes wrong. `code` says what kind of problem it is, and `message` says it to a person. */
export class MediaError extends Error {
  constructor(code, message, options) { super(message, options); this.name = 'MediaError'; this.code = code }
}

/** Errors as plain objects, because a message between threads loses the class and the fields of an error. */
export const pack = (e) => ({ code: e.code && typeof e.code === 'string' ? e.code : 'internal', message: e.message || String(e), stack: e.stack })
export const unpack = (e) => new MediaError(e.code, e.message, { cause: e.stack })
