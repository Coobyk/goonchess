import { ApiError } from './online'

export interface ShareResult {
  id: string
  path: string
}

export interface StoredShare extends ShareResult {
  gcn: string
  createdAt?: number
}

async function apiError(response: Response, fallback: string): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string }
  return new ApiError(body.error ?? `${fallback}_${response.status}`, body.message)
}

export async function createShare(
  gcn: string,
  captcha: { challenge: string; solution: string },
): Promise<ShareResult> {
  const response = await fetch('/api/shares', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ gcn, captcha }),
  })
  if (!response.ok) throw await apiError(response, 'share_failed')
  return (await response.json()) as ShareResult
}

export async function fetchShare(id: string, signal?: AbortSignal): Promise<StoredShare> {
  const response = await fetch(`/api/shares/${encodeURIComponent(id)}`, { signal, cache: 'no-store' })
  if (!response.ok) throw await apiError(response, 'share_fetch_failed')
  return (await response.json()) as StoredShare
}
