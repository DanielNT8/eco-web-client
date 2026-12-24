function fallbackUuidV4() {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const val = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export function generateIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return fallbackUuidV4();
}

function serializePayload(payload) {
  if (payload === null || payload === undefined) {
    return String(payload);
  }
  if (typeof payload !== 'object') {
    return JSON.stringify(payload);
  }
  if (Array.isArray(payload)) {
    return `[${payload.map(serializePayload).join(',')}]`;
  }
  const sortedKeys = Object.keys(payload).sort();
  return `{${sortedKeys
    .map((key) => `${JSON.stringify(key)}:${serializePayload(payload[key])}`)
    .join(',')}}`;
}

/**
 * Manages an Idempotency-Key UUID that stays stable across retries of the
 * identical payload and rotates automatically whenever the payload changes
 * or reset() is called.
 */
export function createIdempotencyManager() {
  let currentSignature = null;
  let currentKey = null;

  return {
    getKey(payload) {
      const nextSignature = serializePayload(payload);
      if (currentKey && currentSignature === nextSignature) {
        return currentKey;
      }
      currentSignature = nextSignature;
      currentKey = generateIdempotencyKey();
      return currentKey;
    },
    getCurrentKey() {
      return currentKey;
    },
    reset() {
      currentSignature = null;
      currentKey = null;
    },
  };
}
