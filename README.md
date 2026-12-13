<div align="center">

<br />

# FITZONE — Gym Management System

### *Modern, Zero-Backend Fitness Center Operations Platform with Four-Role RBAC, Automated WhatsApp Alerts, BMI Diet/Workout Engine, Machine-Specific Equipment Care & Multi-Sheet Excel Backup*

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3" />
  <img src="https://img.shields.io/badge/JavaScript_ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=141414" alt="JavaScript ES6+" />
  <img src="https://img.shields.io/badge/WhatsApp_Automation-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="WhatsApp Engine" />
  <img src="https://img.shields.io/badge/SheetJS_.xlsx-217346?style=for-the-badge&logo=microsoftexcel&logoColor=white" alt="SheetJS Excel" />
  <img src="https://img.shields.io/badge/RBAC-4_User_Roles-FF5500?style=for-the-badge" alt="4 User Roles" />
  <img src="https://img.shields.io/badge/License-MIT-141414?style=for-the-badge&labelColor=FF5500" alt="MIT License" />
</p>

<p align="center">
  <a href="#-key-features">Features</a> &nbsp;·&nbsp;
  <a href="#-system-architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#-role-based-access-matrix">RBAC Matrix</a> &nbsp;·&nbsp;
  <a href="#-demo-accounts">Demo Accounts</a> &nbsp;·&nbsp;
  <a href="#-quick-start--deployment">Quick Start</a> &nbsp;·&nbsp;
  <a href="#-project-presentation">Presentation</a> &nbsp;·&nbsp;
  <a href="#-team">Team</a>
</p>

---

</div>

## Overview

**FITZONE Gym Management System** is an end-to-end, dark-themed web platform engineered to replace error-prone paper registers and fragmented spreadsheets in fitness centers. Designed with a **zero-backend modular client architecture**, it runs instantly in any modern browser or static host (GitHub Pages, Vercel, Netlify) while persisting structured multi-entity data in `localStorage` and offering lossless **4-sheet `.xlsx` Excel export & restore**.

From an animated pre-login brand splash and **one-time Staff/Admin member approval gating** to **automated `+91` WhatsApp welcome greetings, digital fee receipts, and pending/expiry reminders**, every daily workflow for gym owners, front-desk staff, floor coaches, and gym members is cleanly isolated and ready out of the box.

---

## ✨ Key Features

| Module | What It Delivers |
| :--- | :--- |
| **🎬 Animated Brand Splash & Auth** | Replays a smooth FITZONE intro animation on every page load/refresh (click-to-skip), followed by Sign In, `Remember Me`, `Create Account` (for all 4 roles), and `Forgot Password` recovery with protected session routing. |
| **🛡️ Four-Role RBAC Portals** | Strictly tailored views and sidebar permissions for **Owner / Admin**, **Front-Desk Staff**, **Trainer / Coach**, and **Gym Members**—hiding sensitive revenue, pricing, WhatsApp engine, and maintenance controls per role. |
| **✅ One-Time Member Approval Gate** | Self-registered gym members enter a live **Pending Approvals** queue visible to Front-Desk Staff and Admin. Access remains locked until one-time approval (or direct staff onboarding), after which permanent access activates with initial fee status set to `Completed`. |
| **📊 Live KPIs & Mini-Insights** | Real-time tracking of `Total Members`, `Active Members`, and `Expired Members`, plus dynamic `#141414` mini-insights for **Monthly Revenue (₹)**, **Pending Dues (₹)**, **Most Popular Plan**, and **Peak Gym Shift** (`Morning` vs `Evening`). |
| **👤 Name-Based Member Management** | Direct name-based lookup (zero cryptic IDs), streamlined 3-action table (`Manage`, `Paid/Pending`, `WhatsApp`), full CRUD modal (Edit, Renew, Pause/Resume, Check-In, Delete), and global **`+91` mobile number sync** across all portals. |
| **💬 Automated WhatsApp Engine** | Automatically dispatches formatted messages for **New Member Welcome Greetings**, **Fee Paid Digital Receipts**, **Pending / Expiring / Expired Reminders** (single & batch), and **BMI Diet & Workout Cards**. Supports optional REST Webhook / Cloud API (`Twilio` / `Wati` / `Meta`) with automatic `wa.me` + clipboard fallback and a timestamped **Dispatch Log**. |
| **🥗 BMI-to-Goal Diet & Workout Generator** | Calculates BMI & category, maintenance calories, goal-adjusted calories (`Fat Loss` / `Body Recomp` / `Lean Muscle Gain`), daily protein targets (g), and a structured starter workout split. Coaches can save logs and share via WhatsApp; Gym Members can download crisp **PNG Membership Pass/Receipt & Diet Cards** rendered via HTML5 `<canvas>`. |
| **🏋️ Machine-Specific Equipment Care** | Tracks heavy gym machines and Olympic plate/dumbbell inventory across **6 specialized inspection profiles** (`Cardio`, `Cable & Pulley`, `Strength`, `Benches & Racks`, `Olympic Plates`, `Free Weights`) with interactive check ticks, progress bars, one-click `All OK Today`, and automatic overdue alerts. |
| **📑 4-Sheet Excel (`.xlsx`) Backup & Restore** | Powered by **SheetJS**, exports and restores a complete multi-sheet workbook: `Members Master`, `Fee & Revenue Ledger`, `BMI & Fitness Logs`, and `Equipment & Plates Care`. |
| **🔔 Real-Time Notification Bell** | Dark interactive popover surfacing live alerts for pending member approvals, unpaid fees, expiring/expired plans, and overdue or out-of-order equipment. |

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    Entry["index.html<br/>(Root Redirect)"] --> Gate["harsh.code/index.html<br/>(Session Router)"]
    Gate -->|Unauthenticated| Login["welcome.html + welcome.js<br/>(Splash Intro & Auth)"]
    Gate -->|Authenticated| App["gym.html + app.js<br/>(Role-Adaptive Workspace)"]
    Login -->|Sign In / Approved| App

    subgraph CoreModules ["Modular ES6 Core (harsh.code/)"]
        Store["store.js<br/>(Central State & Starter Dataset)"]
        Auth["auth.js<br/>(4-Role RBAC & Approval Gate)"]
        WA["whatsapp.js<br/>(Receipts, Greetings & Dispatch Log)"]
        Excel["excel.js<br/>(SheetJS 4-Sheet .xlsx I/O)"]
    end

    Login --> Auth
    Login --> Store
    App --> Store
    App --> Auth
    App --> WA
    App --> Excel

    Store <--> LS[("Browser localStorage")]
    WA --> API["REST Webhook API /<br/>wa.me + Clipboard Fallback"]
    Excel --> XLSX["4-Sheet .xlsx Workbook"]
    App --> Canvas["HTML5 Canvas PNG<br/>(Member Pass & Diet Cards)"]
