/** Shared validation for server-backed GCN short links. */

export const SHARE_ID_LENGTH = 12
export const SHARE_ID_PATTERN = /^[0-9abcdefghjkmnpqrstvwxyz]{12}$/
/** 128 KiB of transport text is far beyond an ordinary game and still a small SQLite row. */
export const MAX_SHARE_GCN_LENGTH = 128 * 1024
export const MAX_SHARE_COUNT = 5000
export const MAX_SHARE_BYTES = 64 * 1024 * 1024
/** Shares are temporary links; old rows are removed before storage pressure matters. */
export const SHARE_TTL_MS = 90 * 24 * 60 * 60 * 1000

export function normalizeShareGcn(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const gcn = value.trim()
  if (!gcn || gcn.length > MAX_SHARE_GCN_LENGTH) return null
  if (!/^gcn0\.[A-Za-z0-9_-]+$/.test(gcn)) return null
  if ((gcn.length - 'gcn0.'.length) % 4 === 1) return null
  return gcn
}
