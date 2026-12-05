export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiJson<T>(
  url: string,
  options?: {
    method?: string;
    body?: unknown;
    token?: string | null;
  }
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body !== undefined && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (options?.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const res = await fetch(url, {
    method: options?.method || 'GET',
    headers,
    body:
      options?.body === undefined
        ? undefined
        : options.body instanceof FormData
        ? options.body
        : JSON.stringify(options.body),
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? ((await res.json().catch(() => ({}))) as { error?: string } & T)
    : ({} as { error?: string } & T);

  if (!res.ok) {
    if (data.error) {
      throw new ApiError(data.error, res.status);
    }
    if (res.status === 404) {
      throw new ApiError(
        'Server API tidak ditemukan (404). Pastikan backend Node.js atau Vercel API aktif.',
        res.status
      );
    }
    throw new ApiError(`Permintaan gagal (${res.status})`, res.status);
  }
  return data;
}

export function getWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}
