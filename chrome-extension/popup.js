/**
 * OpenPhone Call Popup - Popup UI Logic
 */

// ============================================
// Helpers
// ============================================

const $ = (id) => document.getElementById(id);

function generateId(length) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  for (let i = 0; i < length; i++) {
    result += chars[array[i] % chars.length];
  }
  return result;
}

function showView(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  $(`view-${viewId}`).classList.add('active');
}

function showError(elementId, message) {
  const el = $(elementId);
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 5000);
}

async function copyToClipboard(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const original = btn.textContent;
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.textContent = original;
      btn.classList.remove('copied');
    }, 2000);
  } catch (e) {
    console.error('Copy failed:', e);
  }
}

// ============================================
// Storage
// ============================================

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({
      teamId: '',
      teamSecret: '',
      baseUrl: '',
      filterNumbers: '',    // Changed: now supports multiple numbers (newline separated)
      enabled: true,
      showNotifications: true,
      removePlus1: false,   // New: remove +1 prefix
      formatPhone: false,   // New: format as (xxx) xxx-xxxx
      quoUserId: '',        // Auto-detected Quo user ID
    }, resolve);
  });
}

async function saveSettings(data) {
  return new Promise((resolve) => {
    chrome.storage.sync.set(data, resolve);
  });
}

// ============================================
// Status
// ============================================

function updateStatus() {
  chrome.runtime.sendMessage({ type: 'getStatus' }, (response) => {
    const dot = $('status-dot');
    const text = $('status-text');
    
    if (chrome.runtime.lastError) {
      dot.className = 'status-dot error';
      text.textContent = 'Extension error';
      return;
    }
    
    if (response?.connected) {
      dot.className = 'status-dot connected';
      text.textContent = 'Connected - Listening for calls';
    } else if (response?.configured) {
      dot.className = 'status-dot';
      text.textContent = 'Connecting...';
    } else {
      dot.className = 'status-dot';
      text.textContent = 'Not configured';
    }
  });
}

// ============================================
// Initialize
// ============================================

async function init() {
  const settings = await getSettings();
  
  // Decide which view to show
  if (settings.teamId && settings.teamSecret && settings.baseUrl) {
    showConnectedView(settings);
  } else {
    showView('setup');
  }
  
  setupEventListeners();
}

async function showConnectedView(settings) {
  showView('connected');
  
  // Show info (full values on new lines)
  $('show-team-id').textContent = settings.teamId;
  $('show-crm-url').textContent = settings.baseUrl;
  
  // Show Quo User ID
  const userIdEl = $('show-user-id');
  if (settings.quoUserId) {
    userIdEl.textContent = settings.quoUserId;
    userIdEl.style.color = '#e4e4e7';
  } else {
    userIdEl.textContent = 'Visit my.quo.com to detect';
    userIdEl.style.color = '#71717a';
  }
  
  // Toggles
  $('toggle-enabled').classList.toggle('on', settings.enabled);
  $('toggle-notifications').classList.toggle('on', settings.showNotifications);
  
  // Update status
  updateStatus();
  setInterval(updateStatus, 3000);
}

// ============================================
// Event Listeners
// ============================================

