/**
 * OpenPhone Call Popup - Cloudflare Worker
 * 
 * Secure webhook relay server.
 * Routes webhooks to Durable Objects which broadcast to WebSocket clients.
 * 
 * PRIVACY: No data is ever stored. Events are relayed in real-time and discarded.
 */

import { Env } from './types';
import { isValidTeamId, sanitizeForLog } from './security';

// Re-export Durable Object class
export { TeamRoom } from './durable-object';

// CORS headers for preflight requests
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-OpenPhone-Signature',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    // ============================================
    // Routes
    // ============================================

    // Health check
    if (url.pathname === '/health') {
      return jsonResponse({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        privacy: 'No data is stored'
      });
    }

    // Privacy policy
    if (url.pathname === '/privacy') {
      return jsonResponse({
        dataCollection: 'none',
        dataStorage: 'none',
        dataRetention: 'none',
        description: 'This server relays webhook events in real-time. No data is ever written to disk, database, or any persistent storage.',
        logging: 'We log timestamps and event types for debugging. We never log phone numbers, caller info, or any personal data.',
        encryption: 'All connections use TLS encryption (HTTPS/WSS).',
        openSource: 'https://github.com/webquail/call-popup-for-quo'
      });
    }

    // Landing page
    if (url.pathname === '/') {
      return htmlResponse(landingPage());
    }

    // Webhook endpoint: POST /hook/:teamId
    if (url.pathname.startsWith('/hook/')) {
      return handleWebhook(request, env, url);
    }

    // WebSocket endpoint: GET /ws/:teamId
    if (url.pathname.startsWith('/ws/')) {
      return handleWebSocket(request, env, url);
    }

    // 404
    return new Response('Not Found', { status: 404 });
  }
};

// ============================================
// Webhook Handler
// ============================================

async function handleWebhook(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  // Extract team ID from path: /hook/:teamId
  const teamId = url.pathname.replace('/hook/', '');
  
  // Validate team ID format
  if (!isValidTeamId(teamId)) {
    console.log(`[Worker] Invalid team ID format`);
    return jsonResponse({ error: 'Invalid team ID' }, 400);
  }

  console.log(`[Worker] Webhook for team ${sanitizeForLog(teamId)}`);

  // Get or create Durable Object for this team
  const roomId = env.TEAM_ROOMS.idFromName(teamId);
  const room = env.TEAM_ROOMS.get(roomId);

  // Forward request to Durable Object
  const doUrl = new URL(request.url);
  doUrl.pathname = '/hook';
  
  const response = await room.fetch(new Request(doUrl, {
    method: 'POST',
    headers: request.headers,
    body: request.body
  }));

  // Add CORS headers to response
  const newResponse = new Response(response.body, response);
  Object.entries(CORS_HEADERS).forEach(([key, value]) => {
    newResponse.headers.set(key, value);
  });

  return newResponse;
}

// ============================================
// WebSocket Handler
// ============================================

async function handleWebSocket(request: Request, env: Env, url: URL): Promise<Response> {
  // Extract team ID from path: /ws/:teamId
  const pathParts = url.pathname.split('/');
  const teamId = pathParts[2] || '';
  
  // Validate team ID format
  if (!isValidTeamId(teamId)) {
    console.log(`[Worker] Invalid team ID format for WebSocket`);
    return jsonResponse({ error: 'Invalid team ID' }, 400);
  }

  console.log(`[Worker] WebSocket connection for team ${sanitizeForLog(teamId)}`);

  // Get Durable Object for this team
  const roomId = env.TEAM_ROOMS.idFromName(teamId);
  const room = env.TEAM_ROOMS.get(roomId);

  // Forward WebSocket upgrade to Durable Object
  const doUrl = new URL(request.url);
  doUrl.pathname = '/ws';
  
  return room.fetch(new Request(doUrl, request));
}

// ============================================
// Response Helpers
// ============================================

function jsonResponse(data: object, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS
    }
  });
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...CORS_HEADERS
    }
  });
}

// ============================================
// Landing Page
// ============================================

function landingPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  
  <!-- SEO Meta Tags -->
  <title>Call Popup for Quo (ex OpenPhone) - Screen Pop Chrome Extension</title>
  <meta name="description" content="Free Chrome extension for Quo (formerly OpenPhone) that automatically opens your CRM when calls come in. Instant screen pop for HousecallPro, ServiceTitan, Jobber and any CRM.">
  <meta name="keywords" content="Quo, OpenPhone, screen pop, CRM integration, incoming call popup, HousecallPro, ServiceTitan, Jobber, call notification, Chrome extension">
  <meta name="author" content="Call Popup">
  <meta name="robots" content="index, follow">
  
  <!-- Open Graph -->
  <meta property="og:type" content="website">
  <meta property="og:title" content="Call Popup for Quo (ex OpenPhone)">
  <meta property="og:description" content="Free Chrome extension that opens your CRM instantly when calls come in. Works with any CRM.">
  <meta property="og:image" content="https://quo.homeservicebase.com/og-image.png">
  
  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Call Popup for Quo (ex OpenPhone)">
  <meta name="twitter:description" content="Free Chrome extension that opens your CRM instantly when calls come in.">
  
  <!-- Canonical -->
  <link rel="canonical" href="https://quo.homeservicebase.com/">
  
  <!-- Favicon -->
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📞</text></svg>">
  
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #09090b;
      color: #e4e4e7;
      line-height: 1.6;
    }
    
    .hero {
      background: linear-gradient(180deg, #09090b 0%, #18181b 100%);
      padding: 80px 20px;
      text-align: center;
      border-bottom: 1px solid rgba(255,255,255,0.06);
    }
    
    .hero-icon {
      font-size: 72px;
      margin-bottom: 24px;
      display: block;
    }
    
    h1 {
      font-size: clamp(28px, 5vw, 42px);
      font-weight: 700;
      margin-bottom: 16px;
      background: linear-gradient(135deg, #a78bfa, #818cf8);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }
    
    .tagline {
      font-size: 18px;
      color: #a1a1aa;
      margin-bottom: 32px;
      max-width: 500px;
      margin-left: auto;
      margin-right: auto;
    }
    
    .cta-button {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 16px 32px;
      background: linear-gradient(135deg, #6366f1, #7c3aed);
      color: white;
      text-decoration: none;
      border-radius: 12px;
      font-size: 16px;
      font-weight: 600;
      transition: all 0.2s;
      box-shadow: 0 4px 20px rgba(99, 102, 241, 0.4);
    }
    
    .cta-button:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 30px rgba(99, 102, 241, 0.5);
    }
    
    .cta-button svg {
      width: 24px;
      height: 24px;
    }
    
    .author-credit {
      margin-top: 16px;
      font-size: 14px;
      color: #71717a;
    }
    
    .author-credit a {
      color: #a78bfa;
      text-decoration: none;
      transition: color 0.2s;
    }
    
    .author-credit a:hover {
      color: #c4b5fd;
    }
    
    .container {
      max-width: 800px;
      margin: 0 auto;
      padding: 60px 20px;
    }
    
    section {
      margin-bottom: 60px;
    }
    
    h2 {
      font-size: 24px;
      font-weight: 600;
      margin-bottom: 24px;
      color: #f4f4f5;
    }
    
    h2 .emoji {
      margin-right: 10px;
    }
    
    /* How It Works */
    .steps {
      display: grid;
      gap: 16px;
    }
    
    .step {
      display: flex;
      gap: 16px;
      padding: 20px;
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.06);
      border-radius: 12px;
    }
    
    .step-number {
      width: 32px;
      height: 32px;
      background: linear-gradient(135deg, #6366f1, #7c3aed);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 14px;
      flex-shrink: 0;
    }
    
    .step-content h3 {
      font-size: 16px;
      font-weight: 600;
      margin-bottom: 4px;
    }
    
    .step-content p {
      font-size: 14px;
      color: #a1a1aa;
    }
    
    /* Webhook Setup */
    .webhook-box {
      background: rgba(251, 191, 36, 0.08);
      border: 1px solid rgba(251, 191, 36, 0.2);
      border-radius: 12px;
      padding: 24px;
    }
    
    .webhook-box h3 {
      color: #fcd34d;
      font-size: 16px;
      margin-bottom: 16px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    
    .webhook-steps {
      font-size: 14px;
      color: #fef3c7;
    }
    
    .webhook-steps ol {
      padding-left: 20px;
      margin-bottom: 16px;
    }
    
    .webhook-steps li {
      margin-bottom: 8px;
    }
    
    .webhook-steps code {
      background: rgba(0,0,0,0.3);
      padding: 2px 8px;
      border-radius: 4px;
      font-family: 'SF Mono', Monaco, monospace;
      color: #f0abfc;
    }
    
    .important-note {
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.2);
      border-radius: 8px;
      padding: 12px 16px;
      font-size: 13px;
      color: #fca5a5;
    }
    
    /* Privacy */
    .privacy-card {
      background: rgba(34, 197, 94, 0.08);
      border: 1px solid rgba(34, 197, 94, 0.2);
      border-radius: 12px;
      padding: 24px;
    }
    
    .privacy-list {
      display: grid;
      gap: 20px;
    }
    
    .privacy-item {
      display: flex;
      gap: 14px;
    }
    
    .privacy-item .check {
      color: #22c55e;
      font-size: 18px;
      font-weight: bold;
      flex-shrink: 0;
      line-height: 1.4;
    }
    
    .privacy-item .content h3 {
      font-size: 15px;
      font-weight: 600;
      color: #86efac;
      margin-bottom: 4px;
    }
    
    .privacy-item .content p {
      font-size: 14px;
      color: #a7f3d0;
      line-height: 1.5;
    }
    
    /* Features */
    .features-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
    }
    
    .feature {
      padding: 20px;
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.06);
      border-radius: 12px;
    }
    
    .feature-icon {
      font-size: 28px;
      margin-bottom: 12px;
    }
    
    .feature h3 {
      font-size: 15px;
      font-weight: 600;
      margin-bottom: 6px;
    }
    
    .feature p {
      font-size: 13px;
      color: #71717a;
    }
    
    /* CRM Examples */
    .crm-list {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    
    .crm-tag {
      padding: 8px 16px;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 20px;
      font-size: 13px;
      color: #a1a1aa;
    }
    
    /* Footer */
    footer {
      border-top: 1px solid rgba(255,255,255,0.06);
      padding: 40px 20px;
      text-align: center;
    }
    
    .footer-links {
      display: flex;
      justify-content: center;
      gap: 24px;
      margin-bottom: 16px;
    }
    
    .footer-links a {
      color: #71717a;
      text-decoration: none;
      font-size: 14px;
      transition: color 0.2s;
    }
    
    .footer-links a:hover {
      color: #a1a1aa;
    }
    
    .copyright {
      font-size: 12px;
      color: #52525b;
    }
    
    /* Responsive */
    @media (max-width: 600px) {
      .hero { padding: 60px 20px; }
      .container { padding: 40px 20px; }
      section { margin-bottom: 40px; }
    }
  </style>
  
  <!-- Structured Data -->
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "Call Popup for Quo",
    "applicationCategory": "BusinessApplication",
    "operatingSystem": "Chrome",
    "description": "Chrome extension that opens your CRM automatically when calls come in on Quo (formerly OpenPhone)",
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "USD"
    }
  }
  </script>
