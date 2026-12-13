export class StorefrontError extends Error {
    constructor(public status: number, public code?: string) {
        super('Storefront request failed')
        Object.setPrototypeOf(this, StorefrontError.prototype)
    }
}

export async function storefrontRequest<T>(
    path: string, options?: { csrf: string; body?: unknown; idempotencyKey?: string; method?: "POST" | "PUT" | "DELETE" },
): Promise<T> {
    const response = await fetch('/api/' + path, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
            Accept: 'application/json',
            ...(options ? { 'Content-Type': 'application/json', 'X-CSRFToken': options.csrf } : {}),
            ...(options?.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        },
        ...(options ? { method: options.method ?? 'POST', body: JSON.stringify(options.body ?? {}) } : {}),
    })
    if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new StorefrontError(response.status, typeof data?.code === 'string' ? data.code : undefined)
    }
    if (response.status === 204) return undefined as T
    return response.json() as Promise<T>
}