```

### Member Onboarding & Automated Messaging Flow

```mermaid
sequenceDiagram
    actor Member as New Gym Member
    participant Portal as welcome.html / auth.js
    participant Desk as Staff / Admin Dashboard
    participant WA as whatsapp.js Engine

    Member->>Portal: Create Account (+91 10-digit Mobile)
    Portal-->>Member: Account Queued (Pending Staff Approval)
    Portal->>Desk: Surface in Pending Approvals & Notification Bell
    Desk->>Portal: One-Time Approve Member Request
    Portal->>Portal: Activate Permanent Access + First Fee = Completed
    Portal->>WA: Auto-Trigger Welcome Greeting & Fee Receipt
    WA-->>Member: WhatsApp Dispatch (API Webhook or wa.me Fallback)
    Member->>Portal: Sign In -> View Pass & Download PNG Receipt / Diet Plan
```

---

## 🔐 Role-Based Access Matrix

Permissions are strictly enforced in [`harsh.code/auth.js`](./harsh.code/auth.js) and dynamically applied across views, modals, and settings:

| Capability | Owner / Admin | Front-Desk Staff | Trainer / Coach | Gym Member |
| :--- | :---: | :---: | :---: | :---: |
| Dashboard KPIs (`Total`, `Active`, `Expired`) | ✅ | ✅ | ✅ | Personal Pass |
| Financial Mini-Insights (`Monthly Revenue ₹`) | ✅ | ❌ | ❌ | ❌ |
| Pending Dues Overview & Fee Status (`Paid` / `Pending`) | ✅ | ✅ | ❌ | View Own (`Completed` on Join) |
| Pending Member Approvals (One-Time Gate) | ✅ | ✅ | ❌ | ❌ |
| Add / Edit / Renew / Pause Members | ✅ | ✅ | ❌ | ❌ |
| Delete Members & Reset Demo Data | ✅ | ❌ | ❌ | ❌ |
| Member Floor Check-In | ✅ | ✅ | ✅ | ❌ |
| BMI-to-Goal Diet & Workout Generator | ✅ | ✅ | ✅ | ✅ |
| Log Member BMI & Share Plan on WhatsApp | ✅ | ✅ | ✅ | ❌ |
| Download Pass/Receipt & Diet Plan (PNG Canvas) | — | — | — | ✅ |
| Machine-Specific Equipment & Plates Care | ✅ | ❌ | ✅ | ❌ |
| Automated WhatsApp Receipts, Greetings & Alerts | ✅ | ✅ | BMI Plans | Receives on `+91` |
| Configure WhatsApp Webhook & Plan Pricing | ✅ | ❌ | ❌ | ❌ |
| Export 4-Sheet Excel (`.xlsx`) | ✅ | ✅ | ❌ | ❌ |
| Import / Restore from Excel (`.xlsx`) | ✅ | ❌ | ❌ | ❌ |
| Edit Personal Details & Change `+91` Phone (Synced) | ✅ | ✅ | ✅ | ✅ |

---

## 🔑 Demo Accounts

On initial load, [`harsh.code/store.js`](./harsh.code/store.js) automatically seeds **10 varied members** (across 1, 3, 6, 8, and 12-month plans spanning `Active`, `Expiring Soon`, `Expired`, `Paused`, `Paid`, and `Pending` states), **5 BMI logs**, **10 gym machines & plate sets**, and **5 demo logins** covering all four roles:

| Role | User ID | Password | Workspace Scope |
| :--- | :--- | :--- | :--- |
| **Owner / Admin** | `Harsh` *(or `admin`)* | `121205` *(or `admin123`)* | Full administrative control, revenue analytics, WhatsApp engine, pricing & Excel restore |
| **Front-Desk Staff** | `reception` | `desk123` | Approvals, member onboarding/check-in, fee toggles, WhatsApp receipts, BMI & personal settings |
| **Trainer / Coach** | `trainer` | `coach123` | Floor check-ins, BMI diet/workout cards + WhatsApp sharing, 6-profile equipment checklists |
| **Gym Member** | `member` | `member123` | Personal membership pass, BMI fitness plan, PNG downloads & synced `+91` phone settings |

> **Tip:** You can reset the entire application back to its fresh starter dataset anytime from **Admin → Settings → Reset Demo Data**.

---

## 📁 Project Structure

```text
Gym_Management_System/
├── index.html                                    # Root entry point (redirects cleanly for GitHub Pages / static hosts)
├── FITZONE_Gym_Management_System_Presentation.pptx  # 12-slide academic mini-project presentation deck
├── README.md                                     # Project documentation
├── LICENSE                                       # MIT License
├── .gitignore                                    # Git ignore rules
└── harsh.code/
    ├── index.html                                # Session-aware router (gym.html vs welcome.html)
    ├── welcome.html                              # Animated FITZONE splash intro + Sign In / Register / Reset UI
    ├── welcome.js                                # Splash lifecycle, auth modals & +91 mobile validation
    ├── gym.html                                  # Main dark-theme multi-view dashboard shell & modals
    ├── app.js                                    # Role-adaptive UI controller, notifications & Canvas PNG exporter
    ├── store.js                                  # Central localStorage schema, 6 equipment profiles & starter seed
    ├── auth.js                                   # Four-role RBAC permissions, approval gate & global phone sync
    ├── whatsapp.js                               # Welcome/Receipt/Reminder/BMI message templates & dispatch log
    ├── excel.js                                  # SheetJS 4-sheet .xlsx workbook generator & importer
    └── fitness.webp                              # Login hero visual asset
