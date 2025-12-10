/**
 * OpenPhone Relay - Durable Object
 * 
 * One instance per Team ID.
 * Manages WebSocket connections and broadcasts webhooks.
 * NO DATA PERSISTENCE - everything in memory only.
 */

import { ConnectionMeta, RelayMessage } from './types';
import { isValidTeamSecret, secureCompare, sanitizeForLog, RateLimiter } from './security';

export class TeamRoom {
  // Active WebSocket connections: Map<WebSocket, metadata>
  private connections: Map<WebSocket, ConnectionMeta> = new Map();
  
  // Team secret (set by first connection, verified by subsequent)
  private teamSecret: string | null = null;
  
  // Rate limiters
  private webhookLimiter = new RateLimiter(100, 60000);  // 100 per minute
  private connectLimiter = new RateLimiter(10, 60000);   // 10 per minute per IP
  
  // Durable Object state (we don't use storage - memory only)
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
    
    // Clean up rate limiter records every minute
    setInterval(() => {
      this.webhookLimiter.cleanup();
      this.connectLimiter.cleanup();
    }, 60000);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    
    // Route: WebSocket connection
    if (url.pathname.startsWith('/ws')) {
      return this.handleWebSocket(request);
    }
    
    // Route: Webhook from OpenPhone
    if (url.pathname.startsWith('/hook') && request.method === 'POST') {
      return this.handleWebhook(request);
    }
    
    return new Response('Not Found', { status: 404 });
  }

  // ============================================
  // WebSocket Handling
  // ============================================

  private async handleWebSocket(request: Request): Promise<Response> {
    // Verify WebSocket upgrade
    const upgradeHeader = request.headers.get('Upgrade');
    if (upgradeHeader !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }

    // Get secret from query params
    const url = new URL(request.url);
    const secret = url.searchParams.get('secret') || '';
    
    // Validate secret format
    if (!isValidTeamSecret(secret)) {
      return new Response('Invalid secret format', { status: 401 });
    }

    // Rate limit by IP
    const clientIP = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!this.connectLimiter.isAllowed(clientIP)) {
      return new Response('Too many connection attempts', { status: 429 });
    }

    // Check secret against stored secret (or set if first connection)
    if (this.teamSecret === null) {
      this.teamSecret = secret;
      console.log(`[TeamRoom] First connection, secret set`);
    } else if (!secureCompare(this.teamSecret, secret)) {
      console.log(`[TeamRoom] Invalid secret attempt from ${clientIP}`);
      return new Response('Invalid secret', { status: 401 });
    }

    // Create WebSocket pair
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // Accept and configure server side
    this.state.acceptWebSocket(server);
    
    // Store connection metadata
    this.connections.set(server, {
      secret,
      connectedAt: Date.now(),
      lastPing: Date.now()
    });

    console.log(`[TeamRoom] Client connected. Total: ${this.connections.size}`);

    // Send welcome message
    server.send(JSON.stringify({
      type: 'connected',
      message: 'Connected to OpenPhone relay',
      connectedClients: this.connections.size
    }));

    return new Response(null, { status: 101, webSocket: client });
  }

  // Handle WebSocket messages
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    try {
      const data = JSON.parse(message as string);
      
      if (data.type === 'ping') {
        // Update last ping time
        const meta = this.connections.get(ws);
        if (meta) {
          meta.lastPing = Date.now();
        }
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch {
      // Ignore invalid messages
    }
  }

  // Handle WebSocket close
  async webSocketClose(ws: WebSocket): Promise<void> {
    this.connections.delete(ws);
    console.log(`[TeamRoom] Client disconnected. Total: ${this.connections.size}`);
    
    // If no connections left, clear the secret (allows re-init)
    if (this.connections.size === 0) {
      this.teamSecret = null;
      console.log(`[TeamRoom] All clients disconnected, secret cleared`);
    }
  }

  // Handle WebSocket error
  async webSocketError(ws: WebSocket): Promise<void> {
    this.connections.delete(ws);
    console.log(`[TeamRoom] Client error. Total: ${this.connections.size}`);
  }

  // ============================================
  // Webhook Handling
  // ============================================

  private async handleWebhook(request: Request): Promise<Response> {
    // Rate limit webhooks
    if (!this.webhookLimiter.isAllowed('webhook')) {
      return new Response(
        JSON.stringify({ error: 'Rate limit exceeded' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // No connected clients = nothing to do
    if (this.connections.size === 0) {
      return new Response(
        JSON.stringify({ received: true, relayed: false, reason: 'no_clients' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    try {
      // Parse webhook payload
      const payload = await request.json();
      
      // Log event type only (never log content)
      console.log(`[TeamRoom] Webhook: ${payload.type || 'unknown'}`);

      // Create relay message
      const message: RelayMessage = {
        type: payload.type,
        data: payload.data,
        relayedAt: Date.now()
      };

      // Broadcast to all connected clients
      const messageStr = JSON.stringify(message);
      let sentCount = 0;

      for (const [ws] of this.connections) {
        try {
          ws.send(messageStr);
          sentCount++;
        } catch (err) {
          // Connection probably closed, will be cleaned up
          console.log(`[TeamRoom] Failed to send to client`);
        }
      }

      console.log(`[TeamRoom] Relayed to ${sentCount}/${this.connections.size} clients`);

      return new Response(
        JSON.stringify({ 
          received: true, 
          relayed: true, 
          clients: sentCount,
          stored: false  // Explicitly confirm no storage
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    } catch (err) {
      console.error(`[TeamRoom] Webhook error:`, err);
      return new Response(
        JSON.stringify({ error: 'Invalid payload' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }
}
