# OpenPhone Relay - Cloudflare Worker

Secure webhook relay server for OpenPhone call screen pops.

## Privacy

**No data is ever stored.** Webhook events are relayed in real-time to connected browser extensions and immediately discarded.

## Deployment

### Prerequisites

1. [Cloudflare account](https://dash.cloudflare.com/sign-up) (free)
2. Node.js 18+
3. npm or yarn

### Steps

```bash
# Install dependencies
npm install

# Login to Cloudflare
npx wrangler login

# Deploy to Cloudflare
npm run deploy
```

After deployment, you'll get a URL like:
```
https://openphone-relay.<your-subdomain>.workers.dev
```

### Local Development

```bash
npm run dev
```

This starts a local server at `http://localhost:8787`

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/hook/:teamId` | Webhook receiver (from OpenPhone) |
| `GET` | `/ws/:teamId?secret=...` | WebSocket connection (from extensions) |
| `GET` | `/health` | Health check |
| `GET` | `/privacy` | Privacy policy (JSON) |
| `GET` | `/` | Landing page |

## Security

- **Team ID**: 32 alphanumeric characters (in webhook URL)
- **Team Secret**: 48 alphanumeric characters (required for WebSocket connection)
- **Rate limiting**: 100 webhooks/minute, 10 connections/minute per IP
- **TLS**: All connections encrypted

## Architecture

```
OpenPhone → POST /hook/:teamId → Durable Object → WebSocket broadcast → Extensions
```

Each Team ID gets its own Durable Object instance that:
- Manages WebSocket connections
- Validates secrets
- Broadcasts webhooks to connected clients
- Never persists any data

## Logs

To view logs in real-time:

```bash
npm run tail
```

Logs include:
- ✅ Timestamps
- ✅ Event types (e.g., "call.ringing")
- ✅ Connection counts
- ❌ Never: phone numbers, caller info, or PII
