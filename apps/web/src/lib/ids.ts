/** Client-generated idempotency key: matches /^[A-Za-z0-9_-]{8,64}$/ (see shared ActionSubmitSchema). */
export function newSubmissionId(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && 'getRandomValues' in globalThis.crypto) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = 's';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}
