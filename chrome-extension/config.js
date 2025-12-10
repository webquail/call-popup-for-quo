/**
 * Configuration
 * 
 * UPDATE THIS URL to your Cloudflare Worker URL
 */
const CONFIG = {
  // Replace with your actual worker URL
  SERVER_URL: 'https://quo.homeservicebase.com',
  
  // Don't change these
  get WEBHOOK_BASE() {
    return `${this.SERVER_URL}/hook/`;
  },
  get WS_BASE() {
    return this.SERVER_URL.replace('https://', 'wss://').replace('http://', 'ws://') + '/ws/';
  }
};
