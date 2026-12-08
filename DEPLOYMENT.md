# LifeLink Blood — Cloud Deployment Guide

Follow these steps to host your PostgreSQL database, Node/Express backend, and React frontend online so anyone can use the app from their phone.

---

## Step 1: Push Your Code to GitHub
1. Create a free account on **https://github.com** and create a new repository (e.g., `lifelink-blood`).
2. Make sure `.gitignore` is present (so `server/.env` and `node_modules/` are never uploaded).
3. Push the `lifelink-blood` folder to your GitHub repository.

---

## Step 2: Create a Free Cloud PostgreSQL Database
You can use **Neon** (https://neon.tech) or **Render PostgreSQL** (https://render.com):
1. Create a new PostgreSQL database named `lifelink_blood`.
2. Copy the **Connection String / `DATABASE_URL`** (starts with `postgres://...`).
   - Your backend automatically creates all tables on startup using `ensureSchema()`.

---

## Step 3: Deploy the Backend (`server/`) on Render
1. Go to **https://render.com** $\rightarrow$ **New +** $\rightarrow$ **Web Service** $\rightarrow$ connect your GitHub repo.
2. Configure:
   - **Root Directory**: `server`
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
3. Add **Environment Variables**:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = *(paste your cloud PostgreSQL URL from Step 2)*
   - `DATABASE_SSL` = `true`
   - `JWT_SECRET` = *(a long random secret phrase)*
   - `SMS_MODE` = `mock` *(or `twilio` with your Twilio keys)*
   - `CLIENT_ORIGIN` = *(leave blank initially, then set to your Vercel/frontend URL after Step 4)*
4. Deploy and copy your live backend URL (for example, `https://lifelink-blood-api.onrender.com`).
5. Visit `https://your-backend-url.onrender.com/api/health` in your browser to confirm `"connected": true`.

---

## Step 4: Deploy the Frontend (`client/`) on Vercel
1. Go to **https://vercel.com** $\rightarrow$ **Add New Project** $\rightarrow$ import the same GitHub repo.
2. Configure:
   - **Root Directory**: `client`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add **Environment Variable**:
   - `VITE_API_URL` = *(paste your live Render backend URL from Step 3, e.g., `https://lifelink-blood-api.onrender.com`)*
4. Click **Deploy** and copy your live frontend URL (e.g., `https://lifelink-blood.vercel.app`).
5. Go back to Render $\rightarrow$ your backend service $\rightarrow$ **Environment** $\rightarrow$ set `CLIENT_ORIGIN` to your Vercel URL (`https://lifelink-blood.vercel.app`).

---

## Step 5: Install on Mobile Phones (PWA Ready!)
Your app already includes a Web App Manifest (`manifest.webmanifest`), PNG app icons, and a Service Worker (`sw.js`). Once your frontend is live on HTTPS (Step 4):
- **Android (Chrome / Edge)**: Open your Vercel URL and tap the **Install App** banner (or menu $\rightarrow$ **Install app**).
- **iPhone / iPad (Safari)**: Open your Vercel URL, tap **Share**, and choose **Add to Home Screen**.
- *(Optional later)* **Capacitor Android `.apk`**: If you want a standalone Play Store `.apk` later, wrap `client/` with Capacitor and build via Android Studio pointing `VITE_API_URL` to your live backend.