```

---

## 🚀 Quick Start & Deployment

### Option 1 — Run Locally with a Static Server (Recommended)

```bash
# 1. Clone the repository
git clone https://github.com/harshpal8447-star/Gym_Management_System.git
cd Gym_Management_System

# 2. Start a lightweight local server (choose either Python or Node.js)
python -m http.server 8000
# OR
npx serve .

# 3. Open in your browser
# http://localhost:8000
```

### Option 2 — Direct Browser Launch
Simply double-click [`index.html`](./index.html) or [`harsh.code/welcome.html`](./harsh.code/welcome.html) to run directly without installing any packages or backend services.

### Option 3 — One-Click GitHub Pages Hosting
Because the repository includes a root [`index.html`](./index.html) redirect and uses relative paths throughout:
1. Open **Settings → Pages** in this GitHub repository.
2. Under **Build and deployment**, select **Deploy from a branch** → `main` → `/ (root)` and click **Save**.
3. Your live app will be published automatically at:
   **`https://harshpal8447-star.github.io/Gym_Management_System/`**

---

## ⚙️ Optional WhatsApp API / Webhook Setup

Out of the box, FITZONE works with **zero configuration** by auto-generating pre-filled `https://wa.me/91XXXXXXXXXX?text=...` dispatch links and auto-copying message text to the clipboard while logging every event (`Fallback Ready`).

To enable direct server-side automated dispatch:
1. Sign in as **Owner / Admin** (`Harsh` / `121205`) and navigate to **Settings → WhatsApp Automation Engine**.
2. Enter your **API / Webhook Endpoint** (e.g., `/api/whatsapp/send`, Twilio, Wati, or WhatsApp Cloud API bridge) and optional **Bearer Token**.
3. Toggle automatic dispatch for **New Member Welcome Greetings**, **Fee Paid Receipts**, and **Pending Fee Alerts**, then save.

---

## 🎓 Project Presentation

The full 12-slide academic presentation covering Introduction, Literature Survey, Gaps Identified, Problem Statement, Objectives, Methodology, Experimental Setup, Verification Results, Conclusion, and References is included directly in this repository:

📄 **[FITZONE_Gym_Management_System_Presentation.pptx](./FITZONE_Gym_Management_System_Presentation.pptx)**

---

## 👥 Team

Developed as a Mini Project in the **Department of Computer Science & Engineering (AI & ML)**, **Raj Kumar Goel Institute of Technology (RKGIT)**.

| Team Member | Roll Number |
| :--- | :--- |
| **Harsh Pal** | `2500331530130` |
| **Harsh Saini** | `2500331530133` |
| **Harsh Vardhan** | `2500331530134` |
| **Harsh Vats** | `2500331530135` |

**Faculty Guide:** Ms. Neha Tomar, *Assistant Professor*

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.
