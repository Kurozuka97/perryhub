import { NextRequest, NextResponse } from 'next/server'
import { lookup } from 'node:dns/promises'
import { Agent } from 'undici'
import {
  PROXY_CSP_STRICT,
  ProxyRequestError,
  fetchProxyPayload,
  isPrivateAddress,
  parseProxyTarget,
  renderProxyErrorPage,
} from '@/lib/server/proxy'
import { getAllowedProxyHosts } from '@/lib/server/source-registry'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Best-effort in-memory rate limiting (per serverless instance).
// Mobile carriers put many users behind one CGNAT IP, so the budget is
// generous and headers-only health probes (check=1) get their own bucket
// instead of eating the page-load budget.
const RATE_WINDOW_MS = 60_000
const RATE_MAX_REQUESTS = 600
const RATE_MAX_PROBES = 600
const RATE_BUCKETS_MAX = 10_000

const rateBuckets = new Map<string, { count: number; resetAt: number }>()

function allowRequest(key: string, maxRequests: number): boolean {
  if (rateBuckets.size >= RATE_BUCKETS_MAX && !rateBuckets.has(key)) {
    pruneBuckets(Date.now())
  }
  const now = Date.now()
  let bucket = rateBuckets.get(key)

  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS }
    rateBuckets.set(key, bucket)
  }

  bucket.count += 1
  return bucket.count <= maxRequests
}

function pruneBuckets(now: number): void {
  for (const [staleKey, stale] of rateBuckets) {
    if (now >= stale.resetAt) rateBuckets.delete(staleKey)
  }
  if (rateBuckets.size >= RATE_BUCKETS_MAX) {
    const oldest = rateBuckets.keys().next().value
    if (oldest !== undefined) rateBuckets.delete(oldest)
  }
}

function clientKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return req.headers.get('x-real-ip') || 'unknown'
}

function errorResponse(error: ProxyRequestError): NextResponse {
  return new NextResponse(
    renderProxyErrorPage({
      title: 'Proxy unavailable',
      message: error.message,
      status: error.status,
      code: error.code,
    }),
    {
      status: error.status,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': PROXY_CSP_STRICT,
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': '*',
        'Referrer-Policy': 'no-referrer',
        'X-Proxy-Status': 'error',
        'X-Proxy-Error-Code': error.code,
        'X-Proxy-Error-Message': encodeURIComponent(error.message),
      },
      statusText: error.code,
    },
  )
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url')

  const isProbe = req.nextUrl.searchParams.get('check') === '1'
  if (!allowRequest(`${isProbe ? 'probe' : 'page'}:${clientKey(req)}`, isProbe ? RATE_MAX_PROBES : RATE_MAX_REQUESTS)) {
    return errorResponse(
      new ProxyRequestError(429, 'RATE_LIMITED', 'Too many proxy requests. Try again shortly.'),
    )
  }

  try {
    const target = parseProxyTarget(url || '')
    const allowedHosts = await getAllowedProxyHosts().catch(() => {
      throw new ProxyRequestError(503, 'SOURCE_REGISTRY_UNAVAILABLE', 'Source list is temporarily unavailable')
    })
    const dispatcher = new Agent({
      connect: {
        // Give the socket only the addresses we checked, while preserving
        // the original hostname for HTTP Host and TLS verification.
        lookup(hostname, options, callback) {
          void lookup(hostname, { ...options, all: true }).then((addresses) => {
            if (!addresses.length) {
              callback(Object.assign(new Error('No upstream addresses'), { code: 'ENOTFOUND' }), '')
            } else if (addresses.some(({ address }) => isPrivateAddress(address))) {
              callback(Object.assign(new Error('Non-public upstream address'), { code: 'PRIVATE_HOST_BLOCKED' }), '')
            } else if (options.all) {
              callback(null, addresses)
            } else {
              const { address, family } = addresses[0]
              callback(null, address, family)
            }
          }, (error: NodeJS.ErrnoException) => callback(error, ''))
        },
      },
    })
    const upstreamFetch: typeof fetch = (input, init) => {
      const options = { ...init, cache: 'no-store' as const, dispatcher }
      return fetch(input, options)
    }
    const payload = await fetchProxyPayload(target.href, upstreamFetch, {
      allowedHosts,
      signal: req.signal,
      checkOnly: isProbe,
    }).finally(() => dispatcher.destroy().catch(() => {}))

    return new NextResponse(payload.body, {
      status: payload.status,
      headers: {
        'Content-Type': payload.contentType,
        'Cache-Control': 'no-store',
        'X-Proxy-Status': payload.status >= 400 ? 'upstream-error' : 'ok',
        'Content-Security-Policy': payload.csp,
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': '*',
        'Referrer-Policy': 'no-referrer',
      },
    })
  } catch (error) {
    const proxyError =
      error instanceof ProxyRequestError
        ? error
        : new ProxyRequestError(502, 'UPSTREAM_FETCH_FAILED', 'Proxy error')

    return errorResponse(proxyError)
  }
}
