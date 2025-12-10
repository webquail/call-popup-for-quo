# Call Popup for Quo (ex OpenPhone)

Free Chrome extension that opens your CRM automatically when calls come in on Quo/OpenPhone.

## 📖 Documentation

**[https://quo.homeservicebase.com](https://quo.homeservicebase.com)**

Visit the documentation site for:
- Installation guide
- Webhook setup instructions
- CRM configuration examples
- Privacy & security info

## 🔒 Privacy

**No data is ever stored.** Call events pass through in real-time and are immediately discarded. We never log phone numbers or personal data.

## 📁 Project Structure

```
├── chrome-extension/    # Chrome extension source
├── src/                 # Cloudflare Worker source
└── wrangler.toml        # Worker configuration
```

## 🚀 Self-Hosting

If you want to run your own relay server:

```bash
npm install
npx wrangler login
npm run deploy
```

## 📄 License

MIT

---

Made by [@dmytro](https://x.com/homeservicebase)
