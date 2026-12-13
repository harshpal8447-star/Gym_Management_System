/**
 * FITZONE Gym Management System — Main Dashboard Application Controller
 */
(function (global) {
    "use strict";

    const Store = global.FitZoneStore;
    const Auth = global.FitZoneAuth;
    const WA = global.FitZoneWhatsApp;
    const Excel = global.FitZoneExcel;

    const session = Auth.requireAuth("./welcome.html");
    if (!session) return;

    let currentView = "dashboard";
    let currentMemberFilter = "all";
    let currentEquipFilter = "all";
    let feeManuallyEdited = false;
    let lastCalculatedPlan = null;

    function can(action) {
        return Auth.can(action, session.role);
    }

    function isMemberRole() {
        return session.role === "member";
    }

    function getLoggedInMemberRecord() {
        if (!isMemberRole()) return null;
        if (session.memberId) {
            const byId = Store.findMemberByCodeOrPhone(session.memberId);
            if (byId) return byId;
        }
        if (session.phone) {
            const byPhone = Store.findMemberByCodeOrPhone(session.phone);
            if (byPhone) return byPhone;
        }
        return Store.getMembers().find(m => m.name.toLowerCase() === (session.name || "").toLowerCase()) || Store.getMembers()[0] || null;
    }

    function escapeHtml(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function showToast(message, type, actions) {
        const container = document.getElementById("toastContainer");
        if (!container) return;

        const toast = document.createElement("div");
        toast.className = "fz-toast " + (type || "info");

        const msgEl = document.createElement("div");
        msgEl.textContent = message;
        toast.appendChild(msgEl);

        if (Array.isArray(actions) && actions.length) {
            const actWrap = document.createElement("div");
            actWrap.className = "fz-toast-actions";
            actions.forEach(act => {
                if (act.href) {
                    const a = document.createElement("a");
                    a.href = act.href;
                    a.target = "_blank";
                    a.rel = "noopener";
                    a.className = "fz-btn fz-btn-whatsapp fz-btn-sm";
                    a.innerHTML = act.label;
                    if (act.onClick) a.addEventListener("click", act.onClick);
                    actWrap.appendChild(a);
                } else {
                    const b = document.createElement("button");
                    b.type = "button";
                    b.className = "fz-btn fz-btn-outline fz-btn-sm";
                    b.innerHTML = act.label;
                    b.addEventListener("click", function () {
                        if (act.onClick) act.onClick();
                    });
                    actWrap.appendChild(b);
                }
            });
            toast.appendChild(actWrap);
        }

        while (container.children.length >= 2) {
            container.removeChild(container.firstElementChild);
        }

        container.appendChild(toast);
        setTimeout(function () {
            if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 4200);
    }

    function openModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.add("open");
    }

    function closeModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.remove("open");
    }

    function showWaResultToast(prefix, res) {
        const actions = [];
        if (res.waUrl) {
            actions.push({
                label: '<i class="fa-brands fa-whatsapp"></i> Open WhatsApp',
                href: res.waUrl,
                onClick: function () {
                    if (res.logEntry) {
                        Store.updateDispatchStatus(res.logEntry.id, "Sent");
                        renderDispatchLog();
                    }
                }
            });
        }
        if (res.logEntry && res.logEntry.message) {
            actions.push({
                label: '<i class="fa-regular fa-copy"></i> Copy Text',
                onClick: function () {
                    WA.copyToClipboardSafe(res.logEntry.message);
                    showToast("Message copied to clipboard.", "success");
                }
            });
        }

        const modeText = res.viaApi
            ? "Auto-Dispatched via API"
            : res.copied
                ? "Fallback Ready (Copied to clipboard)"
                : "Fallback Ready (Open WhatsApp)";

        showToast(`${prefix} — ${modeText}`, res.viaApi ? "success" : "info", actions);
    }

    /* ---------------- Role UI Setup ---------------- */
    function applyRoleUI() {
        const meta = Auth.getRoleMeta(session.role);
        const welcomeName = document.getElementById("welcomeRoleName");
        const rolePillText = document.getElementById("rolePillText");
        const avatar = document.getElementById("userAvatar");

        if (welcomeName) welcomeName.textContent = `${session.name || meta.greeting}!`;
        if (rolePillText) rolePillText.textContent = meta.label;
        if (avatar) avatar.textContent = (session.name || meta.greeting).charAt(0).toUpperCase();

        // Add Member restriction for Trainer
        const memberForm = document.getElementById("memberForm");
        const restrictedBox = document.getElementById("addMemberRestricted");
        if (memberForm && restrictedBox) {
            if (can("addMember")) {
                memberForm.classList.remove("view-hidden");
                restrictedBox.classList.add("view-hidden");
            } else {
                memberForm.classList.add("view-hidden");
                restrictedBox.classList.remove("view-hidden");
            }
        }

        // Batch WA & Excel Export buttons visibility
        const batchBtn = document.getElementById("batchWaBtn");
        const exportBtn = document.getElementById("exportExcelBtn");
        if (batchBtn) batchBtn.classList.toggle("view-hidden", !can("manageFees"));
        if (exportBtn) exportBtn.classList.toggle("view-hidden", !can("exportExcel"));

        // Add Equipment button for Trainer/Admin
        const openEquipBtn = document.getElementById("openAddEquipBtn");
        if (openEquipBtn) openEquipBtn.classList.toggle("view-hidden", !can("manageEquipment"));

        // Hide Equipment Care sidebar item when role does not have equipment access (Front-Desk Staff & Gym Member)
        const equipNav = document.querySelector('.sidebar a[data-view="equipment"]');
        if (equipNav) equipNav.classList.toggle("view-hidden", !can("viewEquipment"));

        // Hide Add Member sidebar item for Coach (trainer)
        if (session.role === "trainer") {
            const addNav = document.querySelector('.sidebar a[data-view="add-member"]');
            if (addNav) addNav.classList.add("view-hidden");
        }

        // Member Portal sidebar privacy & Download-only controls
        if (isMemberRole()) {
            const membersNav = document.querySelector('.sidebar a[data-view="members"]');
            const addNav = document.querySelector('.sidebar a[data-view="add-member"]');
            const equipNav = document.querySelector('.sidebar a[data-view="equipment"]');
            if (membersNav) membersNav.classList.add("view-hidden");
            if (addNav) addNav.classList.add("view-hidden");
            if (equipNav) equipNav.classList.add("view-hidden");
            const sub = document.getElementById("welcomeSubtitle");
            if (sub) sub.textContent = "View your membership pass, fee status, and downloadable BMI fitness plan.";

            const sendBmiBtn = document.getElementById("sendBmiWaBtn");
            const dlBmiBtn = document.getElementById("downloadBmiPlanBtn");
            const customPhoneEl = document.getElementById("bmiCustomPhone");
            const saveBmiBtn = document.getElementById("saveBmiPlanBtn");
            if (sendBmiBtn) sendBmiBtn.classList.add("view-hidden");
            if (dlBmiBtn) dlBmiBtn.classList.remove("view-hidden");
            if (customPhoneEl) customPhoneEl.classList.add("view-hidden");
            if (saveBmiBtn) saveBmiBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save My BMI Log';
        }
    }

    function formatMemberFeeLabel(paymentStatus) {
        return paymentStatus === "Paid" ? "Completed" : "Pending";
    }

    function drawRoundedRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    function triggerCanvasDownload(canvas, filename) {
        const link = document.createElement("a");
        link.download = filename;
        link.href = canvas.toDataURL("image/png");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    function downloadMembershipPassPNG(member) {
        const state = Store.computeMemberState(member);
        const cur = Store.getSettings().currency || "₹";
        const feeLabel = formatMemberFeeLabel(member.paymentStatus);

        const canvas = document.createElement("canvas");
        canvas.width = 920;
        canvas.height = 540;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#080808";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const glow = ctx.createRadialGradient(820, 70, 20, 820, 70, 360);
        glow.addColorStop(0, "rgba(255, 85, 0, 0.25)");
        glow.addColorStop(1, "rgba(255, 85, 0, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        drawRoundedRect(ctx, 32, 32, 856, 476, 24);
        ctx.fillStyle = "#141414";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#2b2b2b";
        ctx.stroke();

        // Top orange accent bar
        drawRoundedRect(ctx, 32, 32, 856, 10, 6);
        ctx.fillStyle = "#ff5500";
        ctx.fill();

        // Brand Header
        ctx.font = "800 30px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText("FIT", 68, 96);
        ctx.fillStyle = "#ff5500";
        ctx.fillText("ZONE", 122, 96);

        ctx.font = "600 14px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#888888";
        ctx.fillText("DIGITAL MEMBERSHIP PASS & FEE RECEIPT", 68, 122);

        // Status pill
        const isOk = state.status === "Active";
        drawRoundedRect(ctx, 690, 66, 160, 40, 20);
        ctx.fillStyle = isOk ? "rgba(35, 209, 96, 0.16)" : "rgba(255, 61, 61, 0.16)";
        ctx.fill();
        ctx.font = "700 15px Montserrat, Arial, sans-serif";
        ctx.fillStyle = isOk ? "#23d160" : "#ff3d3d";
        ctx.textAlign = "center";
        ctx.fillText(state.status.toUpperCase(), 770, 91);
        ctx.textAlign = "left";

        // Member Name & Phone
        ctx.font = "800 32px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(member.name, 68, 184);

        ctx.font = "700 16px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ff5500";
        ctx.fillText(`${member.phone}   •   ${member.shift || "Morning"} Shift`, 68, 214);

        // Info boxes
        const tiles = [
            ["MEMBERSHIP PLAN", `${member.plan} Month${Number(member.plan) > 1 ? "s" : ""}`],
            ["GYM SHIFT", `${member.shift || "Morning"} Shift`],
            ["START DATE", Store.formatDisplayDate(member.joinDate)],
            ["EXPIRY DATE", Store.formatDisplayDate(member.expiryDate)],
            ["FEE STATUS", `${feeLabel} (${cur}${Number(member.fee).toLocaleString("en-IN")})`],
            ["LATEST BMI", member.latestBmi ? `${member.latestBmi} (${member.goal || "Fitness"})` : "Not logged yet"]
        ];

        tiles.forEach(([label, val], idx) => {
            const col = idx % 3;
            const row = Math.floor(idx / 3);
            const x = 68 + col * 268;
            const y = 250 + row * 102;
            drawRoundedRect(ctx, x, y, 250, 84, 14);
            ctx.fillStyle = "#1a1a1a";
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = "#292929";
            ctx.stroke();

            ctx.font = "700 11px Montserrat, Arial, sans-serif";
            ctx.fillStyle = "#777777";
            ctx.fillText(label, x + 18, y + 30);

            ctx.font = "700 17px Montserrat, Arial, sans-serif";
            ctx.fillStyle = label === "FEE STATUS" ? (member.paymentStatus === "Paid" ? "#23d160" : "#f59e0b") : "#ffffff";
            ctx.fillText(val, x + 18, y + 60);
        });

        ctx.font = "500 12px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#666666";
        ctx.fillText("Generated by FITZONE Gym Management System • Stay Strong • Stay Consistent", 68, 480);

        const safeName = String(member.name || "Member").replace(/[^a-z0-9]+/gi, "_");
        triggerCanvasDownload(canvas, `FITZONE_Pass_${safeName}.png`);
        showToast(`Downloaded FITZONE_Pass_${safeName}.png`, "success");
    }

    function downloadBmiPlanPNG(target, plan) {
        const canvas = document.createElement("canvas");
        canvas.width = 920;
        canvas.height = 560;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#080808";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        drawRoundedRect(ctx, 32, 32, 856, 496, 24);
        ctx.fillStyle = "#141414";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#2b2b2b";
        ctx.stroke();

        drawRoundedRect(ctx, 32, 32, 856, 10, 6);
        ctx.fillStyle = "#ff5500";
        ctx.fill();

        ctx.font = "800 30px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText("FIT", 68, 96);
        ctx.fillStyle = "#ff5500";
        ctx.fillText("ZONE", 122, 96);

        ctx.font = "600 14px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#888888";
        ctx.fillText("PERSONAL BMI, DIET & WORKOUT PLAN CARD", 68, 122);

        const athleteName = (target && target.name) || session.name || "Member";
        ctx.font = "800 28px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(athleteName, 68, 178);

        ctx.font = "700 16px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ff5500";
        ctx.fillText(`BMI: ${plan.bmi.toFixed(2)} (${plan.category})   •   ${plan.weight} kg / ${plan.height} cm   •   Goal: ${plan.goal}`, 68, 210);

        const metrics = [
            ["MAINTENANCE CALORIES", `${plan.maintenanceCalories} kcal / day`, "#ffffff"],
            [`${plan.goal.toUpperCase()} TARGET`, `${plan.targetCalories} kcal / day`, "#ff5500"],
            ["DAILY PROTEIN TARGET", `${plan.proteinGrams}g / day`, "#23d160"]
        ];

        metrics.forEach(([lbl, val, color], idx) => {
            const x = 68 + idx * 268;
            drawRoundedRect(ctx, x, 244, 250, 96, 14);
            ctx.fillStyle = "#1a1a1a";
            ctx.fill();
            ctx.strokeStyle = "#292929";
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.font = "700 11px Montserrat, Arial, sans-serif";
            ctx.fillStyle = "#777777";
            ctx.fillText(lbl, x + 18, 276);

            ctx.font = "800 22px Montserrat, Arial, sans-serif";
            ctx.fillStyle = color;
            ctx.fillText(val, x + 18, 314);
        });

        drawRoundedRect(ctx, 68, 366, 786, 98, 14);
        ctx.fillStyle = "#1a1a1a";
        ctx.fill();
        ctx.strokeStyle = "#292929";
        ctx.stroke();

        ctx.font = "700 12px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ff5500";
        ctx.fillText("RECOMMENDED STARTER WORKOUT SPLIT", 88, 396);

        ctx.font = "600 18px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(plan.workoutSplit, 88, 430);

        ctx.font = "500 12px Montserrat, Arial, sans-serif";
        ctx.fillStyle = "#666666";
        ctx.fillText("Hydration: 3.5–4L daily • Sleep: 7–8 hrs • Generated by FITZONE", 68, 500);

        const safeFile = String(athleteName || "Plan").replace(/[^a-z0-9]+/gi, "_");
        triggerCanvasDownload(canvas, `FITZONE_Diet_Workout_${safeFile}.png`);
        showToast(`Downloaded FITZONE_Diet_Workout_${safeFile}.png`, "success");
    }

    function renderMemberPortalCard() {
        const box = document.getElementById("memberPortalBox");
        const body = document.getElementById("memberPortalBody");
        const pill = document.getElementById("memberPortalStatusPill");
        if (!box || !body) return;

        if (!isMemberRole() || currentView !== "dashboard") {
            box.classList.add("view-hidden");
            return;
        }

        box.classList.remove("view-hidden");
        const member = getLoggedInMemberRecord();
        if (!member) {
            body.innerHTML = '<p style="color:#888;font-size:12px;">No linked membership found. Please contact the front desk.</p>';
            return;
        }

        const state = Store.computeMemberState(member);
        const cur = Store.getSettings().currency || "₹";
        const feeLabel = formatMemberFeeLabel(member.paymentStatus);
        const statusText = state.isExpiringSoon ? `Expiring (${state.daysLeft}d)` : state.status;
        if (pill) {
            pill.textContent = statusText;
            pill.className = "status-pill " + (
                state.status === "Expired" ? "expired-pill" :
                    state.status === "Paused" ? "paused-pill" :
                        state.isExpiringSoon ? "warning-pill" : "active-pill"
            );
        }

        body.innerHTML = `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12px;">
                <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                    <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Member Name</span>
                    <strong style="color:#ff5500;font-size:14px;">${escapeHtml(member.name)}</strong>
                </div>
                <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                    <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">WhatsApp Registered</span>
                    <strong>${escapeHtml(member.phone)}</strong>
                </div>
                <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                    <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Start Date</span>
                    <strong>${Store.formatDisplayDate(member.joinDate)}</strong>
                </div>
                <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                    <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Expiry Date</span>
                    <strong>${Store.formatDisplayDate(member.expiryDate)}</strong>
                </div>
                <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                    <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Fee Status</span>
                    <strong style="color:${member.paymentStatus === "Paid" ? "#23d160" : "#f59e0b"};">${feeLabel} (${cur}${Number(member.fee).toLocaleString("en-IN")})</strong>
                </div>
                <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                    <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Latest BMI &amp; Goal</span>
                    <strong>${member.latestBmi ? `${member.latestBmi} • ${escapeHtml(member.goal || "Fitness")}` : "Use BMI Calculator →"}</strong>
                </div>
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <button type="button" class="fz-btn fz-btn-primary" id="memberDownloadPassBtn">
                    <i class="fa-solid fa-download"></i> Download Pass &amp; Receipt (PNG)
                </button>
            </div>
        `;

        const dlBtn = document.getElementById("memberDownloadPassBtn");
        if (dlBtn) {
            dlBtn.addEventListener("click", function () {
                downloadMembershipPassPNG(member);
            });
        }
    }

    function renderPendingApprovals() {
        const box = document.getElementById("pendingApprovalsBox");
        const tbody = document.getElementById("pendingApprovalsTable");
        const badge = document.getElementById("pendingApprovalsBadge");
        if (!box || !tbody) return;

        const reqs = Store.getPendingRequests();
        const shouldShow = can("approveMembers") && (currentView === "dashboard" || currentView === "members") && reqs.length > 0;
        box.classList.toggle("view-hidden", !shouldShow);
        if (!shouldShow) return;

        if (badge) badge.textContent = `${reqs.length} pending`;
        const cur = Store.getSettings().currency || "₹";

        tbody.innerHTML = reqs.map(r => {
            const reqTime = new Date(r.requestedAt).toLocaleString("en-IN", {
                day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
            });
            return `
                <tr>
                    <td><strong style="color:#fff;">${escapeHtml(r.name)}</strong></td>
                    <td><span style="color:#ff5500;font-weight:700;">@${escapeHtml(r.userId)}</span></td>
                    <td>${escapeHtml(r.phone)}</td>
                    <td>${escapeHtml(r.plan)} Month${Number(r.plan) > 1 ? "s" : ""} (${cur}${Number(r.fee).toLocaleString("en-IN")})</td>
                    <td>${escapeHtml(r.shift)}</td>
                    <td>${escapeHtml(reqTime)}</td>
                    <td>
                        <div class="action-cluster">
                            <button type="button" class="fz-btn fz-btn-primary fz-btn-sm" data-approve-req="${escapeHtml(r.id)}">
                                <i class="fa-solid fa-check"></i> Approve &amp; Activate
                            </button>
                            <button type="button" class="fz-btn fz-btn-danger fz-btn-sm" data-reject-req="${escapeHtml(r.id)}">
                                <i class="fa-solid fa-xmark"></i> Reject
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    /* ---------------- View Navigation ---------------- */
    function switchView(viewName, skipHash) {
        const allowedViews = isMemberRole()
            ? ["dashboard", "bmi", "settings"]
            : session.role === "reception"
                ? ["dashboard", "members", "add-member", "bmi", "settings"]
                : session.role === "trainer"
                    ? ["dashboard", "members", "bmi", "equipment", "settings"]
                    : ["dashboard", "members", "add-member", "bmi", "equipment", "settings"];
        currentView = allowedViews.includes(viewName) ? viewName : "dashboard";

        document.querySelectorAll(".sidebar a[data-view]").forEach(link => {
            link.classList.toggle("active", link.getAttribute("data-view") === currentView);
        });

        document.querySelectorAll("[data-views]").forEach(el => {
            const views = (el.getAttribute("data-views") || "").split(/\s+/);
            el.classList.toggle("view-hidden", !views.includes(currentView));
        });

        if (isMemberRole()) {
            const mini = document.getElementById("dashboardMiniInsights");
            const addBox = document.getElementById("addMember");
            const memTableBox = document.getElementById("members");
            if (mini) mini.classList.add("view-hidden");
            if (addBox) addBox.classList.add("view-hidden");
            if (memTableBox) memTableBox.classList.add("view-hidden");
            renderMemberPortalCard();
        }

        // Remove Add Member & BMI Calculator from Dashboard for Front-Desk Staff and Coach
        if (currentView === "dashboard" && (session.role === "reception" || session.role === "trainer")) {
            const mainGrid = document.getElementById("mainContentGrid");
            if (mainGrid) mainGrid.classList.add("view-hidden");
        }

        renderPendingApprovals();

        const grid = document.getElementById("mainContentGrid");
        if (grid) {
            grid.classList.remove("single-col");
        }

        if (!skipHash) {
            const hashMap = {
                "dashboard": "#dashboard",
                "members": "#members",
                "add-member": "#addMember",
                "bmi": "#bmi",
                "equipment": "#equipment",
                "settings": "#settings"
            };
            if (hashMap[currentView]) {
                history.replaceState(null, "", hashMap[currentView]);
            }
        }

        if (currentView === "add-member") renderAddMemberSidePreview();
        if (currentView === "bmi") renderBmiLogs();
        if (currentView === "members") renderDispatchLog();
        if (currentView === "equipment") renderEquipment();
        if (currentView === "settings") renderSettings();
    }

    function resolveViewFromHash() {
        const h = (global.location.hash || "").toLowerCase();
        if (h === "#members") return "members";
        if (h === "#addmember" || h === "#add-member") return "add-member";
        if (h === "#bmi") return "bmi";
        if (h === "#equipment") return "equipment";
        if (h === "#settings") return "settings";
        return "dashboard";
    }

    /* ---------------- Dashboard KPIs & Mini-Insights ---------------- */
    function renderStats() {
        const cur = Store.getSettings().currency || "₹";

        if (isMemberRole()) {
            const m = getLoggedInMemberRecord();
            const state = m ? Store.computeMemberState(m) : { status: "—", daysLeft: 0 };
            document.getElementById("kpiTitle1").textContent = "My Membership Plan";
            document.getElementById("totalMembers").textContent = m ? `${m.plan}M` : "—";
            document.getElementById("kpiSub1").textContent = m ? `${m.shift || "Morning"} Shift` : "Not linked";

            document.getElementById("kpiTitle2").textContent = "Days Remaining";
            document.getElementById("activeMembers").textContent = m ? (state.daysLeft < 0 ? "0" : String(state.daysLeft)) : "0";
            document.getElementById("kpiSub2").textContent = m ? `Expiry: ${Store.formatDisplayDate(m.expiryDate)}` : "—";

            document.getElementById("kpiTitle3").textContent = "Fee Status";
            const feeDisplay = m ? formatMemberFeeLabel(m.paymentStatus) : "—";
            const feeEl = document.getElementById("expiredMembers");
            feeEl.textContent = feeDisplay;
            feeEl.style.color = m && m.paymentStatus === "Paid" ? "#23d160" : "#f59e0b";
            document.getElementById("kpiSub3").textContent = m ? `${cur}${Number(m.fee).toLocaleString("en-IN")} • ${state.status}` : "—";
            return;
        }

        const stats = Store.getDashboardStats();

        document.getElementById("totalMembers").textContent = stats.totalMembers;
        document.getElementById("activeMembers").textContent = stats.activeMembers;
        document.getElementById("expiredMembers").textContent = stats.expiredMembers;

        const revEl = document.getElementById("insightRevenue");
        const revSubEl = document.getElementById("insightRevenueSub");
        if (can("viewRevenue")) {
            revEl.textContent = `${cur}${stats.monthlyRevenue.toLocaleString("en-IN")}`;
            revSubEl.textContent = `${stats.totalMembers - stats.pendingCount} paid records`;
        } else {
            revEl.innerHTML = '<i class="fa-solid fa-lock" style="font-size:13px;color:#ff5500;margin-right:5px;"></i>Restricted';
            revSubEl.textContent = "Owner access only";
        }

        const pendEl = document.getElementById("insightPending");
        const pendSubEl = document.getElementById("insightPendingSub");
        if (can("viewPendingDues")) {
            pendEl.textContent = `${cur}${stats.pendingDues.toLocaleString("en-IN")}`;
            pendSubEl.textContent = `${stats.pendingCount} pending member(s)`;
        } else {
            pendEl.innerHTML = '<i class="fa-solid fa-lock" style="font-size:13px;color:#ff5500;margin-right:5px;"></i>Restricted';
            pendSubEl.textContent = "Front-Desk / Owner only";
        }

        document.getElementById("insightPopularPlan").textContent = stats.popularPlan;
        document.getElementById("insightPopularPlanSub").textContent =
            stats.popularPlanCount ? `${stats.popularPlanCount} member(s) enrolled` : "No members yet";

        document.getElementById("insightPeakShift").textContent = stats.peakShift;
        document.getElementById("insightPeakShiftSub").textContent = stats.peakShiftDetail;
    }

    /* ---------------- Notification Bell & Popover ---------------- */
    function renderNotifications() {
        let alerts = Store.getNotifications();
        if (isMemberRole()) {
            const myMember = getLoggedInMemberRecord();
            alerts = alerts.filter(a => myMember && (a.memberRecordId === myMember.id || a.memberName === myMember.name));
        } else {
            if (!can("approveMembers")) {
                alerts = alerts.filter(a => a.category !== "approval");
            }
            if (!can("viewEquipment")) {
                alerts = alerts.filter(a => a.category !== "equipment");
            }
        }
        const badge = document.getElementById("notifCount");
        const headerCount = document.getElementById("notifHeaderCount");
        const list = document.getElementById("notifList");
        const runBtn = document.getElementById("notifRunWaBtn");

        if (badge) {
            badge.textContent = alerts.length > 99 ? "99+" : String(alerts.length);
            badge.classList.toggle("visible", alerts.length > 0);
        }
        if (headerCount) {
            headerCount.textContent = `${alerts.length} active alert${alerts.length === 1 ? "" : "s"}`;
        }
        if (runBtn) {
            runBtn.classList.toggle("view-hidden", !can("manageFees"));
        }

        if (!list) return;
        if (!alerts.length) {
            list.innerHTML = '<div class="notif-empty"><i class="fa-solid fa-circle-check" style="color:#23d160;margin-right:6px;"></i>All fees &amp; equipment checks are up to date!</div>';
            return;
        }

        list.innerHTML = alerts.map(a => `
            <div class="notif-item" data-target-view="${escapeHtml(a.targetView)}" data-member-name="${escapeHtml(a.memberName || "")}">
                <span class="notif-dot ${a.severity === "danger" ? "danger" : "warning"}"></span>
                <div>
                    <strong>${escapeHtml(a.title)}</strong>
                    <span>${escapeHtml(a.detail)}</span>
                </div>
            </div>
        `).join("");

        list.querySelectorAll(".notif-item").forEach(item => {
            item.addEventListener("click", function () {
                const targetView = item.getAttribute("data-target-view") || "dashboard";
                const mName = item.getAttribute("data-member-name");
                document.getElementById("notifPopover").classList.remove("open");

                if (targetView === "members" && mName) {
                    const searchEl = document.getElementById("search");
                    if (searchEl) searchEl.value = mName;
                    currentMemberFilter = "all";
                    syncMemberFilterButtons();
                    switchView("members");
                    renderMembersTable();
                } else if (targetView === "equipment") {
                    currentEquipFilter = "attention";
                    syncEquipFilterButtons();
                    switchView("equipment");
                } else {
                    switchView(targetView);
                }
            });
        });
    }

    /* ---------------- Add Member & Auto-Preview ---------------- */
    function updateAddMemberPreview() {
        const settings = Store.getSettings();
        const planSelect = document.getElementById("plan");
        const feeInput = document.getElementById("fee");
        const paySelect = document.getElementById("paymentStatus");
        const datesEl = document.getElementById("previewDates");
        const waEl = document.getElementById("previewWaTrigger");

        const plan = planSelect ? parseInt(planSelect.value, 10) || 1 : 1;
        if (feeInput && !feeManuallyEdited) {
            const defaultFee = (settings.planFees && settings.planFees[String(plan)]) || 1500;
            feeInput.value = defaultFee;
        }

        const joinISO = Store.toISODate(new Date());
        const expISO = Store.offsetMonthsISO(joinISO, plan);
        if (datesEl) datesEl.textContent = `${Store.formatDisplayDate(joinISO)} → ${Store.formatDisplayDate(expISO)}`;
        if (waEl && paySelect) {
            waEl.textContent = paySelect.value === "Paid"
                ? "Auto Greeting + Fee Receipt"
                : "Auto Greeting + Pending Alert";
        }
    }

    function renderAddMemberSidePreview() {
        const el = document.getElementById("addMemberSideContent");
        if (!el) return;
        const settings = Store.getSettings();
        const cur = settings.currency || "₹";
        const logs = Store.getDispatchLog().slice(0, 3);

        el.innerHTML = `
            <div style="background:#171717;border:1px solid #262626;border-radius:12px;padding:14px;">
                <div style="font-size:11px;font-weight:700;color:#ff5500;text-transform:uppercase;margin-bottom:10px;">Active Plan Tariff</div>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:12px;">
                    ${["1", "3", "6", "8", "12"].map(p => `
                        <div style="background:#121212;border:1px solid #242424;border-radius:8px;padding:8px 10px;">
                            <span style="display:block;font-size:10px;color:#777;">${p} Month${p === "1" ? "" : "s"}</span>
                            <strong>${cur}${Number((settings.planFees && settings.planFees[p]) || 0).toLocaleString("en-IN")}</strong>
                        </div>
                    `).join("")}
                </div>
            </div>
            <div style="background:#171717;border:1px solid #262626;border-radius:12px;padding:14px;">
                <div style="font-size:11px;font-weight:700;color:#23d160;text-transform:uppercase;margin-bottom:8px;">Recent WhatsApp Dispatches</div>
                ${logs.length ? logs.map(l => `
                    <div style="padding:8px 0;border-bottom:1px solid #232323;font-size:11px;display:flex;justify-content:space-between;gap:8px;">
                        <span><strong>${escapeHtml(l.memberName)}</strong> (${escapeHtml(l.type)})</span>
                        <span style="color:#ff5500;">${escapeHtml(l.status)}</span>
                    </div>
                `).join("") : '<p style="font-size:12px;color:#777;">No dispatches yet.</p>'}
            </div>
        `;
    }

    /* ---------------- Members Table & Actions ---------------- */
    function syncMemberFilterButtons() {
        document.querySelectorAll("#memberFilters .filter-pill").forEach(btn => {
            btn.classList.toggle("active", btn.getAttribute("data-filter") === currentMemberFilter);
        });
    }

    function populateBmiMemberSelect() {
        const sel = document.getElementById("bmiMemberSelect");
        if (!sel) return;
        if (isMemberRole()) {
            const me = getLoggedInMemberRecord();
            if (me) {
                sel.innerHTML = `<option value="${escapeHtml(me.id)}">${escapeHtml(me.name)}</option>`;
                sel.value = String(me.id);
            }
            return;
        }
        const prev = sel.value;
        const members = Store.getMembers();
        sel.innerHTML = '<option value="">-- Select Member (Optional) --</option>' +
            members.map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join("");
        if (prev && members.some(m => String(m.id) === String(prev))) {
            sel.value = prev;
        }
    }

    function openManageMemberModal(memberId) {
        const member = Store.getMembers().find(m => String(m.id) === String(memberId));
        if (!member) return;

        const titleEl = document.getElementById("manageMemberTitle");
        const bodyEl = document.getElementById("manageMemberBody");
        if (!bodyEl) return;

        const state = Store.computeMemberState(member);
        const cur = Store.getSettings().currency || "₹";
        if (titleEl) {
            titleEl.innerHTML = `<i class="fa-solid fa-sliders"></i>Manage — ${escapeHtml(member.name)}`;
        }

        const nextPayLabel = member.paymentStatus === "Paid" ? "Mark Fee Pending" : "Mark Fee Paid";
        const pauseLabel = member.paused ? "Resume Membership" : "Pause Membership";

        bodyEl.innerHTML = `
            <div class="manage-summary-strip">
                <div class="manage-summary-item">
                    <span>Phone</span>
                    <strong>${escapeHtml(member.phone)}</strong>
                </div>
                <div class="manage-summary-item">
                    <span>Plan &amp; Fee</span>
                    <strong>${member.plan}M • ${cur}${Number(member.fee).toLocaleString("en-IN")} (${escapeHtml(member.paymentStatus)})</strong>
                </div>
                <div class="manage-summary-item">
                    <span>Status</span>
                    <strong>${state.isExpiringSoon ? `Expiring (${state.daysLeft}d)` : state.status}</strong>
                </div>
            </div>

            <div class="manage-action-group-title">Attendance &amp; Fitness</div>
            <div class="manage-action-grid">
                ${can("checkInMember") ? `<button type="button" class="fz-btn fz-btn-outline" data-manage-act="checkin" data-id="${member.id}"><i class="fa-solid fa-check"></i> Log Check-In (${member.checkIns || 0})</button>` : ""}
                ${can("useBmi") ? `<button type="button" class="fz-btn fz-btn-outline" data-manage-act="bmi" data-id="${member.id}"><i class="fa-solid fa-weight-scale"></i> Calculate / Log BMI</button>` : ""}
            </div>

            ${can("manageFees") ? `
                <div class="manage-action-group-title">Fees &amp; WhatsApp Messages</div>
                <div class="manage-action-grid">
                    <button type="button" class="fz-btn ${member.paymentStatus === "Paid" ? "fz-btn-outline" : "fz-btn-primary"}" data-manage-act="toggle-pay" data-id="${member.id}"><i class="fa-solid fa-indian-rupee-sign"></i> ${nextPayLabel}</button>
                    <button type="button" class="fz-btn fz-btn-outline" data-manage-act="renew" data-id="${member.id}"><i class="fa-solid fa-rotate"></i> Renew Plan (+Receipt)</button>
                    <button type="button" class="fz-btn fz-btn-whatsapp" data-manage-act="wa" data-id="${member.id}"><i class="fa-brands fa-whatsapp"></i> Send Receipt / Reminder</button>
                    <button type="button" class="fz-btn fz-btn-whatsapp" data-manage-act="welcome" data-id="${member.id}"><i class="fa-solid fa-hand-sparkles"></i> Send Welcome Greeting</button>
                </div>
            ` : ""}

            ${can("editMember") || can("deleteMember") ? `
                <div class="manage-action-group-title">Profile &amp; Membership</div>
                <div class="manage-action-grid">
                    ${can("editMember") ? `<button type="button" class="fz-btn fz-btn-outline" data-manage-act="edit" data-id="${member.id}"><i class="fa-solid fa-pen"></i> Edit Member Details</button>` : ""}
                    ${can("editMember") ? `<button type="button" class="fz-btn fz-btn-outline" data-manage-act="pause" data-id="${member.id}"><i class="fa-solid fa-pause"></i> ${pauseLabel}</button>` : ""}
                    ${can("deleteMember") ? `<button type="button" class="fz-btn fz-btn-danger" data-manage-act="delete" data-id="${member.id}" style="grid-column:1 / -1;"><i class="fa-solid fa-trash"></i> Delete Member</button>` : ""}
                </div>
            ` : ""}
        `;

        openModal("memberManageModal");
    }

    function renderMembersTable() {
        const tbody = document.getElementById("memberTable");
        if (!tbody) return;

        const searchEl = document.getElementById("search");
        const query = (searchEl ? searchEl.value : "").trim().toLowerCase();
        const members = Store.getMembers();
        const cur = Store.getSettings().currency || "₹";

        const filtered = members.filter(m => {
            const state = Store.computeMemberState(m);
            if (currentMemberFilter === "active" && state.status !== "Active") return false;
            if (currentMemberFilter === "pending" && m.paymentStatus !== "Pending") return false;
            if (currentMemberFilter === "expiring" && !state.isExpiringSoon) return false;
            if (currentMemberFilter === "expired" && state.status !== "Expired") return false;
            if (currentMemberFilter === "paused" && !m.paused) return false;

            if (query) {
                const hay = `${m.name} ${m.phone} ${m.shift}`.toLowerCase();
                if (!hay.includes(query)) return false;
            }
            return true;
        });

        if (!filtered.length) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#777;padding:26px;">No members match your filter or search.</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered.map(m => {
            const state = Store.computeMemberState(m);
            let statusBadge = `<span class="status-pill active-pill">Active</span>`;
            if (state.status === "Paused") {
                statusBadge = `<span class="status-pill paused-pill">Paused</span>`;
            } else if (state.status === "Expired") {
                statusBadge = `<span class="status-pill expired-pill">Expired</span>`;
            } else if (state.isExpiringSoon) {
                statusBadge = `<span class="status-pill warning-pill">Expiring (${state.daysLeft}d)</span>`;
            }

            const feeCell = can("manageFees")
                ? `<strong>${cur}${Number(m.fee).toLocaleString("en-IN")}</strong>
                   <span class="member-sub" style="color:${m.paymentStatus === "Paid" ? "#23d160" : "#f59e0b"};font-weight:700;">
                       ${escapeHtml(m.paymentStatus)}
                   </span>`
                : `<span style="color:#666;font-size:10px;"><i class="fa-solid fa-lock"></i> Restricted</span>`;

            const daysText = state.status === "Paused"
                ? "Membership paused"
                : state.daysLeft < 0
                    ? `${Math.abs(state.daysLeft)}d overdue`
                    : `${state.daysLeft}d remaining`;

            // Clean, simplified action controls (no clutter!)
            const actionBtns = [];
            if (can("manageFees")) {
                if (m.paymentStatus === "Pending") {
                    actionBtns.push(`<button type="button" class="fz-btn fz-btn-primary fz-btn-sm" data-act="toggle-pay" data-id="${m.id}">Mark Paid</button>`);
                } else {
                    actionBtns.push(`<button type="button" class="fz-btn fz-btn-outline fz-btn-sm" data-act="checkin" data-id="${m.id}"><i class="fa-solid fa-check"></i> Check-In</button>`);
                }
                actionBtns.push(`<button type="button" class="fz-btn fz-btn-whatsapp fz-btn-sm" data-act="wa" data-id="${m.id}" title="Send WhatsApp Message"><i class="fa-brands fa-whatsapp"></i> WA</button>`);
                actionBtns.push(`<button type="button" class="fz-btn fz-btn-outline fz-btn-sm" data-act="manage" data-id="${m.id}"><i class="fa-solid fa-ellipsis"></i> Manage</button>`);
            } else {
                // Coach view: clean 2-button layout
                if (can("checkInMember")) {
                    actionBtns.push(`<button type="button" class="fz-btn fz-btn-outline fz-btn-sm" data-act="checkin" data-id="${m.id}"><i class="fa-solid fa-check"></i> Check-In</button>`);
                }
                if (can("logMemberBmi")) {
                    actionBtns.push(`<button type="button" class="fz-btn fz-btn-primary fz-btn-sm" data-act="bmi" data-id="${m.id}"><i class="fa-solid fa-weight-scale"></i> Log BMI</button>`);
                }
            }

            return `
                <tr>
                    <td>
                        <strong style="color:#fff;">${escapeHtml(m.name)}</strong>
                        <span class="member-sub">${escapeHtml(m.shift || "Morning")} Shift • ${m.checkIns || 0} check-ins${m.latestBmi ? ` • BMI ${m.latestBmi}` : ""}</span>
                    </td>
                    <td>${escapeHtml(m.age)}</td>
                    <td>${escapeHtml(m.phone)}</td>
                    <td>${escapeHtml(m.plan)} Month${Number(m.plan) > 1 ? "s" : ""}</td>
                    <td>${feeCell}</td>
                    <td>
                        <span>${Store.formatDisplayDate(m.joinDate)} → ${Store.formatDisplayDate(m.expiryDate)}</span>
                        <span class="member-sub">${daysText}</span>
                    </td>
                    <td>${statusBadge}</td>
                    <td><div class="action-cluster">${actionBtns.join("")}</div></td>
                </tr>
            `;
        }).join("");
    }

    async function handleMemberAction(act, id) {
        const member = Store.getMembers().find(m => String(m.id) === String(id));
        if (!member) return;

        if (act === "manage") {
            openManageMemberModal(member.id);
            return;
        }

        if (act === "checkin") {
            const today = Store.toISODate(new Date());
            Store.updateMember(member.id, {
                checkIns: (Number(member.checkIns) || 0) + 1,
                lastCheckIn: today
            });
            refreshAll();
            showToast(`Checked in ${member.name}.`, "success");
        } else if (act === "toggle-pay") {
            if (!can("manageFees")) return;
            const nextStatus = member.paymentStatus === "Paid" ? "Pending" : "Paid";
            const updated = Store.updateMember(member.id, {
                paymentStatus: nextStatus,
                lastPaymentDate: nextStatus === "Paid" ? Store.toISODate(new Date()) : member.lastPaymentDate
            });
            refreshAll();
            if (nextStatus === "Paid") {
                const res = await WA.sendFeePaidReceipt(updated);
                renderDispatchLog();
                showWaResultToast(`Marked ${updated.name} Paid`, res);
            } else {
                const res = await WA.sendFeePendingReminder(updated, "Fee Pending Alert");
                renderDispatchLog();
                showWaResultToast(`Marked ${updated.name} Pending`, res);
            }
        } else if (act === "renew") {
            if (!can("manageFees")) return;
            const today = Store.toISODate(new Date());
            const expParsed = Store.parseFlexibleDate(member.expiryDate);
            const baseDate = expParsed && expParsed > new Date() ? member.expiryDate : today;
            const newExpiry = Store.offsetMonthsISO(baseDate, member.plan);
            const updated = Store.updateMember(member.id, {
                expiryDate: newExpiry,
                paymentStatus: "Paid",
                paused: false,
                lastPaymentDate: today
            });
            refreshAll();
            const res = await WA.sendFeePaidReceipt(updated);
            renderDispatchLog();
            showWaResultToast(`Renewed ${updated.name} until ${Store.formatDisplayDate(newExpiry)}`, res);
        } else if (act === "welcome") {
            if (!can("sendWhatsapp")) return;
            const res = await WA.sendNewMemberWelcome(member);
            renderDispatchLog();
            showWaResultToast(`Welcome Greeting prepared for ${member.name}`, res);
        } else if (act === "wa") {
            if (!can("sendWhatsapp")) return;
            const state = Store.computeMemberState(member);
            const res = member.paymentStatus === "Paid" && state.status === "Active" && !state.isExpiringSoon
                ? await WA.sendFeePaidReceipt(member)
                : await WA.sendFeePendingReminder(member);
            renderDispatchLog();
            showWaResultToast(`WhatsApp prepared for ${member.name}`, res);
        } else if (act === "bmi") {
            const sel = document.getElementById("bmiMemberSelect");
            if (sel) sel.value = String(member.id);
            if (member.latestWeight) document.getElementById("weight").value = member.latestWeight;
            if (member.latestHeight) document.getElementById("height").value = member.latestHeight;
            switchView("bmi");
            if (member.latestWeight && member.latestHeight) calculateBMI();
        } else if (act === "pause") {
            if (!can("editMember")) return;
            Store.updateMember(member.id, { paused: !member.paused });
            refreshAll();
            showToast(`${member.name} ${!member.paused ? "paused" : "resumed"}.`, "info");
        } else if (act === "edit") {
            if (!can("editMember")) return;
            document.getElementById("editMemberDocId").value = member.id;
            document.getElementById("editName").value = member.name;
            document.getElementById("editAge").value = member.age;
            document.getElementById("editPhone").value = member.phone;
            document.getElementById("editPlan").value = String(member.plan);
            document.getElementById("editShift").value = member.shift || "Morning";
            document.getElementById("editPaymentStatus").value = member.paymentStatus || "Paid";
            document.getElementById("editFee").value = member.fee;
            document.getElementById("editJoinDate").value = Store.toISODate(Store.parseFlexibleDate(member.joinDate) || new Date());
            openModal("editMemberModal");
        } else if (act === "delete") {
            if (!can("deleteMember")) return;
            Store.deleteMember(member.id);
            refreshAll();
            showToast(`Removed member ${member.name}.`, "info");
        }
    }

    // Expose legacy global deleteMember just in case
    global.deleteMember = function (id) {
        handleMemberAction("delete", id);
    };

    /* ---------------- WhatsApp Dispatch Log ---------------- */
    function renderDispatchLog() {
        const tbody = document.getElementById("dispatchLogTable");
        const badge = document.getElementById("waEngineModeBadge");
        const settings = Store.getSettings();

        if (badge) {
            badge.textContent = settings.waEndpoint
                ? "Mode: API Webhook + Fallback"
                : "Mode: Static wa.me + Clipboard Fallback";
            badge.className = "status-pill " + (settings.waEndpoint ? "active-pill" : "warning-pill");
        }

        if (!tbody) return;
        const logs = Store.getDispatchLog();
        if (!logs.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#777;padding:22px;">No WhatsApp messages dispatched yet.</td></tr>';
            return;
        }

        tbody.innerHTML = logs.map(log => {
            const timeStr = new Date(log.timestamp).toLocaleString("en-IN", {
                day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
            });
            const statusClass = log.status === "Auto-Dispatched" || log.status === "Sent"
                ? "active-pill"
                : "warning-pill";

            return `
                <tr>
                    <td>${escapeHtml(timeStr)}</td>
                    <td><strong>${escapeHtml(log.memberName)}</strong></td>
                    <td>${escapeHtml(log.phone)}</td>
                    <td>${escapeHtml(log.type)}</td>
                    <td><span class="status-pill ${statusClass}">${escapeHtml(log.status)}</span></td>
                    <td>
                        <div class="action-cluster">
                            <button type="button" class="fz-btn fz-btn-outline fz-btn-sm" data-log-preview="${escapeHtml(log.id)}">View</button>
                            ${log.waUrl ? `<a href="${escapeHtml(log.waUrl)}" target="_blank" rel="noopener" class="fz-btn fz-btn-whatsapp fz-btn-sm" data-log-open="${escapeHtml(log.id)}"><i class="fa-brands fa-whatsapp"></i> Open</a>` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    /* ---------------- BMI & Goal Diet/Workout Generator ---------------- */
    function buildFitnessRecommendation(weight, height, age, goalSelection) {
        const hMeter = height / 100;
        const bmi = weight / (hMeter * hMeter);

        let category = "Normal";
        if (bmi < 18.5) category = "Underweight";
        else if (bmi < 25) category = "Normal";
        else if (bmi < 30) category = "Overweight";
        else category = "Obesity";

        let goal = goalSelection;
        if (!goal || goal === "auto") {
            if (bmi < 19) goal = "Lean Muscle Gain";
            else if (bmi >= 25) goal = "Fat Loss";
            else goal = "Body Recomp";
        }

        const safeAge = Number(age) || 26;
        const bmr = (10 * weight) + (6.25 * height) - (5 * safeAge) + 5;
        const maintenanceCalories = Math.round((bmr * 1.45) / 10) * 10;

        let targetCalories = maintenanceCalories;
        let proteinMultiplier = 1.8;
        let workoutSplit = "4-Day Push / Pull / Legs / Core + 8k Daily Steps";

        if (goal === "Fat Loss") {
            targetCalories = Math.max(1400, maintenanceCalories - 450);
            proteinMultiplier = 1.9;
            workoutSplit = "4-Day Upper/Lower Strength + 20m Incline Walk / HIIT";
        } else if (goal === "Lean Muscle Gain") {
            targetCalories = maintenanceCalories + 350;
            proteinMultiplier = 2.0;
            workoutSplit = "5-Day Hypertrophy Split (Push / Pull / Legs / Upper / Lower)";
        } else {
            targetCalories = maintenanceCalories;
            proteinMultiplier = 1.85;
            workoutSplit = "4-Day Compound Strength + Zone-2 Conditioning (2x/wk)";
        }

        const proteinGrams = Math.round(weight * proteinMultiplier);

        return {
            weight,
            height,
            bmi,
            category,
            goal,
            maintenanceCalories,
            targetCalories,
            proteinGrams,
            workoutSplit
        };
    }

    function calculateBMI() {
        const weight = parseFloat(document.getElementById("weight").value);
        const height = parseFloat(document.getElementById("height").value);
        const resultEl = document.getElementById("bmiResult");
        const planCard = document.getElementById("bmiPlanCard");

        if (!weight || !height || weight <= 0 || height <= 0) {
            resultEl.textContent = "Please enter valid weight (kg) and height (cm).";
            if (planCard) planCard.classList.remove("visible");
            lastCalculatedPlan = null;
            return;
        }

        const selectedId = document.getElementById("bmiMemberSelect") ? document.getElementById("bmiMemberSelect").value : "";
        const linkedMember = selectedId ? Store.getMembers().find(m => String(m.id) === String(selectedId)) : null;
        const goalChoice = document.getElementById("bmiGoalSelect") ? document.getElementById("bmiGoalSelect").value : "auto";

        const rec = buildFitnessRecommendation(weight, height, linkedMember ? linkedMember.age : 26, goalChoice);
        lastCalculatedPlan = { ...rec, linkedMember };

        resultEl.textContent = `BMI: ${rec.bmi.toFixed(2)} — ${rec.category} (${rec.goal})`;

        document.getElementById("bmiMaintCal").textContent = `${rec.maintenanceCalories} kcal`;
        document.getElementById("bmiGoalLabel").textContent = `${rec.goal} Target`;
        document.getElementById("bmiGoalCal").textContent = `${rec.targetCalories} kcal`;
        document.getElementById("bmiProtein").textContent = `${rec.proteinGrams}g / day`;
        document.getElementById("bmiWorkoutText").textContent = rec.workoutSplit;

        const customPhoneEl = document.getElementById("bmiCustomPhone");
        if (customPhoneEl) {
            customPhoneEl.style.display = linkedMember ? "none" : "block";
        }

        if (planCard) planCard.classList.add("visible");
    }

    global.calculateBMI = calculateBMI;

    function renderBmiLogs() {
        const container = document.getElementById("bmiLogsList");
        if (!container) return;
        let logs = Store.getBmiLogs();
        if (isMemberRole()) {
            const me = getLoggedInMemberRecord();
            logs = me ? logs.filter(l => l.memberName.toLowerCase() === me.name.toLowerCase()) : [];
        }
        if (!logs.length) {
            container.innerHTML = '<p style="color:#777;font-size:12px;">No BMI logs saved yet. Calculate a BMI and click Save.</p>';
            return;
        }
        container.innerHTML = logs.map(l => `
            <div style="background:#171717;border:1px solid #262626;border-radius:12px;padding:12px;font-size:12px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <strong>${escapeHtml(l.memberName)}</strong>
                    <span style="color:#777;font-size:11px;">${Store.formatDisplayDate(l.date)}</span>
                </div>
                <div style="color:#bbb;font-size:11px;line-height:1.5;">
                    BMI <strong style="color:#fff;">${Number(l.bmi).toFixed(1)}</strong> (${escapeHtml(l.category)}) • ${l.weight}kg / ${l.height}cm<br>
                    Goal: <strong style="color:#ff5500;">${escapeHtml(l.goal)}</strong> • ${l.targetCalories} kcal • ${l.proteinGrams}g Protein
                </div>
            </div>
        `).join("");
    }

    /* ---------------- Equipment & Plates Care ---------------- */
    function syncEquipFilterButtons() {
        document.querySelectorAll("#equipFilters .filter-pill").forEach(btn => {
            btn.classList.toggle("active", btn.getAttribute("data-eq-filter") === currentEquipFilter);
        });
    }

    function renderEquipment() {
        const list = Store.getEquipment();
        const searchVal = (document.getElementById("equipSearch") ? document.getElementById("equipSearch").value : "").trim().toLowerCase();

        let operational = 0;
        let maintenance = 0;
        let overdueOrOut = 0;

        list.forEach(eq => {
            const dueDays = Store.daysFromToday(eq.nextServiceDue);
            if (eq.condition === "Operational") operational++;
            if (eq.condition === "Needs Maintenance") maintenance++;
            if (eq.condition === "Out of Order" || dueDays <= 0) overdueOrOut++;
        });

        document.getElementById("eqTotalCount").textContent = list.length;
        document.getElementById("eqOperationalCount").textContent = operational;
        document.getElementById("eqMaintenanceCount").textContent = maintenance;
        document.getElementById("eqOverdueCount").textContent = overdueOrOut;

        const grid = document.getElementById("equipmentGrid");
        if (!grid) return;

        const filtered = list.filter(eq => {
            const dueDays = Store.daysFromToday(eq.nextServiceDue);
            if (currentEquipFilter === "Machine" && eq.type !== "Machine") return false;
            if (currentEquipFilter === "Plates" && eq.type !== "Plates" && eq.type !== "Free Weights") return false;
            if (currentEquipFilter === "attention" && eq.condition === "Operational" && dueDays > 0) return false;
            if (searchVal) {
                const hay = `${eq.id} ${eq.name} ${eq.type} ${eq.notes}`.toLowerCase();
                if (!hay.includes(searchVal)) return false;
            }
            return true;
        });

        if (!filtered.length) {
            grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#777;padding:28px;">No equipment items match this filter.</div>';
            return;
        }

        const editable = can("manageEquipment");

        grid.innerHTML = filtered.map(eq => {
            const dueDays = Store.daysFromToday(eq.nextServiceDue);
            const isOverdue = dueDays < 0;
            const isOut = eq.condition === "Out of Order";
            const badgeClass = isOut ? "expired-pill" : (eq.condition === "Needs Maintenance" || dueDays <= 0 ? "warning-pill" : "active-pill");

            const dueLabel = isOverdue
                ? `<span style="color:#ff3d3d;font-weight:700;">Overdue ${Math.abs(dueDays)}d</span>`
                : dueDays === 0
                    ? `<span style="color:#f59e0b;font-weight:700;">Due Today</span>`
                    : `${Store.formatDisplayDate(eq.nextServiceDue)} (${dueDays}d)`;

            const prof = Store.EQUIPMENT_PROFILES[eq.profile] || Store.EQUIPMENT_PROFILES.strength;
            const checks = eq.checks || {};
            const totalChecks = prof.items.length;
            const passedChecks = prof.items.filter(([k]) => Boolean(checks[k])).length;
            const pct = Math.round((passedChecks / totalChecks) * 100);
            const barColor = pct === 100 ? "#23d160" : (pct >= 50 ? "#f59e0b" : "#ff3d3d");

            return `
                <div class="equip-card ${isOut ? "out-order" : (isOverdue || eq.condition === "Needs Maintenance" ? "overdue" : "")}">
                    <div class="equip-top">
                        <div>
                            <span style="font-size:10px;font-weight:700;color:#ff5500;letter-spacing:0.5px;">${escapeHtml(prof.label)} • Qty ${eq.quantity}</span>
                            <h3>${escapeHtml(eq.name)}</h3>
                        </div>
                        <span class="status-pill ${badgeClass}">${escapeHtml(eq.condition)}</span>
                    </div>

                    <div class="equip-progress-wrap">
                        <span style="font-weight:700;color:${barColor};">${passedChecks}/${totalChecks} checks OK</span>
                        <div class="equip-progress-bar">
                            <div class="equip-progress-fill" style="width:${pct}%;background:${barColor};"></div>
                        </div>
                        <span>Next: ${dueLabel}</span>
                    </div>

                    <div class="equip-checklist">
                        ${prof.items.map(([k, label]) => {
                            const isChecked = Boolean(checks[k]);
                            return `
                                <label class="equip-check-pill ${isChecked ? "checked" : "unchecked"}">
                                    <input type="checkbox" ${isChecked ? "checked" : ""} ${editable ? "" : "disabled"} data-eq-check="${escapeHtml(eq.id)}" data-check-key="${k}">
                                    ${escapeHtml(label)}
                                </label>
                            `;
                        }).join("")}
                    </div>

                    <div class="equip-notes">Last Checked: <strong style="color:#ccc;">${Store.formatDisplayDate(eq.lastChecked)}</strong>${eq.notes ? ` • ${escapeHtml(eq.notes)}` : ""}</div>

                    <div class="equip-actions">
                        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                            ${editable ? `
                                <select class="equip-select" data-eq-condition="${escapeHtml(eq.id)}">
                                    <option value="Operational" ${eq.condition === "Operational" ? "selected" : ""}>Operational</option>
                                    <option value="Needs Maintenance" ${eq.condition === "Needs Maintenance" ? "selected" : ""}>Needs Maintenance</option>
                                    <option value="Out of Order" ${eq.condition === "Out of Order" ? "selected" : ""}>Out of Order</option>
                                </select>
                                <button type="button" class="fz-btn fz-btn-primary fz-btn-sm" data-eq-checked-today="${escapeHtml(eq.id)}">
                                    <i class="fa-solid fa-check-double"></i> All OK Today
                                </button>
                            ` : '<span style="font-size:11px;color:#666;">Read-only view</span>'}
                        </div>
                        <div style="display:flex;gap:6px;">
                            ${editable ? `<button type="button" class="fz-btn fz-btn-outline fz-btn-sm" data-eq-edit="${escapeHtml(eq.id)}"><i class="fa-solid fa-pen"></i> Edit</button>` : ""}
                            ${can("deleteEquipment") ? `<button type="button" class="fz-btn fz-btn-danger fz-btn-sm" data-eq-del="${escapeHtml(eq.id)}"><i class="fa-solid fa-trash"></i> Del</button>` : ""}
                        </div>
                    </div>
                </div>
            `;
        }).join("");
    }

    /* ---------------- Settings View ---------------- */
    function renderSettings() {
        const memberGrid = document.getElementById("memberSettingsGrid");
        const adminGrid = document.getElementById("settingsAdminGrid");
        const phoneForm = document.getElementById("memberUpdatePhoneForm");
        const staffPersonalForm = document.getElementById("staffPersonalDetailsForm");

        if (isMemberRole() || session.role === "trainer" || session.role === "reception") {
            if (memberGrid) memberGrid.classList.remove("view-hidden");
            if (adminGrid) adminGrid.classList.add("view-hidden");
            if (phoneForm) phoneForm.classList.toggle("view-hidden", !isMemberRole());
            if (staffPersonalForm) staffPersonalForm.classList.toggle("view-hidden", session.role !== "reception");

            const profEl = document.getElementById("memberSettingsProfile");
            if (isMemberRole()) {
                const me = getLoggedInMemberRecord();
                const cur = Store.getSettings().currency || "₹";
                const phoneInput = document.getElementById("memNewPhone");
                if (phoneInput && me) phoneInput.value = Store.extractTenDigits(me.phone);

                if (profEl) {
                    profEl.innerHTML = `
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Full Name</span>
                            <strong>${escapeHtml((me && me.name) || session.name)}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">User ID</span>
                            <strong>@${escapeHtml(session.userId)}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">WhatsApp Mobile</span>
                            <strong style="color:#ff5500;">${escapeHtml((me && me.phone) || session.phone || "—")}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Gym Shift</span>
                            <strong>${escapeHtml((me && me.shift) || "Morning")} Shift</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Current Plan &amp; Fee</span>
                            <strong>${me ? `${me.plan}M • ${formatMemberFeeLabel(me.paymentStatus)} (${cur}${Number(me.fee).toLocaleString("en-IN")})` : "—"}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Access Status</span>
                            <strong style="color:#23d160;">Approved &amp; Active</strong>
                        </div>
                    `;
                }
            } else if (session.role === "reception") {
                // Front-Desk Staff: editable personal details + password ONLY (NO Gym Pricing & NO WhatsApp Engine)
                const userRec = Store.getUsers().find(u => u.userId.toLowerCase() === session.userId.toLowerCase());
                const staffName = (userRec && userRec.name) || session.name;
                const staffPhone = (userRec && userRec.phone) || session.phone || "";
                const nameEl = document.getElementById("staffEditName");
                const phEl = document.getElementById("staffEditPhone");
                if (nameEl) nameEl.value = staffName;
                if (phEl) phEl.value = Store.extractTenDigits(staffPhone);

                if (profEl) {
                    profEl.innerHTML = `
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Staff Name</span>
                            <strong>${escapeHtml(staffName)}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">User ID</span>
                            <strong>@${escapeHtml(session.userId)}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Mobile Number</span>
                            <strong style="color:#ff5500;">${escapeHtml(staffPhone || "Not set")}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Role</span>
                            <strong style="color:#38bdf8;">Front-Desk Staff</strong>
                        </div>
                    `;
                }
            } else {
                // Coach (Trainer): clean account details only — NO Gym Pricing & NO WhatsApp Automation Engine
                if (profEl) {
                    profEl.innerHTML = `
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Coach Name</span>
                            <strong>${escapeHtml(session.name)}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">User ID</span>
                            <strong>@${escapeHtml(session.userId)}</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Role</span>
                            <strong style="color:#23d160;">Trainer / Floor Coach</strong>
                        </div>
                        <div style="background:#171717;border:1px solid #262626;border-radius:10px;padding:12px;">
                            <span style="display:block;font-size:10px;color:#777;text-transform:uppercase;margin-bottom:4px;">Access Scope</span>
                            <strong>BMI, Check-In &amp; Equipment Care</strong>
                        </div>
                    `;
                }
            }
            return;
        }

        if (memberGrid) memberGrid.classList.add("view-hidden");
        if (adminGrid) adminGrid.classList.remove("view-hidden");

        // Hide WhatsApp Automation Engine on Front-Desk Staff page (Admin only)
        const waCard = document.getElementById("settingsCardWhatsapp");
        if (waCard) waCard.classList.toggle("view-hidden", session.role !== "admin");

        const s = Store.getSettings();
        document.getElementById("setGymName").value = s.gymName || "FITZONE Gym";
        document.getElementById("feePlan1").value = (s.planFees && s.planFees["1"]) || 1500;
        document.getElementById("feePlan3").value = (s.planFees && s.planFees["3"]) || 4000;
        document.getElementById("feePlan6").value = (s.planFees && s.planFees["6"]) || 7500;
        document.getElementById("feePlan8").value = (s.planFees && s.planFees["8"]) || 9500;
        document.getElementById("feePlan12").value = (s.planFees && s.planFees["12"]) || 13000;

        document.getElementById("setWaEndpoint").value = s.waEndpoint || "";
        document.getElementById("setWaToken").value = s.waToken || "";
        document.getElementById("setWaCountry").value = s.waCountryCode || "91";
        const autoWelcomeEl = document.getElementById("setAutoWelcome");
        if (autoWelcomeEl) autoWelcomeEl.checked = s.autoDispatchWelcome !== false;
        document.getElementById("setAutoPaid").checked = Boolean(s.autoDispatchPaid);
        document.getElementById("setAutoPending").checked = Boolean(s.autoDispatchPending);

        const meta = Auth.getRoleMeta(session.role);
        document.getElementById("settingsCurrentUser").textContent = `${session.name} (${session.userId})`;
        document.getElementById("settingsCurrentRole").textContent = meta.label;

        const staffEl = document.getElementById("settingsStaffList");
        if (staffEl) {
            if (can("manageStaff")) {
                const users = Store.getUsers();
                staffEl.innerHTML = users.map(u => {
                    const rm = Auth.getRoleMeta(u.role);
                    const approvalTag = u.role === "member" && u.approved === false ? " (Pending)" : "";
                    return `
                        <div class="staff-row">
                            <span><strong>${escapeHtml(u.name)}</strong> <span style="color:#777;">(@${escapeHtml(u.userId)})</span></span>
                            <span class="status-pill ${approvalTag ? "warning-pill" : "active-pill"}">${escapeHtml(rm.label + approvalTag)}</span>
                        </div>
                    `;
                }).join("");
            } else {
                staffEl.innerHTML = '<div class="staff-row"><span style="color:#888;">Staff management &amp; destructive resets require Owner / Admin access.</span></div>';
            }
        }

        // Disable restricted inputs & buttons cleanly for non-admin staff
        const editable = can("editSettings");
        ["pricingSettingsForm", "waSettingsForm"].forEach(formId => {
            const f = document.getElementById(formId);
            if (!f) return;
            f.querySelectorAll("input, select, button").forEach(el => {
                el.disabled = !editable;
            });
        });
        const testBtn = document.getElementById("testWaDispatchBtn");
        if (testBtn) testBtn.classList.toggle("view-hidden", !editable);
        document.getElementById("resetDemoBtn").classList.toggle("view-hidden", !can("resetDemo"));
        document.getElementById("importExcelLabel").classList.toggle("view-hidden", !can("importExcel"));
        document.getElementById("settingsExportExcelBtn").classList.toggle("view-hidden", !can("exportExcel"));
    }

    function refreshAll() {
        renderStats();
        renderNotifications();
        populateBmiMemberSelect();
        renderMembersTable();
        updateAddMemberPreview();
        renderMemberPortalCard();
        renderPendingApprovals();
        if (currentView === "add-member") renderAddMemberSidePreview();
        if (currentView === "bmi") renderBmiLogs();
        if (currentView === "members") renderDispatchLog();
        if (currentView === "equipment") renderEquipment();
    }

    /* ---------------- Event Listeners ---------------- */
    document.addEventListener("DOMContentLoaded", function () {
        applyRoleUI();
        refreshAll();
        switchView(resolveViewFromHash(), true);

        // Sidebar navigation
        document.querySelectorAll(".sidebar a[data-view]").forEach(link => {
            link.addEventListener("click", function (e) {
                e.preventDefault();
                switchView(link.getAttribute("data-view"));
            });
        });

        // Logout
        const logoutBtn = document.getElementById("logoutBtn");
        if (logoutBtn) {
            logoutBtn.addEventListener("click", function (e) {
                e.preventDefault();
                Auth.logout("./welcome.html");
            });
        }

        // Notification Bell toggle
        const notifBell = document.getElementById("notifBell");
        const notifPopover = document.getElementById("notifPopover");
        if (notifBell && notifPopover) {
            notifBell.addEventListener("click", function (e) {
                e.stopPropagation();
                renderNotifications();
                notifPopover.classList.toggle("open");
            });
            document.getElementById("notifCloseBtn").addEventListener("click", function () {
                notifPopover.classList.remove("open");
            });
            document.addEventListener("click", function (e) {
                if (!notifPopover.contains(e.target) && !notifBell.contains(e.target)) {
                    notifPopover.classList.remove("open");
                }
            });
        }

        // Add Member Form listeners
        const planSelect = document.getElementById("plan");
        const feeInput = document.getElementById("fee");
        const paymentSelect = document.getElementById("paymentStatus");

        if (planSelect) {
            planSelect.addEventListener("change", function () {
                feeManuallyEdited = false;
                updateAddMemberPreview();
            });
        }
        if (feeInput) {
            feeInput.addEventListener("input", function () {
                feeManuallyEdited = true;
            });
        }
        if (paymentSelect) {
            paymentSelect.addEventListener("change", updateAddMemberPreview);
        }

        const memberForm = document.getElementById("memberForm");
        if (memberForm) {
            memberForm.addEventListener("submit", async function (e) {
                e.preventDefault();
                if (!can("addMember")) {
                    showToast("Your role cannot add new members.", "error");
                    return;
                }

                const member = Store.addMember({
                    name: document.getElementById("name").value,
                    age: document.getElementById("age").value,
                    phone: document.getElementById("phone").value,
                    plan: document.getElementById("plan").value,
                    shift: document.getElementById("shift").value,
                    paymentStatus: document.getElementById("paymentStatus").value,
                    fee: document.getElementById("fee").value
                });

                memberForm.reset();
                feeManuallyEdited = false;
                refreshAll();

                const settings = Store.getSettings();
                let welcomeRes = null;
                if (settings.autoDispatchWelcome !== false) {
                    welcomeRes = await WA.sendNewMemberWelcome(member);
                }

                if (member.paymentStatus === "Paid" && settings.autoDispatchPaid) {
                    const res = await WA.sendFeePaidReceipt(member);
                    renderDispatchLog();
                    showWaResultToast(`Added ${member.name} • Welcome Greeting & Fee Receipt ready`, res);
                } else if (member.paymentStatus === "Pending" && settings.autoDispatchPending) {
                    const res = await WA.sendFeePendingReminder(member, "Fee Pending Alert");
                    renderDispatchLog();
                    showWaResultToast(`Added ${member.name} • Welcome Greeting & Pending Alert ready`, res);
                } else if (welcomeRes) {
                    renderDispatchLog();
                    showWaResultToast(`Added ${member.name} • Welcome Greeting ready`, welcomeRes);
                } else {
                    showToast(`Added member ${member.name}.`, "success");
                }
            });
        }

        // Members Search & Filter Pills
        const searchEl = document.getElementById("search");
        if (searchEl) {
            searchEl.addEventListener("input", renderMembersTable);
        }

        document.querySelectorAll("#memberFilters .filter-pill").forEach(pill => {
            pill.addEventListener("click", function () {
                currentMemberFilter = pill.getAttribute("data-filter");
                syncMemberFilterButtons();
                renderMembersTable();
            });
        });

        // Table Delegation
        const memberTable = document.getElementById("memberTable");
        if (memberTable) {
            memberTable.addEventListener("click", function (e) {
                const btn = e.target.closest("[data-act]");
                if (!btn) return;
                handleMemberAction(btn.getAttribute("data-act"), btn.getAttribute("data-id"));
            });
        }

        // Manage Member Modal Delegation
        const manageBody = document.getElementById("manageMemberBody");
        if (manageBody) {
            manageBody.addEventListener("click", function (e) {
                const btn = e.target.closest("[data-manage-act]");
                if (!btn) return;
                const act = btn.getAttribute("data-manage-act");
                const id = btn.getAttribute("data-id");
                closeModal("memberManageModal");
                handleMemberAction(act, id);
            });
        }

        // Edit Member Submit
        const editForm = document.getElementById("editMemberForm");
        if (editForm) {
            editForm.addEventListener("submit", async function (e) {
                e.preventDefault();
                const id = document.getElementById("editMemberDocId").value;
                const oldMember = Store.getMembers().find(m => String(m.id) === String(id));
                const joinDate = document.getElementById("editJoinDate").value;
                const plan = parseInt(document.getElementById("editPlan").value, 10) || 1;
                const expiryDate = Store.offsetMonthsISO(joinDate, plan);
                const newPayStatus = document.getElementById("editPaymentStatus").value;

                const updated = Store.updateMember(id, {
                    name: document.getElementById("editName").value.trim(),
                    age: Number(document.getElementById("editAge").value),
                    phone: document.getElementById("editPhone").value.trim(),
                    plan,
                    shift: document.getElementById("editShift").value,
                    paymentStatus: newPayStatus,
                    fee: Number(document.getElementById("editFee").value),
                    joinDate,
                    expiryDate,
                    lastPaymentDate: newPayStatus === "Paid"
                        ? Store.toISODate(new Date())
                        : (oldMember ? oldMember.lastPaymentDate : "")
                });

                closeModal("editMemberModal");
                refreshAll();

                if (oldMember && oldMember.paymentStatus !== "Paid" && newPayStatus === "Paid") {
                    const res = await WA.sendFeePaidReceipt(updated);
                    renderDispatchLog();
                    showWaResultToast(`Updated & Paid Receipt for ${updated.name}`, res);
                } else {
                    showToast(`Updated ${updated.name}.`, "success");
                }
            });
        }

        // Batch Pending / Expiry Reminders
        async function runBatchReminders() {
            if (!can("manageFees")) {
                showToast("Front-Desk or Admin access required.", "error");
                return;
            }
            const res = await WA.dispatchPendingAndExpiringAlerts();
            renderDispatchLog();
            if (!res.count) {
                showToast("No pending, expiring, or expired members need alerts right now.", "success");
            } else {
                showToast(`Dispatched/queued ${res.count} fee & expiry alert(s) to WhatsApp Dispatch Log.`, "success");
            }
        }

        const batchWaBtn = document.getElementById("batchWaBtn");
        if (batchWaBtn) batchWaBtn.addEventListener("click", runBatchReminders);

        const notifRunWaBtn = document.getElementById("notifRunWaBtn");
        if (notifRunWaBtn) {
            notifRunWaBtn.addEventListener("click", function () {
                document.getElementById("notifPopover").classList.remove("open");
                runBatchReminders();
            });
        }

        // Dispatch Log Table Actions
        const dispatchTable = document.getElementById("dispatchLogTable");
        if (dispatchTable) {
            dispatchTable.addEventListener("click", function (e) {
                const previewBtn = e.target.closest("[data-log-preview]");
                if (previewBtn) {
                    const id = previewBtn.getAttribute("data-log-preview");
                    const log = Store.getDispatchLog().find(l => l.id === id);
                    if (log) {
                        document.getElementById("msgPreviewText").textContent = log.message;
                        const link = document.getElementById("msgPreviewWaLink");
                        link.href = log.waUrl || "#";
                        link.style.display = log.waUrl ? "inline-flex" : "none";
                        document.getElementById("msgPreviewCopyBtn").onclick = function () {
                            WA.copyToClipboardSafe(log.message);
                            showToast("Message copied to clipboard.", "success");
                        };
                        openModal("messagePreviewModal");
                    }
                    return;
                }

                const openLink = e.target.closest("[data-log-open]");
                if (openLink) {
                    const id = openLink.getAttribute("data-log-open");
                    Store.updateDispatchStatus(id, "Sent");
                    setTimeout(renderDispatchLog, 100);
                }
            });
        }

        // BMI Member Selector Pre-fill
        const bmiMemberSel = document.getElementById("bmiMemberSelect");
        if (bmiMemberSel) {
            bmiMemberSel.addEventListener("change", function () {
                const m = Store.getMembers().find(x => String(x.id) === String(bmiMemberSel.value));
                if (m) {
                    if (m.latestWeight) document.getElementById("weight").value = m.latestWeight;
                    if (m.latestHeight) document.getElementById("height").value = m.latestHeight;
                }
            });
        }

        // Save BMI Plan Log
        const saveBmiBtn = document.getElementById("saveBmiPlanBtn");
        if (saveBmiBtn) {
            saveBmiBtn.addEventListener("click", function () {
                if (!lastCalculatedPlan) {
                    showToast("Calculate BMI first.", "error");
                    return;
                }
                const m = lastCalculatedPlan.linkedMember;
                Store.addBmiLog({
                    memberRecordId: m ? m.id : null,
                    memberName: m ? m.name : "Walk-in / Guest",
                    weight: lastCalculatedPlan.weight,
                    height: lastCalculatedPlan.height,
                    bmi: Number(lastCalculatedPlan.bmi.toFixed(2)),
                    category: lastCalculatedPlan.category,
                    goal: lastCalculatedPlan.goal,
                    maintenanceCalories: lastCalculatedPlan.maintenanceCalories,
                    targetCalories: lastCalculatedPlan.targetCalories,
                    proteinGrams: lastCalculatedPlan.proteinGrams,
                    workoutSplit: lastCalculatedPlan.workoutSplit
                });
                refreshAll();
                showToast(
                    m ? `Saved BMI & Goal Plan for ${m.name}.` : "Saved BMI & Fitness Log.",
                    "success"
                );
            });
        }

        // Send BMI Plan on WhatsApp (Admin / Staff / Trainer ONLY)
        const sendBmiWaBtn = document.getElementById("sendBmiWaBtn");
        if (sendBmiWaBtn) {
            sendBmiWaBtn.addEventListener("click", async function () {
                if (!can("sendWhatsapp")) {
                    showToast("WhatsApp sharing is available for Gym Staff & Admin only. Use Download instead.", "error");
                    return;
                }
                if (!lastCalculatedPlan) {
                    showToast("Calculate BMI first.", "error");
                    return;
                }
                const m = lastCalculatedPlan.linkedMember;
                const customPhone = document.getElementById("bmiCustomPhone").value.trim();
                const phone = m ? m.phone : Store.formatIndianPhone(customPhone);
                if (!phone) {
                    showToast("Select a member or enter a WhatsApp phone number.", "error");
                    return;
                }
                const target = m || { name: "Guest Member", memberId: "WALK-IN", phone };
                const res = await WA.sendBmiPlanCard(target, lastCalculatedPlan);
                renderDispatchLog();
                showWaResultToast(`BMI Diet & Workout Card for ${target.name}`, res);
            });
        }

        // Download BMI Plan Card as PNG (Gym Members)
        const downloadBmiPlanBtn = document.getElementById("downloadBmiPlanBtn");
        if (downloadBmiPlanBtn) {
            downloadBmiPlanBtn.addEventListener("click", function () {
                if (!lastCalculatedPlan) {
                    showToast("Calculate BMI first.", "error");
                    return;
                }
                const target = lastCalculatedPlan.linkedMember || getLoggedInMemberRecord() || { name: session.name, memberId: session.memberId };
                downloadBmiPlanPNG(target, lastCalculatedPlan);
            });
        }

        // Pending Member Approvals (Admin & Front-Desk Staff)
        const pendingTable = document.getElementById("pendingApprovalsTable");
        if (pendingTable) {
            pendingTable.addEventListener("click", async function (e) {
                if (!can("approveMembers")) return;

                const approveBtn = e.target.closest("[data-approve-req]");
                if (approveBtn) {
                    const reqId = approveBtn.getAttribute("data-approve-req");
                    const result = Store.approvePendingRequest(reqId);
                    if (result && result.member) {
                        refreshAll();
                        const settings = Store.getSettings();
                        if (settings.autoDispatchWelcome !== false) {
                            await WA.sendNewMemberWelcome(result.member);
                        }
                        const waRes = await WA.sendFeePaidReceipt(result.member);
                        renderDispatchLog();
                        showWaResultToast(
                            `Approved ${result.member.name} • Welcome Greeting & Fee Completed Receipt ready`,
                            waRes
                        );
                    }
                    return;
                }

                const rejectBtn = e.target.closest("[data-reject-req]");
                if (rejectBtn) {
                    const reqId = rejectBtn.getAttribute("data-reject-req");
                    const req = Store.rejectPendingRequest(reqId);
                    if (req) {
                        refreshAll();
                        showToast(`Rejected registration request for ${req.name}.`, "info");
                    }
                }
            });
        }

        // Member Settings: Update WhatsApp Phone Number (syncs across Admin, Staff & Coach)
        const memberPhoneForm = document.getElementById("memberUpdatePhoneForm");
        if (memberPhoneForm) {
            memberPhoneForm.addEventListener("submit", function (e) {
                e.preventDefault();
                const me = getLoggedInMemberRecord();
                const newPhone = document.getElementById("memNewPhone").value;
                const res = Auth.updatePhone(
                    session.userId,
                    { id: me ? me.id : null, name: (me && me.name) || session.name, oldPhone: (me && me.phone) || session.phone },
                    newPhone
                );
                const msgEl = document.getElementById("memberPhoneMsg");
                if (!res.ok) {
                    msgEl.textContent = res.error;
                    msgEl.className = "settings-msg err";
                    return;
                }
                session.phone = res.phone;
                renderSettings();
                renderMemberPortalCard();
                msgEl.textContent = `Mobile number updated to ${res.phone} across Member, Staff, Coach & Admin pages.`;
                msgEl.className = "settings-msg show";
                showToast(`Phone updated to ${res.phone}.`, "success");
            });
        }

        // Front-Desk Staff Settings: Edit Personal Details (Name & +91 Mobile)
        const staffPersonalForm = document.getElementById("staffPersonalDetailsForm");
        if (staffPersonalForm) {
            staffPersonalForm.addEventListener("submit", function (e) {
                e.preventDefault();
                const res = Auth.updatePersonalDetails(session.userId, {
                    name: document.getElementById("staffEditName").value,
                    phone: document.getElementById("staffEditPhone").value
                });
                const msgEl = document.getElementById("memberPhoneMsg");
                if (!res.ok) {
                    msgEl.textContent = res.error;
                    msgEl.className = "settings-msg err";
                    return;
                }
                session.name = res.user.name;
                session.phone = res.user.phone;
                applyRoleUI();
                renderSettings();
                msgEl.textContent = "Personal details updated successfully.";
                msgEl.className = "settings-msg show";
                showToast(`Updated profile for ${res.user.name}.`, "success");
            });
        }

        // Member & Coach & Staff Settings: Change Password
        const memberPwdForm = document.getElementById("memberChangePwdForm");
        if (memberPwdForm) {
            memberPwdForm.addEventListener("submit", function (e) {
                e.preventDefault();
                const res = Auth.changePassword(
                    session.userId,
                    document.getElementById("memCurrentPwd").value,
                    document.getElementById("memNewPwd").value
                );
                const msgEl = document.getElementById("memberPwdMsg");
                if (!res.ok) {
                    msgEl.textContent = res.error;
                    msgEl.className = "settings-msg err";
                    return;
                }
                memberPwdForm.reset();
                msgEl.textContent = "Password updated successfully.";
                msgEl.className = "settings-msg show";
                showToast("Your password has been updated.", "success");
            });
        }

        // Equipment Filters & Search
        document.querySelectorAll("#equipFilters .filter-pill").forEach(pill => {
            pill.addEventListener("click", function () {
                currentEquipFilter = pill.getAttribute("data-eq-filter");
                syncEquipFilterButtons();
                renderEquipment();
            });
        });

        const eqSearch = document.getElementById("equipSearch");
        if (eqSearch) eqSearch.addEventListener("input", renderEquipment);

        const openAddEqBtn = document.getElementById("openAddEquipBtn");
        if (openAddEqBtn) {
            openAddEqBtn.addEventListener("click", function () {
                document.getElementById("equipmentModalTitle").innerHTML = '<i class="fa-solid fa-dumbbell"></i>Add Equipment / Plates';
                document.getElementById("eqEditId").value = "";
                document.getElementById("equipmentForm").reset();
                document.getElementById("eqQty").value = 1;
                document.getElementById("eqNextService").value = Store.offsetDaysISO(30);
                openModal("equipmentModal");
            });
        }

        const eqForm = document.getElementById("equipmentForm");
        if (eqForm) {
            eqForm.addEventListener("submit", function (e) {
                e.preventDefault();
                if (!can("manageEquipment")) return;
                const editId = document.getElementById("eqEditId").value;
                const payload = {
                    name: document.getElementById("eqName").value.trim(),
                    type: document.getElementById("eqType").value,
                    profile: document.getElementById("eqProfile") ? document.getElementById("eqProfile").value : undefined,
                    quantity: Number(document.getElementById("eqQty").value) || 1,
                    condition: document.getElementById("eqCondition").value,
                    nextServiceDue: document.getElementById("eqNextService").value,
                    notes: document.getElementById("eqNotes").value.trim()
                };

                if (editId) {
                    Store.updateEquipment(editId, payload);
                    showToast(`Updated ${payload.name}.`, "success");
                } else {
                    Store.addEquipment(payload);
                    showToast(`Added ${payload.name} to Equipment Care.`, "success");
                }
                closeModal("equipmentModal");
                renderEquipment();
                renderNotifications();
            });
        }

        const equipGrid = document.getElementById("equipmentGrid");
        if (equipGrid) {
            equipGrid.addEventListener("change", function (e) {
                if (!can("manageEquipment")) return;
                const condSel = e.target.closest("[data-eq-condition]");
                if (condSel) {
                    const id = condSel.getAttribute("data-eq-condition");
                    Store.updateEquipment(id, { condition: condSel.value });
                    renderEquipment();
                    renderNotifications();
                    showToast(`Equipment condition set to ${condSel.value}.`, "info");
                    return;
                }

                const chk = e.target.closest("[data-eq-check]");
                if (chk) {
                    const id = chk.getAttribute("data-eq-check");
                    const key = chk.getAttribute("data-check-key");
                    const eq = Store.getEquipment().find(item => item.id === id);
                    if (eq) {
                        const checks = { ...(eq.checks || {}), [key]: chk.checked };
                        Store.updateEquipment(id, { checks });
                        renderEquipment();
                    }
                }
            });

            equipGrid.addEventListener("click", function (e) {
                const checkedBtn = e.target.closest("[data-eq-checked-today]");
                if (checkedBtn) {
                    if (!can("manageEquipment")) return;
                    const id = checkedBtn.getAttribute("data-eq-checked-today");
                    const eq = Store.getEquipment().find(item => item.id === id);
                    const today = Store.toISODate(new Date());
                    const nextDue = Store.offsetDaysISO(30);
                    const profileKey = eq ? eq.profile : "strength";
                    Store.updateEquipment(id, {
                        lastChecked: today,
                        nextServiceDue: nextDue,
                        condition: "Operational",
                        checks: Store.buildDefaultChecksForProfile(profileKey, true)
                    });
                    renderEquipment();
                    renderNotifications();
                    showToast(`Marked ${eq ? eq.name : id} all OK today. Next due ${Store.formatDisplayDate(nextDue)}.`, "success");
                    return;
                }

                const editBtn = e.target.closest("[data-eq-edit]");
                if (editBtn) {
                    const id = editBtn.getAttribute("data-eq-edit");
                    const eq = Store.getEquipment().find(item => item.id === id);
                    if (eq) {
                        document.getElementById("equipmentModalTitle").innerHTML = '<i class="fa-solid fa-pen"></i>Edit Equipment / Plates';
                        document.getElementById("eqEditId").value = eq.id;
                        document.getElementById("eqName").value = eq.name;
                        document.getElementById("eqType").value = eq.type;
                        if (document.getElementById("eqProfile")) {
                            document.getElementById("eqProfile").value = eq.profile || Store.inferEquipmentProfile(eq);
                        }
                        document.getElementById("eqQty").value = eq.quantity;
                        document.getElementById("eqCondition").value = eq.condition;
                        document.getElementById("eqNextService").value = Store.toISODate(Store.parseFlexibleDate(eq.nextServiceDue) || new Date());
                        document.getElementById("eqNotes").value = eq.notes || "";
                        openModal("equipmentModal");
                    }
                    return;
                }

                const delBtn = e.target.closest("[data-eq-del]");
                if (delBtn && can("deleteEquipment")) {
                    const id = delBtn.getAttribute("data-eq-del");
                    Store.deleteEquipment(id);
                    renderEquipment();
                    renderNotifications();
                    showToast(`Deleted equipment ${id}.`, "info");
                }
            });
        }

        // Excel Export & Import
        function handleExcelExport() {
            if (!can("exportExcel")) {
                showToast("Export is restricted for your role.", "error");
                return;
            }
            try {
                const fileName = Excel.exportWorkbook();
                showToast(`Downloaded ${fileName} (4 sheets).`, "success");
            } catch (err) {
                showToast(err.message, "error");
            }
        }

        const exportBtn = document.getElementById("exportExcelBtn");
        if (exportBtn) exportBtn.addEventListener("click", handleExcelExport);

        const settingsExportBtn = document.getElementById("settingsExportExcelBtn");
        if (settingsExportBtn) settingsExportBtn.addEventListener("click", handleExcelExport);

        const importExcelInput = document.getElementById("importExcelInput");
        if (importExcelInput) {
            importExcelInput.addEventListener("change", async function (e) {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                const msgEl = document.getElementById("excelSettingsMsg");
                try {
                    const summary = await Excel.importWorkbook(file);
                    refreshAll();
                    const text = `Restored ${summary.members} members, ${summary.bmiLogs} BMI logs, ${summary.equipment} equipment items.`;
                    if (msgEl) {
                        msgEl.textContent = text;
                        msgEl.className = "settings-msg show";
                    }
                    showToast(text, "success");
                } catch (err) {
                    if (msgEl) {
                        msgEl.textContent = err.message;
                        msgEl.className = "settings-msg err";
                    }
                    showToast(err.message, "error");
                } finally {
                    importExcelInput.value = "";
                }
            });
        }

        // Settings Forms
        const pricingForm = document.getElementById("pricingSettingsForm");
        if (pricingForm) {
            pricingForm.addEventListener("submit", function (e) {
                e.preventDefault();
                if (!can("editSettings")) return;
                Store.saveSettings({
                    gymName: document.getElementById("setGymName").value.trim() || "FITZONE Gym",
                    planFees: {
                        "1": Number(document.getElementById("feePlan1").value) || 1500,
                        "3": Number(document.getElementById("feePlan3").value) || 4000,
                        "6": Number(document.getElementById("feePlan6").value) || 7500,
                        "8": Number(document.getElementById("feePlan8").value) || 9500,
                        "12": Number(document.getElementById("feePlan12").value) || 13000
                    }
                });
                feeManuallyEdited = false;
                updateAddMemberPreview();
                const msg = document.getElementById("pricingMsg");
                msg.textContent = "Gym & plan pricing saved.";
                msg.className = "settings-msg show";
                showToast("Gym & plan pricing updated.", "success");
            });
        }

        const waSettingsForm = document.getElementById("waSettingsForm");
        if (waSettingsForm) {
            waSettingsForm.addEventListener("submit", function (e) {
                e.preventDefault();
                if (!can("editSettings")) return;
                Store.saveSettings({
                    waEndpoint: document.getElementById("setWaEndpoint").value.trim(),
                    waToken: document.getElementById("setWaToken").value.trim(),
                    waCountryCode: document.getElementById("setWaCountry").value.trim() || "91",
                    autoDispatchWelcome: document.getElementById("setAutoWelcome") ? document.getElementById("setAutoWelcome").checked : true,
                    autoDispatchPaid: document.getElementById("setAutoPaid").checked,
                    autoDispatchPending: document.getElementById("setAutoPending").checked
                });
                renderDispatchLog();
                const msg = document.getElementById("waSettingsMsg");
                msg.textContent = "WhatsApp automation settings saved.";
                msg.className = "settings-msg show";
                showToast("WhatsApp settings saved.", "success");
            });
        }

        const testWaBtn = document.getElementById("testWaDispatchBtn");
        if (testWaBtn) {
            testWaBtn.addEventListener("click", async function () {
                const sample = Store.getMembers()[0] || {
                    name: "Test Member",
                    phone: "+919811223344",
                    plan: 3,
                    shift: "Morning",
                    fee: 4000,
                    joinDate: Store.toISODate(new Date()),
                    expiryDate: Store.offsetMonthsISO(Store.toISODate(new Date()), 3)
                };
                const res = await WA.sendNewMemberWelcome(sample);
                renderDispatchLog();
                showWaResultToast("Test WhatsApp Dispatch", res);
            });
        }

        const resetDemoBtn = document.getElementById("resetDemoBtn");
        if (resetDemoBtn) {
            resetDemoBtn.addEventListener("click", function () {
                if (!can("resetDemo")) return;
                Store.resetDemoData();
                refreshAll();
                renderSettings();
                const msg = document.getElementById("accountSettingsMsg");
                msg.textContent = "Starter demo data restored cleanly.";
                msg.className = "settings-msg show";
                showToast("Starter demo data restored.", "success");
            });
        }

        // Modal Close Handlers
        document.querySelectorAll("[data-close-modal]").forEach(btn => {
            btn.addEventListener("click", function () {
                closeModal(btn.getAttribute("data-close-modal"));
            });
        });

        document.querySelectorAll(".fz-modal-backdrop").forEach(backdrop => {
            backdrop.addEventListener("click", function (e) {
                if (e.target === backdrop) backdrop.classList.remove("open");
            });
        });
    });
})(window);
