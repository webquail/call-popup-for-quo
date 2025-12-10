/**
 * Content script - runs on my.quo.com
 * Injects script to intercept API responses and detect user ID
 */

// Inject the script into the page context
const script = document.createElement('script');
script.src = chrome.runtime.getURL('injected.js');
script.onload = function() {
  this.remove();
};
(document.head || document.documentElement).appendChild(script);

// Listen for messages from injected script
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  
  if (event.data && event.data.type === 'QUO_USER_ID_DETECTED') {
    chrome.runtime.sendMessage({
      type: 'setQuoUserId',
      userId: event.data.userId
    });
  }
});
