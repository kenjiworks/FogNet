const encoder = new TextEncoder();
const decoder = new TextDecoder();

const IV_LENGTH = 12;

const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
};

const fromBase64 = (value: string) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

const deriveKey = async (seed: string) => {
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(seed));
  return crypto.subtle.importKey('raw', hashBuffer, 'AES-GCM', false, ['encrypt', 'decrypt']);
};

export const encryptMessage = async (message: string, keySeed: number) => {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const key = await deriveKey(`fognet:${keySeed}`);
  const ciphertextBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(message));
  const ciphertextBytes = new Uint8Array(ciphertextBuffer);
  const payload = new Uint8Array(iv.length + ciphertextBytes.length);

  payload.set(iv, 0);
  payload.set(ciphertextBytes, iv.length);

  return toBase64(payload);
};

export const decryptMessage = async (payloadBase64: string, keySeed: number) => {
  const payload = fromBase64(payloadBase64);
  const iv = payload.slice(0, IV_LENGTH);
  const ciphertext = payload.slice(IV_LENGTH);
  const key = await deriveKey(`fognet:${keySeed}`);
  const clearBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return decoder.decode(clearBuffer);
};
