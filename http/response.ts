export interface ResponseEnvelope {
  code: number
  data?: unknown
  message?: string
  msg?: string
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Native Vapor requests may return either an object or a JSON string. */
export function decodeResponseData(raw: unknown): unknown {
  if (typeof raw !== 'string') {
    return raw
  }
  try {
    return JSON.parse(raw) as unknown
  }
  catch {
    return raw
  }
}

export function parseResponseEnvelope(raw: unknown): ResponseEnvelope | undefined {
  const decoded = decodeResponseData(raw)
  if (!isRecord(decoded) || typeof decoded.code !== 'number') {
    return undefined
  }
  return {
    code: decoded.code,
    data: decoded.data,
    message: typeof decoded.message === 'string' ? decoded.message : undefined,
    msg: typeof decoded.msg === 'string' ? decoded.msg : undefined,
  }
}

export function getResponseMessage(raw: unknown, fallback = '请求错误'): string {
  const response = parseResponseEnvelope(raw)
  return response?.message || response?.msg || fallback
}
