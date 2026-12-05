# Tailscale Setup & Mobile Access Guide

TerpJar lets you log hits, add new buys with phone camera photos, write reviews, and browse your strain library from your phone — **without putting your data in the cloud or exposing a port on your Wi-Fi**.

This guide walks through how TerpJar's private networking works, how to set up Tailscale from scratch, and how to pair your phone in either **Direct Mode** or **Tailscale App Hub Mode**.

---

## How TerpJar's Security Model Works

1. **Loopback-Only Local Server (`127.0.0.1:47830`)**: TerpJar's HTTP server never binds to `0.0.0.0` or your LAN IP. Nobody on café Wi-Fi or even your home router can reach it directly.
2. **Tailscale Serve TLS Proxy (`:8445`)**: When enabled, Tailscale proxies `https://<your-pc>.<your-tailnet>.ts.net:8445` over WireGuard to `127.0.0.1:47830` with an automatic Let's Encrypt TLS certificate.
3. **Tailscale Identity Verification + Account Lock**: Requests arriving over Tailscale carry verified tailnet identity headers. By default, TerpJar locks access strictly to your PC's own Tailscale login (`you@example.com`), rejecting any other user even if you share a tailnet.
4. **One-Time Pairing + HttpOnly Device Sessions**: Your phone redeems a single-use, 2-minute pairing code (rate-limited against brute-force attempts) to receive a 90-day `HttpOnly; SameSite=Strict; Secure` session cookie. You can view and revoke individual phones at any time on the PC.
5. **Real-Time Two-Way Sync**: Server-Sent Events (`/api/events`) push changes instantly between your PC window, system tray menu, and phone browser.

---

## Step 1: Install Tailscale on Your PC and Phone

