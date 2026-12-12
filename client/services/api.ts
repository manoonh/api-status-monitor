export class ClientError extends Error {}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  if (response.status === 204 && response.ok) return undefined as T;
  const body = (await response.json().catch(() => {
    throw new ClientError('The server returned an unreadable response.');
  })) as { data?: T; error?: { message: string; details?: { field: string; message: string }[] } };
  if (!response.ok)
    throw new ClientError(
      body.error?.details
        ?.map((detail) => `${detail.field || 'Request'}: ${detail.message}`)
        .join(' · ') ||
        body.error?.message ||
        `Request failed (HTTP ${response.status}).`,
    );
  return body.data as T;
}
