/**
 * OpenPhone Call Popup - Background Service Worker
 * 
 * Handles WebSocket connection and opens tabs on incoming calls.
 */

// Import config
importScripts('config.js');

let ws = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 15;

// ============================================
// Storage Helpers
// ============================================

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({
      teamId: '',
      teamSecret: '',
      baseUrl: '',
      filterNumbers: '',    // Multiple numbers, newline separated
      enabled: true,
      showNotifications: true,
      removePlus1: false,   // Remove +1 prefix from phone
      formatPhone: false,   // Format as (xxx) xxx-xxxx
      quoUserId: '',        // Auto-detected Quo user ID
    }, resolve);
  });
}

// ============================================
// WebSocket Connection
// ============================================

async function connect() {
  const settings = await getSettings();

  if (!settings.teamId || !settings.teamSecret) {
    console.log('[OpenPhone] Not configured - missing team ID or secret');
    updateBadge('setup');
    return;
  }

  if (!settings.enabled) {
    console.log('[OpenPhone] Extension disabled');
    updateBadge('off');
    return;
  }

  // Close existing connection
  if (ws && ws.readyState !== WebSocket.CLOSED) {
    ws.close();
  }

  const wsUrl = `${CONFIG.WS_BASE}${settings.teamId}?secret=${encodeURIComponent(settings.teamSecret)}`;
  
  console.log('[OpenPhone] Connecting to relay server...');

  try {
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log('[OpenPhone] Connected!');
      reconnectAttempts = 0;
      updateBadge('on');
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log('[OpenPhone] Received:', data.type);
        
        if (data.type === 'call.ringing') {
          handleIncomingCall(data);
        }
      } catch (e) {
        console.error('[OpenPhone] Parse error:', e);
      }
    };

    ws.onclose = (event) => {
      console.log('[OpenPhone] Disconnected:', event.code, event.reason);
      updateBadge('off');
      
      // Don't reconnect on auth errors
      if (event.code === 4001 || event.code === 401) {
        console.log('[OpenPhone] Auth error - not reconnecting');
        updateBadge('error');
        return;
      }
      
      scheduleReconnect();
    };

    ws.onerror = (error) => {
      console.error('[OpenPhone] WebSocket error:', error);
      updateBadge('error');
    };

  } catch (e) {
    console.error('[OpenPhone] Connection failed:', e);
    updateBadge('error');
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (reconnectAttempts >= MAX_RECONNECT) {
    console.log('[OpenPhone] Max reconnect attempts reached');
    return;
  }
  
  reconnectAttempts++;
  const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
  console.log(`[OpenPhone] Reconnecting in ${delay}ms (attempt ${reconnectAttempts})`);
  setTimeout(connect, delay);
}

// ============================================
// Phone Number Formatting
// ============================================

/**
 * Format phone number based on settings
 * Default: +1xxxxxxxxxx
 * With removePlus1: xxxxxxxxxx
 * With formatPhone: (xxx) xxx-xxxx
 */
function formatPhoneForUrl(phone, settings) {
  if (!phone) return '';
  
  // Extract just digits
  let digits = phone.replace(/\D/g, '');
  
  // Normalize to 10 digits (remove leading 1 if 11 digits)
  if (digits.length === 11 && digits[0] === '1') {
    digits = digits.slice(1);
  }
  
  // If not 10 digits, return original
  if (digits.length !== 10) {
    return phone;
  }
  
  // Apply formatting based on settings
  if (settings.formatPhone) {
    // Format as (xxx) xxx-xxxx
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  } else if (settings.removePlus1) {
    // Just digits, no +1
    return digits;
  } else {
    // Default: +1xxxxxxxxxx
    return `+1${digits}`;
  }
}

/**
 * Format phone for display in notifications
 */
function formatPhoneForDisplay(phone) {
  if (!phone) return 'Unknown';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits[0] === '1') {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return phone;
}

// ============================================
// Call Handling
// ============================================

