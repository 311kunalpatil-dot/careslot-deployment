# CareSlot — Deployment Guide (Render + Vercel)

This guide explains how to deploy **CareSlot** in the cloud:
- **Frontend (`frontend/`)** -> **Vercel** (Global Static CDN)
- **Backend Microservices (`backend/team-a`, `team-b`, `team-c`, `team-d`)** -> **Render**
- **Primary Database (`HospitalAppointmentDB`)** -> **Managed Cloud MySQL 8.0** (e.g., Aiven for MySQL Free Tier, TiDB Cloud Serverless, or Railway MySQL)

> **Quick-Start Tip (Single-Service Demo Mode):**  
> Team D (`backend/team-d-gateway`) has built-in graceful degradation (`data/store.json`). If you want a fast demo without setting up MySQL and 3 extra services first, you can deploy **only Team D on Render** + **`frontend/` on Vercel** — login, patient registration, booking, 2-min buffer, emergency priority, and SSE all work immediately! For the full 4-microservice architecture, follow all steps below.

---

## Step 1: Provision a Cloud MySQL 8.0 Database (For Team C)

Render does not offer managed MySQL natively, so create a free cloud MySQL instance on **Aiven** (MySQL Free plan) or **TiDB Cloud Serverless**:

1. Create a MySQL 8.0 database instance and note:
   - `DB_HOST`
   - `DB_PORT` (Aiven uses a custom port e.g. `25060`; TiDB uses `4000`; standard MySQL uses `3306`)
   - `DB_USER`
   - `DB_PASSWORD`
2. Import the CareSlot schema and seed data (`database/careslot_team_c.sql`):
   ```bash
   mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p --ssl-mode=REQUIRED < database/careslot_team_c.sql
   ```
   *(If your cloud provider does not grant `CREATE DATABASE` privileges on a pre-created database such as `defaultdb`, remove/edit lines 20–22 `CREATE DATABASE ...; USE HospitalAppointmentDB;` to `USE <your_db_name>;` and set `DB_NAME=<your_db_name>` in Render).*

---

## Step 2: Deploy Backend Services on Render

This repository includes `render.yaml` plus `Dockerfile`s for the two Java services (`backend/team-a-scheduler/Dockerfile` and `backend/team-b-availability/Dockerfile`).

