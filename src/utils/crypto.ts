export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateApiKeyMaterials(): Promise<{
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
  keyId: string;
}> {
  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  const token = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const rawKey = `kns_live_${token}`;
  const keyPrefix = rawKey.slice(0, 17);
  const keyHash = await sha256Hex(rawKey);
  const keyId = `key_${token.slice(0, 16)}`;

  return { rawKey, keyPrefix, keyHash, keyId };
}

export function generateSafeId(prefix: string): string {
  const randomBytes = new Uint8Array(8);
  crypto.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}