async function handleIncomingCall(data) {
  const settings = await getSettings();
  
  if (!settings.enabled || !settings.baseUrl) {
    console.log('[OpenPhone] Disabled or no CRM URL configured');
    return;
  }

  // Extract call info
  const callData = data.data?.object || data.data || {};
  const fromNumber = callData.from || '';
  const toNumber = callData.to || '';
  const userId = callData.userId || '';
  const phoneNumberId = callData.phoneNumberId || '';

  if (!fromNumber) {
    console.log('[OpenPhone] No caller number in event');
    return;
  }

  // Filter by Quo User ID (if set)
  if (settings.quoUserId && userId) {
    if (settings.quoUserId !== userId) {
      console.log('[OpenPhone] Call not for my user ID, ignoring');
      return;
    }
  }

  // Filter by phone numbers (multiple supported, newline separated)
  if (settings.filterNumbers && settings.filterNumbers.trim()) {
    const filterList = settings.filterNumbers
      .split('\n')
      .map(n => n.trim().replace(/\D/g, ''))
      .filter(n => n.length > 0);
    
    if (filterList.length > 0) {
      const toNormalized = toNumber.replace(/\D/g, '');
      
      // Check if toNumber matches any filter number
      const matches = filterList.some(filterNum => {
        return toNormalized.includes(filterNum) || filterNum.includes(toNormalized);
      });
      
      if (!matches) {
        console.log('[OpenPhone] Call not for my numbers, ignoring');
        return;
      }
    }
  }

  // Format phone numbers based on settings
  const formattedFrom = formatPhoneForUrl(fromNumber, settings);
  const formattedTo = formatPhoneForUrl(toNumber, settings);

  // Build CRM URL with all available placeholders
  let url = settings.baseUrl;
  
  // Replace all placeholders
  const replacements = {
    '{from}': formattedFrom,
    '{to}': formattedTo,
    '{userId}': userId,
    '{phoneNumberId}': phoneNumberId,
    // Legacy support
    '{phone}': formattedFrom,
  };
  
  for (const [placeholder, value] of Object.entries(replacements)) {
    if (url.includes(placeholder)) {
      url = url.replaceAll(placeholder, encodeURIComponent(value));
    }
  }
  
  // If no placeholder was used, append the from number
  if (!settings.baseUrl.includes('{')) {
    url = url + encodeURIComponent(formattedFrom);
  }

  console.log('[OpenPhone] Opening CRM for:', fromNumber, '→', formattedFrom);

  // Open tab
  chrome.tabs.create({ url, active: true });

  // Show notification
  if (settings.showNotifications) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Incoming Call',
      message: formatPhoneForDisplay(fromNumber),
      priority: 2
    });
  }
}

// ============================================
// Badge
// ============================================

function updateBadge(status) {
  const states = {
    on: { text: '', color: '#22c55e' },
    off: { text: '', color: '#6b7280' },
    setup: { text: '!', color: '#f59e0b' },
    error: { text: '✕', color: '#ef4444' },
  };
  
  const state = states[status] || states.off;
  chrome.action.setBadgeText({ text: state.text });
  chrome.action.setBadgeBackgroundColor({ color: state.color });
}

// ============================================
// Keepalive
// ============================================

setInterval(() => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'ping' }));
  }
}, 25000);

// ============================================
// Message Handlers
// ============================================

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  (async () => {
    switch (msg.type) {
      case 'getStatus':
        const settings = await getSettings();
        respond({
          connected: ws?.readyState === WebSocket.OPEN,
          configured: !!(settings.teamId && settings.teamSecret),
          teamId: settings.teamId,
        });
        break;
        
      case 'reconnect':
        reconnectAttempts = 0;
        if (ws) ws.close();
        connect();
        respond({ ok: true });
        break;
        
      case 'disconnect':
        if (ws) ws.close();
        respond({ ok: true });
        break;
        
      case 'test':
        handleIncomingCall({
          data: {
            object: {
              from: '+15551234567',
              to: '+15559876543',
              userId: 'UStest12345',
              phoneNumberId: 'PNtest67890',
              direction: 'inbound'
            }
          }
        });
        respond({ ok: true });
        break;
        
      case 'setQuoUserId':
        // Save the detected user ID from content script
        await new Promise(resolve => {
          chrome.storage.sync.set({ quoUserId: msg.userId }, resolve);
        });
        console.log('[OpenPhone] Quo User ID saved:', msg.userId);
        respond({ ok: true });
        break;
        
      default:
        respond({ error: 'Unknown message type' });
    }
  })();
  return true;
});

// ============================================
// Init
// ============================================

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync') {
    console.log('[OpenPhone] Settings changed, reconnecting...');
    reconnectAttempts = 0;
    if (ws) ws.close();
    connect();
  }
});

// Connect on startup
connect();