### Option A: One-Click Blueprint (`render.yaml`)
1. Go to **[dashboard.render.com](https://dashboard.render.com)** -> **New +** -> **Blueprint**.
2. Connect your GitHub account and select your new CareSlot repository.
3. Render detects `render.yaml` and creates 4 Web Services:
   - `careslot-team-c` (Node.js)
   - `careslot-team-a` (Docker / Java 17)
   - `careslot-team-b` (Docker / Java 17 + Maven)
   - `careslot-team-d` (Node.js)
4. Fill in the prompted `sync: false` environment variables (detailed below).

### Option B: Manual Service-by-Service Setup on Render
Deploy in the order **Team C -> Team A -> Team B -> Team D** so each upstream URL & `SERVICE_KEY` is ready.

#### 1. `careslot-team-c` (Database Service)
- **Root Directory:** `backend/team-c-database-service`
- **Runtime:** `Node`
- **Build Command:** `npm install`
- **Start Command:** `node src/server.js`
- **Health Check Path:** `/health`
- **Environment Variables:**
  | Key | Value |
  | :--- | :--- |
  | `PORT` | `4000` |
  | `SERVICE_KEY` | Generate a strong random secret (save it as `<TEAM_C_KEY>`) |
  | `DB_HOST` | Your cloud MySQL host |
  | `DB_PORT` | Your cloud MySQL port |
  | `DB_USER` | Your cloud MySQL username |
  | `DB_PASSWORD` | Your cloud MySQL password |
  | `DB_NAME` | `HospitalAppointmentDB` (or your cloud DB name) |
  | `DB_SSL` | `true` |
  | `DB_SSL_REJECT_UNAUTHORIZED` | `false` (or `true` if using CA cert) |
  | `ALLOW_DEV_RESET` | `false` (`true` only if you want the Admin reset button to wipe MySQL appointments) |

Note the deployed URL, e.g., `https://careslot-team-c.onrender.com`.

#### 2. `careslot-team-a` (OS Scheduling Engine)
- **Root Directory:** `backend/team-a-scheduler`
- **Runtime:** `Docker` (uses `backend/team-a-scheduler/Dockerfile`)
- **Health Check Path:** `/health`
- **Environment Variables:**
  | Key | Value |
  | :--- | :--- |
  | `PORT` | `4001` |
  | `SERVICE_KEY` | Strong secret (`<TEAM_A_KEY>`) |
  | `POLICY` | `PRIORITY` (or `FCFS`, `EARLIEST_FIT`, `URGENCY`) |
  | `TEAM_C_URL` | `https://careslot-team-c.onrender.com` |
  | `TEAM_C_KEY` | `<TEAM_C_KEY>` |

Note the deployed URL, e.g., `https://careslot-team-a.onrender.com`.

#### 3. `careslot-team-b` (Availability Search Engine)
- **Root Directory:** `backend/team-b-availability`
- **Runtime:** `Docker` (uses `backend/team-b-availability/Dockerfile`)
- **Health Check Path:** `/health`
- **Environment Variables:**
  | Key | Value |
  | :--- | :--- |
  | `PORT` | `4002` |
  | `SERVICE_KEY` | Strong secret (`<TEAM_B_KEY>`) |
  | `TEAM_C_URL` | `https://careslot-team-c.onrender.com` |
  | `TEAM_C_KEY` | `<TEAM_C_KEY>` |

Note the deployed URL, e.g., `https://careslot-team-b.onrender.com`.

#### 4. `careslot-team-d` (BFF Gateway)
- **Root Directory:** `backend/team-d-gateway`
- **Runtime:** `Node`
- **Build Command:** `npm install`
- **Start Command:** `node server.js`
- **Health Check Path:** `/api/v1/health`
- **Environment Variables:**
  | Key | Value |
  | :--- | :--- |
  | `PORT` | `3000` |
  | `TEAM_C_URL` | `https://careslot-team-c.onrender.com` |
  | `TEAM_C_KEY` | `<TEAM_C_KEY>` |
  | `TEAM_A_URL` | `https://careslot-team-a.onrender.com` |
  | `TEAM_A_KEY` | `<TEAM_A_KEY>` |
  | `TEAM_B_URL` | `https://careslot-team-b.onrender.com` |
  | `TEAM_B_KEY` | `<TEAM_B_KEY>` |
  | `ALLOWED_ORIGINS` | `*` initially, then lock to `https://<your-app>.vercel.app` after Step 3 |

Note the deployed URL, e.g., `https://careslot-team-d.onrender.com`.

---

## Step 3: Deploy Frontend on Vercel

1. In your GitHub repo, edit `frontend/config.js` (either directly on GitHub or locally + push) to point to your live Render Team D URL:
   ```js
   window.CARESLOT_API_BASE = 'https://careslot-team-d.onrender.com';
   ```
2. Go to **[vercel.com/new](https://vercel.com/new)** and import your GitHub repository.
3. Configure the Vercel project:
   - **Framework Preset:** `Other`
   - **Root Directory:** `frontend` (click **Edit** next to Root Directory and select `frontend`)
   - **Build Command:** *(leave empty)*
   - **Output Directory:** `.` *(or leave default)*
4. Click **Deploy**.
5. Once Vercel assigns your production URL (e.g., `https://careslot-portal.vercel.app`), go back to Render -> `careslot-team-d` -> **Environment** and update:
   - `ALLOWED_ORIGINS` = `https://careslot-portal.vercel.app`

---

## Step 4: Post-Deployment Verification Checklist

1. Visit `https://careslot-team-c.onrender.com/health` -> `{"status":"ok","team":"C",...}`
2. Visit `https://careslot-team-a.onrender.com/health` -> `{"status":"ok","team":"A",...}`
3. Visit `https://careslot-team-b.onrender.com/health` -> `{"status":"UP","team":"B"}`
4. Visit `https://careslot-team-d.onrender.com/api/v1/health` -> `{"status":"healthy",...}`
5. Open your Vercel URL (`https://careslot-portal.vercel.app`) and sign in as Admin (`admin@gmail.com` / `A@1234567`).
6. Confirm the header indicator switches to **Live Queue Connected** (verifying SSE over CORS).

> **Render Free Tier Note:** Free Render services sleep after 15 minutes of inactivity and take ~30–60 seconds to cold-start on the first request. Before a live presentation/demo, open all 4 `/health` endpoints 2 minutes ahead of time to wake them up.
