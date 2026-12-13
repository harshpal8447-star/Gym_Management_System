/**
 * FITZONE Gym Management System — Automated WhatsApp Fee & Fitness Engine
 */
(function (global) {
    "use strict";

    function normalizePhone(phone, countryCode) {
        const raw = String(phone || "").replace(/\D/g, "");
        const cc = String(countryCode || "91").replace(/\D/g, "") || "91";
        if (!raw) return "";
        if (raw.length === 10) return `${cc}${raw}`;
        if (raw.length === 11 && raw.startsWith("0")) return `${cc}${raw.slice(1)}`;
        return raw;
    }

    function buildWaLink(phone, message, countryCode) {
        const normalized = normalizePhone(phone, countryCode);
        const text = encodeURIComponent(message || "");
        return normalized ? `https://wa.me/${normalized}?text=${text}` : "";
    }

    async function copyToClipboardSafe(text) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (err) {
            // Fallback below if clipboard permission denied
        }
        return false;
    }

    function formatNewMemberWelcome(member) {
        const S = global.FitZoneStore;
        const settings = S.getSettings();
        return [
            `*WELCOME TO ${String(settings.gymName || "FITZONE Gym").toUpperCase()}!*`,
            `--------------------------------`,
            `Hi *${member.name}*, we are thrilled to have you join the FITZONE family!`,
            `Membership Plan: *${member.plan} Month${Number(member.plan) > 1 ? "s" : ""}* (${member.shift || "Morning"} Shift)`,
            `Start Date: ${S.formatDisplayDate(member.joinDate)}`,
            `Valid Until: *${S.formatDisplayDate(member.expiryDate)}*`,
            `--------------------------------`,
            `First-day tip: Bring a towel, water bottle, and meet our floor coach for a quick BMI & workout plan setup.`,
            `Let's crush your fitness goals together! — Team FITZONE`
        ].join("\n");
    }

    function formatFeePaidReceipt(member) {
        const S = global.FitZoneStore;
        const settings = S.getSettings();
        const cur = settings.currency || "₹";
        return [
            `*${settings.gymName || "FITZONE Gym"} — DIGITAL FEE RECEIPT*`,
            `--------------------------------`,
            `Member Name: *${member.name}*`,
            `Phone: ${member.phone}`,
            `Plan: *${member.plan} Month${Number(member.plan) > 1 ? "s" : ""}* (${member.shift || "Morning"} Shift)`,
            `Amount Paid: *${cur}${Number(member.fee).toLocaleString("en-IN")}*`,
            `Start Date: ${S.formatDisplayDate(member.joinDate)}`,
            `Expiry Date: *${S.formatDisplayDate(member.expiryDate)}*`,
            `Payment Status: *COMPLETED / PAID*`,
            `--------------------------------`,
            `Thank you for training with FITZONE! Stay Strong, Stay Consistent.`
        ].join("\n");
    }

    function formatFeePendingReminder(member, kind) {
        const S = global.FitZoneStore;
        const settings = S.getSettings();
        const cur = settings.currency || "₹";
        const state = S.computeMemberState(member);
        const reason = kind || (
            state.status === "Expired"
                ? "Membership Expired"
                : state.isExpiringSoon
                    ? "Membership Expiring Soon"
                    : "Pending Fee Reminder"
        );

        let headline = `Your membership fee of *${cur}${Number(member.fee).toLocaleString("en-IN")}* is currently *PENDING*.`;
        if (state.status === "Expired") {
            headline = `Your *${member.plan}-Month* membership expired on *${S.formatDisplayDate(member.expiryDate)}*.`;
        } else if (state.isExpiringSoon) {
            headline = `Your *${member.plan}-Month* membership expires in *${state.daysLeft} day(s)* on *${S.formatDisplayDate(member.expiryDate)}*.`;
        }

        return [
            `*${settings.gymName || "FITZONE Gym"} — ${reason.toUpperCase()}*`,
            `Hi *${member.name}*,`,
            headline,
            `Plan: ${member.plan} Month${Number(member.plan) > 1 ? "s" : ""} | Fee: *${cur}${Number(member.fee).toLocaleString("en-IN")}*`,
            `Payment Status: *${member.paymentStatus}*`,
            `Please clear your dues / renew at the front desk to continue uninterrupted workouts.`,
            `— Team FITZONE`
        ].join("\n");
    }

    function formatBmiWorkoutCard(target, plan) {
        const settings = global.FitZoneStore.getSettings();
        const name = target && target.name ? target.name : "Member";
        return [
            `*${settings.gymName || "FITZONE Gym"} — PERSONAL DIET & WORKOUT CARD*`,
            `Member: *${name}*`,
            `--------------------------------`,
            `Weight: *${plan.weight} kg* | Height: *${plan.height} cm*`,
            `BMI: *${plan.bmi.toFixed(2)}* (${plan.category})`,
            `Primary Goal: *${plan.goal}*`,
            `Maintenance Calories: ~${plan.maintenanceCalories} kcal/day`,
            `Goal Calories Target: *${plan.targetCalories} kcal/day*`,
            `Daily Protein Target: *${plan.proteinGrams}g / day*`,
            `--------------------------------`,
            `*Starter Workout Split:*`,
            `${plan.workoutSplit}`,
            `Hydration: 3.5–4L water daily | Sleep: 7–8 hrs`,
            `— FITZONE Coaching Team`
        ].join("\n");
    }

    async function dispatch(payload) {
        const S = global.FitZoneStore;
        const settings = S.getSettings();
        const normalizedPhone = normalizePhone(payload.phone, settings.waCountryCode);
        const waUrl = buildWaLink(payload.phone, payload.message, settings.waCountryCode);
        const endpoint = String(settings.waEndpoint || "").trim();

        let status = "Fallback Ready";
        let viaApi = false;
        let copied = false;

        if (endpoint && !payload.forceStaticOnly) {
            try {
                const headers = { "Content-Type": "application/json" };
                if (settings.waToken) {
                    headers["Authorization"] = `Bearer ${settings.waToken.trim()}`;
                }
                const response = await fetch(endpoint, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        to: normalizedPhone,
                        memberId: payload.memberId || "",
                        memberName: payload.memberName || "",
                        type: payload.type || "Notification",
                        message: payload.message || "",
                        timestamp: new Date().toISOString()
                    })
                });
                if (response.ok) {
                    status = "Auto-Dispatched";
                    viaApi = true;
                } else {
                    copied = await copyToClipboardSafe(payload.message);
                }
            } catch (err) {
                copied = await copyToClipboardSafe(payload.message);
            }
        } else {
            copied = await copyToClipboardSafe(payload.message);
        }

        const logEntry = S.addDispatchLog({
            memberId: payload.memberId || "—",
            memberName: payload.memberName || "Member",
            phone: normalizedPhone || payload.phone,
            type: payload.type || "Notification",
            status,
            message: payload.message,
            waUrl
        });

        return {
            ok: true,
            status,
            viaApi,
            copied,
            waUrl,
            logEntry
        };
    }

    async function sendNewMemberWelcome(member) {
        const message = formatNewMemberWelcome(member);
        return dispatch({
            memberName: member.name,
            phone: member.phone,
            type: "New Member Greeting",
            message
        });
    }

    async function sendFeePaidReceipt(member) {
        const message = formatFeePaidReceipt(member);
        return dispatch({
            memberName: member.name,
            phone: member.phone,
            type: "Fee Paid Receipt",
            message
        });
    }

    async function sendFeePendingReminder(member, kind) {
        const S = global.FitZoneStore;
        const state = S.computeMemberState(member);
        const alertType = kind || (
            state.status === "Expired"
                ? "Expiry Reminder"
                : state.isExpiringSoon
                    ? "Expiring Soon Alert"
                    : "Fee Pending Alert"
        );
        const message = formatFeePendingReminder(member, alertType);
        return dispatch({
            memberName: member.name,
            phone: member.phone,
            type: alertType,
            message
        });
    }

    async function sendBmiPlanCard(target, plan) {
        const message = formatBmiWorkoutCard(target, plan);
        return dispatch({
            memberName: (target && target.name) || "Guest Member",
            phone: (target && target.phone) || "",
            type: "BMI Diet & Workout",
            message
        });
    }

    function getDueMembersForReminders() {
        const S = global.FitZoneStore;
        return S.getMembers().filter(m => {
            if (m.paused) return false;
            const state = S.computeMemberState(m);
            return m.paymentStatus === "Pending" || state.status === "Expired" || state.isExpiringSoon;
        });
    }

    async function dispatchPendingAndExpiringAlerts() {
        const due = getDueMembersForReminders();
        const results = [];
        for (const member of due) {
            const res = await sendFeePendingReminder(member);
            results.push({ member, res });
        }
        return { count: results.length, results };
    }

    global.FitZoneWhatsApp = {
        normalizePhone,
        buildWaLink,
        copyToClipboardSafe,
        formatNewMemberWelcome,
        formatFeePaidReceipt,
        formatFeePendingReminder,
        formatBmiWorkoutCard,
        dispatch,
        sendNewMemberWelcome,
        sendFeePaidReceipt,
        sendFeePendingReminder,
        sendBmiPlanCard,
        getDueMembersForReminders,
        dispatchPendingAndExpiringAlerts
    };
})(window);