</head>
<body>
  <header class="hero">
    <span class="hero-icon" role="img" aria-label="Phone">📞</span>
    <h1>Call Popup for Quo (ex OpenPhone)</h1>
    <p class="tagline">Instantly open your CRM when calls come in. Free Chrome extension for Quo/OpenPhone users.</p>
    <a href="https://chrome.google.com/webstore/detail/njeddjjjoamhnfhdbdjchnmibclklgjg" class="cta-button" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg>
      Add to Chrome — Free
    </a>
    <p class="author-credit">by <a href="https://x.com/homeservicebase" target="_blank" rel="noopener">@dmytro</a></p>
  </header>

  <main class="container">
    <section>
      <h2><span class="emoji">🚀</span>How It Works</h2>
      <div class="steps">
        <article class="step">
          <div class="step-number">1</div>
          <div class="step-content">
            <h3>Install the Extension</h3>
            <p>Add our free Chrome extension from the Chrome Web Store.</p>
          </div>
        </article>
        <article class="step">
          <div class="step-number">2</div>
          <div class="step-content">
            <h3>Set Up Webhook in Quo/OpenPhone</h3>
            <p>Copy the webhook URL from the extension and paste it in Quo Settings → Integrations → Webhooks.</p>
          </div>
        </article>
        <article class="step">
          <div class="step-number">3</div>
          <div class="step-content">
            <h3>Enter Your CRM URL</h3>
            <p>Configure your CRM search URL (HousecallPro, ServiceTitan, Jobber, or any CRM).</p>
          </div>
        </article>
        <article class="step">
          <div class="step-number">4</div>
          <div class="step-content">
            <h3>Visit Quo & Receive Calls</h3>
            <p>Your User ID is auto-detected when you visit Quo. Only your calls will trigger popups!</p>
          </div>
        </article>
      </div>
    </section>

    <section>
      <h2><span class="emoji">⚙️</span>Webhook Setup (Important)</h2>
      <div class="webhook-box">
        <h3>⚡ Quick Setup in Quo/OpenPhone</h3>
        <div class="webhook-steps">
          <ol>
            <li>Open <strong>Quo/OpenPhone</strong> → <strong>Settings</strong></li>
            <li>Go to <strong>Integrations</strong> → <strong>Webhooks</strong></li>
            <li>Click <strong>"Add Webhook"</strong></li>
            <li>Paste the webhook URL from the extension</li>
            <li>Select <strong>only</strong> the <code>call.ringing</code> event</li>
            <li>Save the webhook</li>
          </ol>
          <div class="important-note">
            <strong>⚠️ Important:</strong> Only enable the <code>call.ringing</code> event. Other events are not needed and will be ignored.
          </div>
        </div>
      </div>
    </section>

    <section>
      <h2><span class="emoji">✨</span>Features</h2>
      <div class="features-grid">
        <div class="feature">
          <div class="feature-icon">⚡</div>
          <h3>Instant Popup</h3>
          <p>CRM opens the moment your phone rings</p>
        </div>
        <div class="feature">
          <div class="feature-icon">👥</div>
          <h3>Team Sharing</h3>
          <p>Share credentials with your whole team</p>
        </div>
        <div class="feature">
          <div class="feature-icon">🎯</div>
          <h3>Auto-Detect User</h3>
          <p>Only your calls trigger popups</p>
        </div>
        <div class="feature">
          <div class="feature-icon">📱</div>
          <h3>Phone Formatting</h3>
          <p>Format numbers for your CRM's needs</p>
        </div>
        <div class="feature">
          <div class="feature-icon">🔔</div>
          <h3>Notifications</h3>
          <p>Desktop notifications with caller info</p>
        </div>
        <div class="feature">
          <div class="feature-icon">🔌</div>
          <h3>Any CRM</h3>
          <p>Works with any web-based CRM</p>
        </div>
      </div>
    </section>

    <section>
      <h2><span class="emoji">🔗</span>Works With Any CRM</h2>
      <div class="crm-list">
        <span class="crm-tag">HousecallPro</span>
        <span class="crm-tag">ServiceTitan</span>
        <span class="crm-tag">Jobber</span>
        <span class="crm-tag">Salesforce</span>
        <span class="crm-tag">HubSpot</span>
        <span class="crm-tag">Zoho CRM</span>
        <span class="crm-tag">Pipedrive</span>
        <span class="crm-tag">Freshsales</span>
        <span class="crm-tag">ServiceM8</span>
        <span class="crm-tag">FieldEdge</span>
        <span class="crm-tag">Any Web CRM</span>
      </div>
    </section>

    <section>
      <h2><span class="emoji">🔒</span>Privacy & Security</h2>
      <div class="privacy-card">
        <div class="privacy-list">
          <div class="privacy-item">
            <span class="check">✓</span>
            <div class="content">
              <h3>No data is ever stored</h3>
              <p>Call events pass through in real-time and are immediately discarded.</p>
            </div>
          </div>
          <div class="privacy-item">
            <span class="check">✓</span>
            <div class="content">
              <h3>No phone numbers logged</h3>
              <p>We never log caller information, phone numbers, or any personal data.</p>
            </div>
          </div>
          <div class="privacy-item">
            <span class="check">✓</span>
            <div class="content">
              <h3>End-to-end encryption</h3>
              <p>All connections use TLS encryption (HTTPS/WSS).</p>
            </div>
          </div>
          <div class="privacy-item">
            <span class="check">✓</span>
            <div class="content">
              <h3>No accounts required</h3>
              <p>No sign-up, no email, no tracking.</p>
            </div>
          </div>
          <div class="privacy-item">
            <span class="check">✓</span>
            <div class="content">
              <h3>Team credentials stay private</h3>
              <p>Only people with your Team ID and Secret can receive your call events.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <nav class="footer-links">
      <a href="/privacy">Privacy Policy</a>
      <a href="/health">API Status</a>
      <a href="https://chrome.google.com/webstore/detail/njeddjjjoamhnfhdbdjchnmibclklgjg" target="_blank" rel="noopener">Chrome Web Store</a>
    </nav>
    <p class="copyright">© ${new Date().getFullYear()} Call Popup. Not affiliated with Quo or OpenPhone.</p>
  </footer>
</body>
</html>`;
}