1. **On your Windows PC**:
   - Download and install [Tailscale for Windows](https://tailscale.com/download/windows).
   - Sign in using your preferred identity provider (Google, GitHub, Apple, Microsoft, or Passkey).
2. **On your iPhone or Android phone**:
   - Install **Tailscale** from the [App Store](https://apps.apple.com/app/tailscale/id1470499047) or [Google Play](https://play.google.com/store/apps/details?id=com.tailscale.ipn).
   - Sign in with the **exact same account** you used on your Windows PC and toggle Tailscale **Connected**.

Verify that both devices appear in your [Tailscale Machines list](https://login.tailscale.com/admin/machines).

---

## Step 2: Enable MagicDNS & HTTPS Certificates

TerpJar uses HTTPS over your Tailscale `.ts.net` domain so phone browsers allow secure cookies, PWA installation, and smooth camera/photo uploads.

1. Open the **[Tailscale Admin Console → DNS](https://login.tailscale.com/admin/dns)** in your browser.
2. Under **Tailnet name / MagicDNS**, ensure **MagicDNS** is enabled (Tailscale enables this by default on most new tailnets).
3. Scroll down to **HTTPS Certificates** and click **Enable HTTPS**.

> **Note:** Provisioning the very first TLS certificate on a brand-new tailnet can take 15–60 seconds the first time you open the HTTPS URL on your phone.

---

## Step 3A: Connect Directly (Standard Standalone Setup)

Use this mode when running TerpJar on its own (without the Tailscale App Hub).

1. Launch **TerpJar** on your Windows PC.
2. Go to **Settings → Phone access**.
3. Check the **Tailscale** row at the top — it should read `Connected · 100.x.y.z · you@example.com`. (Click **Refresh** if you just signed into Tailscale.)
4. On the **Direct address** row, click **Turn on**:
   - TerpJar runs `tailscale serve` in the background to bind port `8445` on your tailnet to `127.0.0.1:47830`.
   - Your private URL will appear, looking like:
     `https://your-pc-name.tail12345.ts.net:8445`
5. Under **Pair a phone directly**, click **Show pairing code**:
   - A **QR code** and an 8-character **One-time code** (e.g., `ABCD-2345`, valid for 2 minutes) will appear.
6. **On your phone** (with Tailscale turned on):
   - Point your phone's camera at the QR code and tap the link — the `#pair=...` URL fragment automatically redeems the code without sending it in plain URL query logs!
   - *Alternatively*, open `https://your-pc-name.tail12345.ts.net:8445` in Safari/Chrome and type the 8-character code into the pairing screen.

Once paired, your phone stays signed in for 90 days!

---

## Step 3B: Connect via Tailscale App Hub (Optional)

TerpJar includes a [`tailscale-app.json`](../tailscale-app.json) manifest and `tailscale-app-kit` integration for users running a local **Tailscale App Hub** (`127.0.0.1:47800`).

When registered with the App Hub:
- The Hub can start TerpJar silently in the system tray (`--hub-tray`) and monitor `/api/_ts/health`.
- The Hub dynamically opens and closes TerpJar's Tailscale Serve port on demand.
- Any phone already paired with your App Hub is signed into TerpJar automatically with **zero extra pairing codes**.

Manifest details (`tailscale-app.json`):
- **App ID**: `terpjar`
- **Local Port**: `47830`
- **HTTPS Port**: `8445`
- **Health Endpoint**: `/api/_ts/health`

---

## Step 4: Add TerpJar to Your Phone's Home Screen (PWA)

TerpJar ships with a web app manifest and responsive mobile navigation bar so it feels like a native app on your phone:

- **iPhone / iPad (Safari)**:
  1. Open your paired TerpJar URL in **Safari**.
  2. Tap the **Share** button (square with upward arrow).
  3. Scroll down and tap **Add to Home Screen** → **Add**.
- **Android (Chrome)**:
  1. Open your paired TerpJar URL in **Chrome**.
  2. Tap the **⋮** menu in the top-right corner.
  3. Tap **Add to Home screen** or **Install app**.

---

## Managing Security & Paired Devices

In **Settings → Phone access** on your Windows PC:

- **Account lock**: Restricts which Tailscale login (`user@example.com`) is permitted to access TerpJar. Leave blank to automatically lock to your PC's own Tailscale login, or enter a specific login and click **Save** in the bottom bar. Changing the account lock immediately disconnects any sessions belonging to other users.
- **Signed-in devices**: Lists every paired phone along with its Tailscale user and last active timestamp. Click **Sign out** next to any device (or **Sign out all**) to revoke its session token immediately.
- **Sign out from phone**: On a paired phone, open **Settings → Phone access → Sign out this phone** to clear that phone's session.
- **Closing remote access**: Click **Turn off** on the **Direct address** row (or quit TerpJar from the system tray) to close the Tailscale Serve port.

---

## Troubleshooting

### Phone says "Site can't be reached" or times out
- Make sure **Tailscale is connected** on **both** your Windows PC and your phone (check the Tailscale VPN toggle on your phone).
- Make sure **TerpJar is running** on your PC (check your Windows system tray near the clock — closing the TerpJar window minimizes it to the tray; quitting from the tray stops the server).
- Make sure your PC has not gone to sleep. If you want phone access while away from your desk, set Windows **Power & sleep → Sleep** to *Never* while plugged in, or use Wake-on-LAN.

### "Turn on MagicDNS and HTTPS in Tailscale" shown in Settings
- Visit [https://login.tailscale.com/admin/dns](https://login.tailscale.com/admin/dns) and verify both **MagicDNS** and **HTTPS Certificates** are enabled, then click **Refresh** in TerpJar's **Settings → Phone access**.
- On Windows, if Tailscale prompts for permission to enable `tailscale serve` on your tailnet for the first time, follow the authorization link Tailscale provides, then click **Turn on** again.

### TLS / SSL error on the very first visit
- The first time you open `https://<your-pc>.<tailnet>.ts.net:8445`, Tailscale requests a Let's Encrypt certificate for your machine name. Wait 15–30 seconds and refresh the page on your phone.

### "Another app is already using this port"
- By default, TerpJar uses local loopback port `47830` and Tailscale HTTPS port `8445`. Check that no other copy of TerpJar or another service is bound to those ports.

### Pairing code says "Invalid or expired"
- Pairing codes expire after **2 minutes** and can only be used **once**. Generate a fresh code in **Settings → Phone access → New code**. After 5 failed attempts within 15 minutes, pairing pauses briefly to block brute-force guesses.
