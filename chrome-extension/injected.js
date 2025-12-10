/**
 * Injected script - intercepts network requests to detect Quo user ID
 * Runs in page context to access network responses
 */

(function() {
  // Function to handle detected user ID
  function handleUserIdDetected(data) {
    if (Array.isArray(data) && data.length > 0 && data[0].id) {
      window.postMessage({
        type: 'QUO_USER_ID_DETECTED',
        userId: data[0].id
      }, '*');
    }
  }
  
  // Intercept fetch
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const response = await originalFetch.apply(this, args);
    
    let url = '';
    if (typeof args[0] === 'string') {
      url = args[0];
    } else if (args[0] instanceof Request) {
      url = args[0].url;
    } else if (args[0]?.url) {
      url = args[0].url;
    }
    
    if (url.includes('openphoneapi.com') && url.includes('/member')) {
      try {
        const clone = response.clone();
        const data = await clone.json();
        handleUserIdDetected(data);
      } catch (e) {
        // Ignore parse errors
      }
    }
    
    return response;
  };
  
  // Intercept XMLHttpRequest
  const originalXHROpen = XMLHttpRequest.prototype.open;
  const originalXHRSend = XMLHttpRequest.prototype.send;
  
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    this._quoUrl = url;
    return originalXHROpen.apply(this, [method, url, ...rest]);
  };
  
  XMLHttpRequest.prototype.send = function(...args) {
    if (this._quoUrl && this._quoUrl.includes('openphoneapi.com') && this._quoUrl.includes('/member')) {
      this.addEventListener('load', function() {
        try {
          const data = JSON.parse(this.responseText);
          handleUserIdDetected(data);
        } catch (e) {
          // Ignore parse errors
        }
      });
    }
    return originalXHRSend.apply(this, args);
  };
})();
