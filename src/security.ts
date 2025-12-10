/**
 * OpenPhone Relay - Security Utilities
 */

// Validate Team ID format (32 alphanumeric chars)
export function isValidTeamId(teamId: string): boolean {
  return /^[a-zA-Z0-9]{32}$/.test(teamId);
}

// Validate Team Secret format (48 alphanumeric chars)
export function isValidTeamSecret(secret: string): boolean {
  return /^[a-zA-Z0-9]{48}$/.test(secret);
}

// Timing-safe string comparison (prevents timing attacks)
export function secureCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

// Verify OpenPhone webhook signature (optional enhanced security)
export async function verifyOpenPhoneSignature(
  payload: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!signature || !secret) {
    return false;
  }

  try {
    // OpenPhone uses HMAC-SHA256
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const signatureBuffer = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(payload)
    );

    const computedSignature = 'sha256=' + bufferToHex(signatureBuffer);
    return secureCompare(computedSignature, signature);
  } catch {
    return false;
  }
}

// Convert ArrayBuffer to hex string
function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// Sanitize log output (never log full IDs or secrets)
export function sanitizeForLog(teamId: string): string {
  if (!teamId || teamId.length < 8) return '***';
  return teamId.substring(0, 8) + '...';
}

// Simple in-memory rate limiter for Durable Object
export class RateLimiter {
  private records: Map<string, { count: number; resetAt: number }> = new Map();
  
  constructor(
    private maxRequests: number,
    private windowMs: number
  ) {}

  isAllowed(key: string): boolean {
    const now = Date.now();
    const record = this.records.get(key);

    if (!record || now > record.resetAt) {
      this.records.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }

    if (record.count >= this.maxRequests) {
      return false;
    }

    record.count++;
    return true;
  }

  // Clean up old records periodically
  cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.records) {
      if (now > record.resetAt) {
        this.records.delete(key);
      }
    }
  }
}