function setupEventListeners() {
  // Setup view buttons
  $('btn-new-team').onclick = () => {
    const teamId = generateId(32);
    const teamSecret = generateId(48);
    const webhookUrl = `${CONFIG.WEBHOOK_BASE}${teamId}`;
    
    $('new-team-id').value = teamId;
    $('new-team-secret').value = teamSecret;
    $('new-webhook-url').value = webhookUrl;
    
    showView('new');
  };
  
  $('btn-join-team').onclick = () => showView('join');
  
  // Back links
  document.querySelectorAll('.back-link').forEach(link => {
    link.onclick = () => showView(link.dataset.back);
  });
  
  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.onclick = () => {
      const input = $(btn.dataset.copy);
      if (input?.value) copyToClipboard(input.value, btn);
    };
  });
  
  // Example URL click-to-use
  document.querySelectorAll('.example-url').forEach(el => {
    el.onclick = () => {
      const targetId = el.dataset.target;
      const input = $(targetId);
      if (input) {
        input.value = el.textContent;
        input.focus();
      }
    };
  });
  
  // Save new team
  $('btn-save-new').onclick = async () => {
    const teamId = $('new-team-id').value;
    const teamSecret = $('new-team-secret').value;
    const baseUrl = $('new-crm-url').value.trim();
    
    if (!baseUrl) {
      showError('error-new', 'Please enter your CRM URL');
      return;
    }
    
    await saveSettings({
      teamId,
      teamSecret,
      baseUrl,
      enabled: true,
      showNotifications: true,
      removePlus1: false,
      formatPhone: false,
      filterNumbers: '',
    });
    
    showConnectedView(await getSettings());
  };
  
  // Save join team
  $('btn-save-join').onclick = async () => {
    const teamId = $('join-team-id').value.trim();
    const teamSecret = $('join-team-secret').value.trim();
    const baseUrl = $('join-crm-url').value.trim();
    
    if (!teamId || teamId.length !== 32) {
      showError('error-join', 'Team ID must be 32 characters');
      return;
    }
    if (!teamSecret || teamSecret.length !== 48) {
      showError('error-join', 'Team Secret must be 48 characters');
      return;
    }
    if (!baseUrl) {
      showError('error-join', 'Please enter your CRM URL');
      return;
    }
    
    await saveSettings({
      teamId,
      teamSecret,
      baseUrl,
      enabled: true,
      showNotifications: true,
      removePlus1: false,
      formatPhone: false,
      filterNumbers: '',
    });
    
    showConnectedView(await getSettings());
  };
  
  // Connected view buttons
  $('btn-settings').onclick = async () => {
    const settings = await getSettings();
    $('settings-team-id').value = settings.teamId;
    $('settings-team-secret').value = settings.teamSecret;
    $('settings-webhook-url').value = `${CONFIG.WEBHOOK_BASE}${settings.teamId}`;
    $('settings-user-id').value = settings.quoUserId || '';
    $('settings-crm-url').value = settings.baseUrl;
    $('settings-filter').value = settings.filterNumbers || '';
    $('toggle-remove-plus1').classList.toggle('on', settings.removePlus1);
    $('toggle-format-phone').classList.toggle('on', settings.formatPhone);
    showView('settings');
  };
  
  $('btn-test').onclick = () => {
    chrome.runtime.sendMessage({ type: 'test' });
  };
  
  $('btn-disconnect').onclick = async () => {
    if (confirm('Disconnect from team? You can rejoin with the Team ID and Secret.')) {
      await saveSettings({
        teamId: '',
        teamSecret: '',
        baseUrl: '',
        filterNumbers: '',
        removePlus1: false,
        formatPhone: false,
      });
      chrome.runtime.sendMessage({ type: 'disconnect' });
      showView('setup');
    }
  };
  
  $('btn-share').onclick = async () => {
    const settings = await getSettings();
    const shareText = `OpenPhone Call Popup - Team Credentials
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Team ID:
${settings.teamId}

Team Secret:
${settings.teamSecret}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

CRM URL format used by this team:
${settings.baseUrl}

${settings.removePlus1 ? '✓ Phone format: No +1 prefix\n' : ''}${settings.formatPhone ? '✓ Phone format: (xxx) xxx-xxxx\n' : ''}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️ Keep this secret! Anyone with these credentials can receive your call notifications.`;
    await copyToClipboard(shareText, $('btn-share'));
  };
  
  // Toggles in connected view
  $('toggle-enabled').onclick = async function() {
    this.classList.toggle('on');
    await saveSettings({ enabled: this.classList.contains('on') });
  };
  
  $('toggle-notifications').onclick = async function() {
    this.classList.toggle('on');
    await saveSettings({ showNotifications: this.classList.contains('on') });
  };
  
  // Toggles in settings view
  $('toggle-remove-plus1').onclick = function() {
    this.classList.toggle('on');
  };
  
  $('toggle-format-phone').onclick = function() {
    this.classList.toggle('on');
  };
  
  // Save settings
  $('btn-save-settings').onclick = async () => {
    const baseUrl = $('settings-crm-url').value.trim();
    const filterNumbers = $('settings-filter').value.trim();
    const removePlus1 = $('toggle-remove-plus1').classList.contains('on');
    const formatPhone = $('toggle-format-phone').classList.contains('on');
    
    if (!baseUrl) {
      alert('Please enter your CRM URL');
      return;
    }
    
    await saveSettings({ baseUrl, filterNumbers, removePlus1, formatPhone });
    showConnectedView(await getSettings());
  };
}

// Start
init();
