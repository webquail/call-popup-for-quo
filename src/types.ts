/**
 * OpenPhone Relay - Type Definitions
 */

// Environment bindings
export interface Env {
  TEAM_ROOMS: DurableObjectNamespace;
}

// WebSocket connection with metadata
export interface ConnectionMeta {
  secret: string;
  connectedAt: number;
  lastPing: number;
}

// OpenPhone webhook payload
export interface OpenPhoneWebhook {
  type: string;
  apiVersion: string;
  data: {
    object: {
      id: string;
      from: string;
      to: string;
      direction: 'inbound' | 'outbound';
      status: string;
      userId?: string;
      phoneNumberId?: string;
      createdAt: string;
      [key: string]: unknown;
    };
  };
}

// Message sent to extensions
export interface RelayMessage {
  type: string;
  data: OpenPhoneWebhook['data'];
  relayedAt: number;
}

// Rate limit record
export interface RateLimitRecord {
  count: number;
  resetAt: number;
}
