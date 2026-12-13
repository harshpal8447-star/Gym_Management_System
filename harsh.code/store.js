/**
 * FITZONE Gym Management System — Central Data Store (localStorage)
 */
(function (global) {
    "use strict";

    const KEYS = {
        INITIALIZED: "fitzone_initialized_v1",
        MEMBERS: "fitzone_members_v1",
        BMI_LOGS: "fitzone_bmi_logs_v1",
        EQUIPMENT: "fitzone_equipment_v1",
        DISPATCH_LOG: "fitzone_dispatch_log_v1",
        SETTINGS: "fitzone_settings_v1",
        USERS: "fitzone_users_v1",
        PENDING_REQUESTS: "fitzone_pending_requests_v1"
    };

    function pad2(n) {
        return String(n).padStart(2, "0");
    }

    function extractTenDigits(raw) {
        const digits = String(raw || "").replace(/\D/g, "");
        if (digits.length === 10) return digits;
        if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
        if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
        if (digits.length > 10) return digits.slice(-10);
        return digits;
    }

    function formatIndianPhone(raw) {
        const ten = extractTenDigits(raw);
        if (ten.length === 10) return `+91${ten}`;
        const trimmed = String(raw || "").trim();
        return trimmed ? (trimmed.startsWith("+91") ? trimmed : `+91${ten}`) : "";
    }

    function toISODate(date) {
        const d = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(d.getTime())) return toISODate(new Date());
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    }

    function offsetDaysISO(offsetDays) {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + offsetDays);
        return toISODate(d);
    }

    function offsetMonthsISO(baseISO, months) {
        const d = parseFlexibleDate(baseISO) || new Date();
        const targetMonth = d.getMonth() + Number(months || 0);
        const day = d.getDate();
        const res = new Date(d.getFullYear(), targetMonth, 1, 12, 0, 0);
        const lastDay = new Date(res.getFullYear(), res.getMonth() + 1, 0).getDate();
        res.setDate(Math.min(day, lastDay));
        return toISODate(res);
    }

    function parseFlexibleDate(str) {
        if (!str) return null;
        if (str instanceof Date) return Number.isNaN(str.getTime()) ? null : str;
        const s = String(str).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
            const [y, m, d] = s.slice(0, 10).split("-").map(Number);
            return new Date(y, m - 1, d, 12, 0, 0);
        }
        if (/^\d{2}-\d{2}-\d{4}$/.test(s)) {
            const [d, m, y] = s.split("-").map(Number);
            return new Date(y, m - 1, d, 12, 0, 0);
        }
        const parsed = new Date(s);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    function formatDisplayDate(str) {
        const d = parseFlexibleDate(str);
        if (!d) return str || "—";
        return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
    }

    function daysFromToday(dateStr) {
        const d = parseFlexibleDate(dateStr);
        if (!d) return 0;
        const today = new Date();
        today.setHours(12, 0, 0, 0);
        d.setHours(12, 0, 0, 0);
        return Math.round((d.getTime() - today.getTime()) / 86400000);
    }

    function computeMemberState(member) {
        if (member.paused) {
            return {
                status: "Paused",
                daysLeft: daysFromToday(member.expiryDate),
                isExpiringSoon: false
            };
        }
        const daysLeft = daysFromToday(member.expiryDate);
        if (daysLeft < 0) {
            return { status: "Expired", daysLeft, isExpiringSoon: false };
        }
        return {
            status: "Active",
            daysLeft,
            isExpiringSoon: daysLeft <= 7
        };
    }

    const EQUIPMENT_PROFILES = {
        cardio: {
            label: "Cardio / Treadmill",
            items: [
                ["belt", "Running Belt"],
                ["motor", "Motor & Incline"],
                ["estop", "Emergency Stop"],
                ["lube", "Deck Lubrication"]
            ]
        },
        cable: {
            label: "Cable & Pulley Machine",
            items: [
                ["cable", "Steel Cables"],
                ["pulley", "Pulley Wheels"],
                ["rods", "Guide Rods"],
                ["pin", "Weight Stack Pin"]
            ]
        },
        strength: {
            label: "Strength / Plate-Loaded",
            items: [
                ["rails", "Rails & Bearings"],
                ["safety", "Safety Catches"],
                ["bolts", "Frame Bolts"],
                ["padding", "Seat Padding"]
            ]
        },
        bench: {
            label: "Benches & Racks",
            items: [
                ["jcups", "J-Cups & Hooks"],
                ["bolts", "Frame Bolts"],
                ["padding", "Bench Upholstery"],
                ["feet", "Rubber Stability Feet"]
            ]
        },
        plates: {
            label: "Olympic Plates",
            items: [
                ["rubber", "Rubber Coating"],
                ["ring", "Center Steel Ring"],
                ["pairs", "Matched Pairs"],
                ["racked", "Stacked on Tree"]
            ]
        },
        freeweights: {
            label: "Dumbbells & Free Weights",
            items: [
                ["hexbolts", "Hex Bolts Tight"],
                ["grips", "Knurling & Grips"],
                ["collars", "Lock Collars OK"],
                ["rack", "Rack Organized"]
            ]
        }
    };

    function inferEquipmentProfile(item) {
        if (item && item.profile && EQUIPMENT_PROFILES[item.profile]) return item.profile;
        const name = String((item && item.name) || "").toLowerCase();
        const type = String((item && item.type) || "").toLowerCase();
        if (name.includes("treadmill") || name.includes("bike") || name.includes("elliptical") || name.includes("rower")) return "cardio";
        if (name.includes("cable") || name.includes("pulldown") || name.includes("pulley") || name.includes("row")) return "cable";
        if (name.includes("bench") || name.includes("squat rack") || name.includes("power rack")) return "bench";
        if (name.includes("smith") || name.includes("leg press") || name.includes("hack") || name.includes("pec")) return "strength";
        if (type === "plates" || (name.includes("plate") && !name.includes("dumbbell"))) return "plates";
        if (type === "free weights" || name.includes("dumbbell") || name.includes("kettlebell") || name.includes("barbell")) return "freeweights";
        return "strength";
    }

    function buildDefaultChecksForProfile(profileKey, allTrue) {
        const prof = EQUIPMENT_PROFILES[profileKey] || EQUIPMENT_PROFILES.strength;
        const out = {};
        prof.items.forEach(([k]) => {
            out[k] = allTrue !== false;
        });
        return out;
    }

    function normalizeEquipmentItem(eq) {
        const profile = inferEquipmentProfile(eq);
        const prof = EQUIPMENT_PROFILES[profile];
        const rawChecks = eq.checks || {};
        const validKeys = prof.items.map(([k]) => k);
        const hasProfileKeys = validKeys.every(k => Object.prototype.hasOwnProperty.call(rawChecks, k));
        let checks = {};
        if (hasProfileKeys) {
            validKeys.forEach(k => { checks[k] = Boolean(rawChecks[k]); });
        } else {
            const isBroken = eq.condition === "Out of Order" || eq.condition === "Needs Maintenance";
            validKeys.forEach((k, idx) => {
                checks[k] = isBroken && idx === 0 ? false : true;
            });
        }
        return { ...eq, profile, checks };
    }

    function getDefaultSettings() {
        return {
            gymName: "FITZONE Gym",
            currency: "₹",
            planFees: {
                "1": 1500,
                "3": 4000,
                "6": 7500,
                "8": 9500,
                "12": 13000
            },
            waMode: "auto",
            waEndpoint: "",
            waToken: "",
            waCountryCode: "91",
            autoDispatchWelcome: true,
            autoDispatchPaid: true,
            autoDispatchPending: true
        };
    }

    function buildStarterUsers() {
        return [
            {
                userId: "Harsh",
                name: "Harsh (Owner)",
                password: btoa("121205"),
                role: "admin",
                phone: "+919876543210",
                approved: true,
                createdAt: offsetDaysISO(-180)
            },
            {
                userId: "admin",
                name: "Admin Manager",
                password: btoa("admin123"),
                role: "admin",
                phone: "+919876500001",
                approved: true,
                createdAt: offsetDaysISO(-180)
            },
            {
                userId: "reception",
                name: "Priya (Front Desk)",
                password: btoa("desk123"),
                role: "reception",
                phone: "+919876500002",
                approved: true,
                createdAt: offsetDaysISO(-120)
            },
            {
                userId: "trainer",
                name: "Vikram (Coach)",
                password: btoa("coach123"),
                role: "trainer",
                phone: "+919876500003",
                approved: true,
                createdAt: offsetDaysISO(-90)
            },
            {
                userId: "member",
                name: "Aarav Sharma",
                password: btoa("member123"),
                role: "member",
                phone: "+919811223344",
                memberId: "FZ-101",
                approved: true,
                createdAt: offsetDaysISO(-60)
            }
        ];
    }

    function buildStarterMembers() {
        const records = [
            {
                memberId: "FZ-101",
                name: "Aarav Sharma",
                age: 26,
                phone: "9811223344",
                plan: 12,
                shift: "Morning",
                fee: 13000,
                paymentStatus: "Paid",
                joinOffset: -210,
                paused: false,
                checkIns: 84,
                lastCheckIn: offsetDaysISO(0),
                latestBmi: 23.4,
                latestWeight: 74,
                latestHeight: 178,
                goal: "Lean Muscle Gain",
                lastPaymentDate: offsetDaysISO(-210)
            },
            {
                memberId: "FZ-102",
                name: "Neha Verma",
                age: 24,
                phone: "9822334455",
                plan: 6,
                shift: "Morning",
                fee: 7500,
                paymentStatus: "Paid",
                joinOffset: -120,
                paused: false,
                checkIns: 52,
                lastCheckIn: offsetDaysISO(-1),
                latestBmi: 22.1,
                latestWeight: 59,
                latestHeight: 163,
                goal: "Body Recomp",
                lastPaymentDate: offsetDaysISO(-120)
            },
            {
                memberId: "FZ-103",
                name: "Rohan Malhotra",
                age: 31,
                phone: "9833445566",
                plan: 3,
                shift: "Evening",
                fee: 4000,
                paymentStatus: "Pending",
                joinOffset: -18,
                paused: false,
                checkIns: 11,
                lastCheckIn: offsetDaysISO(-2),
                latestBmi: 27.8,
                latestWeight: 88,
                latestHeight: 178,
                goal: "Fat Loss",
                lastPaymentDate: ""
            },
            {
                memberId: "FZ-104",
                name: "Ananya Iyer",
                age: 28,
                phone: "9844556677",
                plan: 6,
                shift: "Morning",
                fee: 7500,
                paymentStatus: "Paid",
                joinOffset: -176,
                paused: false,
                checkIns: 76,
                lastCheckIn: offsetDaysISO(0),
                latestBmi: 21.5,
                latestWeight: 56,
                latestHeight: 161,
                goal: "Body Recomp",
                lastPaymentDate: offsetDaysISO(-176)
            },
            {
                memberId: "FZ-105",
                name: "Kabir Singhania",
                age: 34,
                phone: "9855667788",
                plan: 3,
                shift: "Evening",
                fee: 4000,
                paymentStatus: "Pending",
                joinOffset: -87,
                paused: false,
                checkIns: 39,
                lastCheckIn: offsetDaysISO(-3),
                latestBmi: 30.6,
                latestWeight: 96,
                latestHeight: 177,
                goal: "Fat Loss",
                lastPaymentDate: offsetDaysISO(-87)
            },
            {
                memberId: "FZ-106",
                name: "Meera Nair",
                age: 22,
                phone: "9866778899",
                plan: 1,
                shift: "Morning",
                fee: 1500,
                paymentStatus: "Pending",
                joinOffset: -42,
                paused: false,
                checkIns: 14,
                lastCheckIn: offsetDaysISO(-14),
                latestBmi: 18.1,
                latestWeight: 48,
                latestHeight: 163,
                goal: "Lean Muscle Gain",
                lastPaymentDate: offsetDaysISO(-42)
            },
            {
                memberId: "FZ-107",
                name: "Siddharth Rao",
                age: 29,
                phone: "9877889900",
                plan: 3,
                shift: "Evening",
                fee: 4000,
                paymentStatus: "Paid",
                joinOffset: -115,
                paused: false,
                checkIns: 44,
                lastCheckIn: offsetDaysISO(-26),
                latestBmi: 25.4,
                latestWeight: 81,
                latestHeight: 179,
                goal: "Fat Loss",
                lastPaymentDate: offsetDaysISO(-115)
            },
            {
                memberId: "FZ-108",
                name: "Devika Kapoor",
                age: 27,
                phone: "9888990011",
                plan: 6,
                shift: "Morning",
                fee: 7500,
                paymentStatus: "Paid",
                joinOffset: -65,
                paused: true,
                checkIns: 28,
                lastCheckIn: offsetDaysISO(-10),
                latestBmi: 23.0,
                latestWeight: 61,
                latestHeight: 163,
                goal: "Body Recomp",
                lastPaymentDate: offsetDaysISO(-65)
            },
            {
                memberId: "FZ-109",
                name: "Arjun Deshmukh",
                age: 25,
                phone: "9899001122",
                plan: 3,
                shift: "Morning",
                fee: 4000,
                paymentStatus: "Paid",
                joinOffset: -45,
                paused: false,
                checkIns: 29,
                lastCheckIn: offsetDaysISO(0),
                latestBmi: 24.2,
                latestWeight: 76,
                latestHeight: 177,
                goal: "Lean Muscle Gain",
                lastPaymentDate: offsetDaysISO(-45)
            },
            {
                memberId: "FZ-110",
                name: "Tanya Joshi",
                age: 30,
                phone: "9810203040",
                plan: 1,
                shift: "Evening",
                fee: 1500,
                paymentStatus: "Paid",
                joinOffset: -5,
                paused: false,
                checkIns: 4,
                lastCheckIn: offsetDaysISO(-1),
                latestBmi: 26.2,
                latestWeight: 69,
                latestHeight: 162,
                goal: "Fat Loss",
                lastPaymentDate: offsetDaysISO(-5)
            }
        ];

        return records.map((r, idx) => {
            const joinDate = offsetDaysISO(r.joinOffset);
            const expiryDate = offsetMonthsISO(joinDate, r.plan);
            return {
                id: 1700000000000 + idx + 1,
                memberId: r.memberId,
                name: r.name,
                age: r.age,
                phone: formatIndianPhone(r.phone),
                plan: r.plan,
                shift: r.shift,
                fee: r.fee,
                paymentStatus: r.paymentStatus,
                joinDate,
                expiryDate,
                paused: r.paused,
                checkIns: r.checkIns,
                lastCheckIn: r.lastCheckIn,
                latestBmi: r.latestBmi,
                latestWeight: r.latestWeight,
                latestHeight: r.latestHeight,
                goal: r.goal,
                lastPaymentDate: r.lastPaymentDate
            };
        });
    }

    function buildStarterBmiLogs() {
        return [
            {
                id: "BMI-1",
                memberId: "FZ-101",
                memberName: "Aarav Sharma",
                weight: 74,
                height: 178,
                bmi: 23.4,
                category: "Normal",
                goal: "Lean Muscle Gain",
                maintenanceCalories: 2480,
                targetCalories: 2830,
                proteinGrams: 148,
                workoutSplit: "5-Day Hypertrophy (Push / Pull / Legs / Upper / Lower)",
                date: offsetDaysISO(-14)
            },
            {
                id: "BMI-2",
                memberId: "FZ-103",
                memberName: "Rohan Malhotra",
                weight: 88,
                height: 178,
                bmi: 27.8,
                category: "Overweight",
                goal: "Fat Loss",
                maintenanceCalories: 2680,
                targetCalories: 2230,
                proteinGrams: 165,
                workoutSplit: "4-Day Upper/Lower + 20m Incline Cardio",
                date: offsetDaysISO(-10)
            },
            {
                id: "BMI-3",
                memberId: "FZ-105",
                memberName: "Kabir Singhania",
                weight: 96,
                height: 177,
                bmi: 30.6,
                category: "Obesity",
                goal: "Fat Loss",
                maintenanceCalories: 2780,
                targetCalories: 2280,
                proteinGrams: 173,
                workoutSplit: "4-Day Full Body Metabolic + Low-Impact Walking",
                date: offsetDaysISO(-6)
            },
            {
                id: "BMI-4",
                memberId: "FZ-102",
                memberName: "Neha Verma",
                weight: 59,
                height: 163,
                bmi: 22.1,
                category: "Normal",
                goal: "Body Recomp",
                maintenanceCalories: 2090,
                targetCalories: 2090,
                proteinGrams: 112,
                workoutSplit: "4-Day Push/Pull/Legs/Core",
                date: offsetDaysISO(-3)
            },
            {
                id: "BMI-5",
                memberId: "FZ-106",
                memberName: "Meera Nair",
                weight: 48,
                height: 163,
                bmi: 18.1,
                category: "Underweight",
                goal: "Lean Muscle Gain",
                maintenanceCalories: 1940,
                targetCalories: 2290,
                proteinGrams: 96,
                workoutSplit: "4-Day Compound Strength + Calorie Surplus",
                date: offsetDaysISO(-1)
            }
        ];
    }

    function buildStarterEquipment() {
        return [
            {
                id: "EQ-01",
                name: "Commercial Treadmill #1 & #2",
                type: "Machine",
                profile: "cardio",
                quantity: 2,
                condition: "Operational",
                lastChecked: offsetDaysISO(-4),
                nextServiceDue: offsetDaysISO(26),
                checks: { belt: true, motor: true, estop: true, lube: true },
                notes: "Running belts lubricated and motor deck aligned."
            },
            {
                id: "EQ-02",
                name: "Cable Crossover Station",
                type: "Machine",
                profile: "cable",
                quantity: 1,
                condition: "Needs Maintenance",
                lastChecked: offsetDaysISO(-28),
                nextServiceDue: offsetDaysISO(-2),
                checks: { cable: false, pulley: true, rods: false, pin: true },
                notes: "Left pulley steel cable showing light fraying; grease guide rods."
            },
            {
                id: "EQ-03",
                name: "Smith Machine Pro",
                type: "Machine",
                profile: "strength",
                quantity: 1,
                condition: "Operational",
                lastChecked: offsetDaysISO(-9),
                nextServiceDue: offsetDaysISO(21),
                checks: { rails: true, safety: true, bolts: true, padding: true },
                notes: "Safety catch hooks and linear bearings smooth."
            },
            {
                id: "EQ-04",
                name: "45° Heavy Leg Press",
                type: "Machine",
                profile: "strength",
                quantity: 1,
                condition: "Operational",
                lastChecked: offsetDaysISO(-35),
                nextServiceDue: offsetDaysISO(-5),
                checks: { rails: false, safety: true, bolts: true, padding: true },
                notes: "Service check overdue by 5 days — inspect sled rails."
            },
            {
                id: "EQ-05",
                name: "Olympic Bench Press Stations",
                type: "Machine",
                profile: "bench",
                quantity: 3,
                condition: "Operational",
                lastChecked: offsetDaysISO(-6),
                nextServiceDue: offsetDaysISO(24),
                checks: { jcups: true, bolts: true, padding: true, feet: true },
                notes: "Upholstery intact, J-cups tightened."
            },
            {
                id: "EQ-06",
                name: "Lat Pulldown & Seated Row",
                type: "Machine",
                profile: "cable",
                quantity: 1,
                condition: "Out of Order",
                lastChecked: offsetDaysISO(-14),
                nextServiceDue: offsetDaysISO(-1),
                checks: { cable: false, pulley: false, rods: true, pin: true },
                notes: "Primary pulldown cable snapped; replacement cable ordered."
            },
            {
                id: "EQ-07",
                name: "Olympic Rubber Plates (20kg)",
                type: "Plates",
                profile: "plates",
                quantity: 16,
                condition: "Operational",
                lastChecked: offsetDaysISO(-7),
                nextServiceDue: offsetDaysISO(23),
                checks: { rubber: true, ring: true, pairs: true, racked: true },
                notes: "All 8 pairs matched; center steel rings clean."
            },
            {
                id: "EQ-08",
                name: "Olympic Rubber Plates (15kg)",
                type: "Plates",
                profile: "plates",
                quantity: 12,
                condition: "Operational",
                lastChecked: offsetDaysISO(-7),
                nextServiceDue: offsetDaysISO(23),
                checks: { rubber: true, ring: true, pairs: true, racked: true },
                notes: "6 pairs stacked cleanly on plate trees."
            },
            {
                id: "EQ-09",
                name: "Olympic Plates (10kg & 5kg)",
                type: "Plates",
                profile: "plates",
                quantity: 24,
                condition: "Operational",
                lastChecked: offsetDaysISO(-11),
                nextServiceDue: offsetDaysISO(19),
                checks: { rubber: true, ring: true, pairs: true, racked: true },
                notes: "12 pairs verified with no rubber cracks."
            },
            {
                id: "EQ-10",
                name: "2.5kg Plates & Dumbbell Rack (2.5–40kg)",
                type: "Free Weights",
                profile: "freeweights",
                quantity: 32,
                condition: "Needs Maintenance",
                lastChecked: offsetDaysISO(-26),
                nextServiceDue: offsetDaysISO(0),
                checks: { hexbolts: false, grips: true, collars: false, rack: true },
                notes: "Tighten 17.5kg & 25kg hex bolts; replace 2 worn Olympic lock collars."
            }
        ];
    }

    function buildStarterDispatchLog() {
        return [
            {
                id: "WA-1001",
                timestamp: new Date(Date.now() - 86400000 * 3).toISOString(),
                memberName: "Aarav Sharma",
                phone: "919811223344",
                type: "New Member Greeting",
                status: "Auto-Dispatched",
                message: "FITZONE GYM — WELCOME ABOARD!\nWelcome Aarav Sharma! Your 12 Months (Morning Shift) membership is now active. Stay Strong, Stay Consistent!",
                waUrl: "https://wa.me/919811223344"
            },
            {
                id: "WA-1002",
                timestamp: new Date(Date.now() - 86400000 * 2).toISOString(),
                memberName: "Rohan Malhotra",
                phone: "919833445566",
                type: "Fee Pending Alert",
                status: "Fallback Ready",
                message: "FITZONE GYM — FEE REMINDER\nHi Rohan Malhotra, your 3 Months plan fee of ₹4000 is currently PENDING.",
                waUrl: "https://wa.me/919833445566"
            },
            {
                id: "WA-1003",
                timestamp: new Date(Date.now() - 86400000).toISOString(),
                memberName: "Kabir Singhania",
                phone: "919855667788",
                type: "Expiry Reminder",
                status: "Sent",
                message: "FITZONE GYM — RENEWAL ALERT\nHi Kabir Singhania, your membership is expiring soon and fee ₹4000 is pending.",
                waUrl: "https://wa.me/919855667788"
            },
            {
                id: "WA-1004",
                timestamp: new Date(Date.now() - 3600000 * 5).toISOString(),
                memberName: "Neha Verma",
                phone: "919822334455",
                type: "BMI Diet & Workout",
                status: "Auto-Dispatched",
                message: "FITZONE GYM — BMI & WORKOUT CARD\nHi Neha Verma, BMI: 22.1 (Normal) | Goal: Body Recomp | Calories: 2090 kcal | Protein: 112g.",
                waUrl: "https://wa.me/919822334455"
            }
        ];
    }

    function readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            return JSON.parse(raw);
        } catch (err) {
            return fallback;
        }
    }

    function writeJSON(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }

    function ensureInitialized() {
        const initFlag = localStorage.getItem(KEYS.INITIALIZED);
        if (!initFlag) {
            writeJSON(KEYS.SETTINGS, getDefaultSettings());
            writeJSON(KEYS.USERS, buildStarterUsers());
            writeJSON(KEYS.MEMBERS, buildStarterMembers());
            writeJSON(KEYS.BMI_LOGS, buildStarterBmiLogs());
            writeJSON(KEYS.EQUIPMENT, buildStarterEquipment());
            writeJSON(KEYS.DISPATCH_LOG, buildStarterDispatchLog());
            writeJSON(KEYS.PENDING_REQUESTS, []);
            localStorage.setItem(KEYS.INITIALIZED, "true");
        } else {
            if (!localStorage.getItem(KEYS.USERS)) {
                writeJSON(KEYS.USERS, buildStarterUsers());
            } else {
                const existingUsers = readJSON(KEYS.USERS, []);
                let dirtyUsers = false;
                if (!existingUsers.some(u => u.userId === "member")) {
                    existingUsers.push({
                        userId: "member",
                        name: "Aarav Sharma",
                        password: btoa("member123"),
                        role: "member",
                        phone: "+919811223344",
                        memberId: "FZ-101",
                        approved: true,
                        createdAt: offsetDaysISO(-60)
                    });
                    dirtyUsers = true;
                }
                existingUsers.forEach(u => {
                    if (u.phone && !String(u.phone).startsWith("+91") && extractTenDigits(u.phone).length === 10) {
                        u.phone = formatIndianPhone(u.phone);
                        dirtyUsers = true;
                    }
                    if (typeof u.approved === "undefined") {
                        u.approved = true;
                        dirtyUsers = true;
                    }
                });
                if (dirtyUsers) writeJSON(KEYS.USERS, existingUsers);
            }
            if (!localStorage.getItem(KEYS.SETTINGS)) writeJSON(KEYS.SETTINGS, getDefaultSettings());
            if (!localStorage.getItem(KEYS.MEMBERS)) {
                writeJSON(KEYS.MEMBERS, []);
            } else {
                const existingMembers = readJSON(KEYS.MEMBERS, []);
                let dirtyMembers = false;
                existingMembers.forEach(m => {
                    if (m.phone && !String(m.phone).startsWith("+91") && extractTenDigits(m.phone).length === 10) {
                        m.phone = formatIndianPhone(m.phone);
                        dirtyMembers = true;
                    }
                });
                if (dirtyMembers) writeJSON(KEYS.MEMBERS, existingMembers);
            }
            if (!localStorage.getItem(KEYS.BMI_LOGS)) writeJSON(KEYS.BMI_LOGS, []);
            if (!localStorage.getItem(KEYS.EQUIPMENT)) writeJSON(KEYS.EQUIPMENT, []);
            if (!localStorage.getItem(KEYS.DISPATCH_LOG)) writeJSON(KEYS.DISPATCH_LOG, []);
            if (!localStorage.getItem(KEYS.PENDING_REQUESTS)) writeJSON(KEYS.PENDING_REQUESTS, []);
        }
    }

    function resetDemoData() {
        writeJSON(KEYS.SETTINGS, getDefaultSettings());
        writeJSON(KEYS.USERS, buildStarterUsers());
        writeJSON(KEYS.MEMBERS, buildStarterMembers());
        writeJSON(KEYS.BMI_LOGS, buildStarterBmiLogs());
        writeJSON(KEYS.EQUIPMENT, buildStarterEquipment());
        writeJSON(KEYS.DISPATCH_LOG, buildStarterDispatchLog());
        writeJSON(KEYS.PENDING_REQUESTS, []);
        localStorage.setItem(KEYS.INITIALIZED, "true");
    }

    function getNextMemberId(membersList) {
        const list = membersList || getMembers();
        let maxNum = 100;
        list.forEach(m => {
            const match = String(m.memberId || "").match(/FZ-(\d+)/i);
            if (match) {
                const n = parseInt(match[1], 10);
                if (n > maxNum) maxNum = n;
            }
        });
        return `FZ-${maxNum + 1}`;
    }

    function getMembers() {
        ensureInitialized();
        return readJSON(KEYS.MEMBERS, []);
    }

    function saveMembers(list) {
        writeJSON(KEYS.MEMBERS, list);
    }

    function getPendingRequests() {
        ensureInitialized();
        return readJSON(KEYS.PENDING_REQUESTS, []);
    }

    function savePendingRequests(list) {
        writeJSON(KEYS.PENDING_REQUESTS, list);
    }

    function addPendingRequest(req) {
        const list = getPendingRequests();
        const item = {
            id: `REQ-${Date.now().toString().slice(-6)}`,
            userId: req.userId,
            name: String(req.name || "").trim(),
            phone: formatIndianPhone(req.phone),
            plan: parseInt(req.plan, 10) || 1,
            shift: req.shift || "Morning",
            fee: Number(req.fee) || 1500,
            requestedAt: new Date().toISOString()
        };
        list.unshift(item);
        savePendingRequests(list);
        return item;
    }

    function autoApproveMatchingUsersForMember(member) {
        if (!member) return;
        const memberTen = extractTenDigits(member.phone);
        if (!memberTen) return;

        const users = getUsers();
        let changed = false;
        const nextUsers = users.map(u => {
            if (u.role === "member" && extractTenDigits(u.phone) === memberTen) {
                changed = true;
                return { ...u, approved: true, memberId: member.memberId, phone: member.phone };
            }
            return u;
        });
        if (changed) saveUsers(nextUsers);

        const reqs = getPendingRequests();
        const remaining = reqs.filter(r => extractTenDigits(r.phone) !== memberTen);
        if (remaining.length !== reqs.length) savePendingRequests(remaining);
    }

    function approvePendingRequest(reqId) {
        const reqs = getPendingRequests();
        const req = reqs.find(r => String(r.id) === String(reqId));
        if (!req) return null;

        const existing = findMemberByCodeOrPhone(req.phone);
        const member = existing || addMember({
            name: req.name,
            age: 25,
            phone: req.phone,
            plan: req.plan,
            shift: req.shift,
            fee: req.fee,
            paymentStatus: "Paid"
        });

        const users = getUsers().map(u => {
            if (u.userId.toLowerCase() === String(req.userId).toLowerCase()) {
                return { ...u, approved: true, memberId: member.memberId, phone: member.phone };
            }
            return u;
        });
        saveUsers(users);
        savePendingRequests(reqs.filter(r => String(r.id) !== String(reqId)));
        return { req, member };
    }

    function rejectPendingRequest(reqId) {
        const reqs = getPendingRequests();
        const req = reqs.find(r => String(r.id) === String(reqId));
        if (!req) return null;

        savePendingRequests(reqs.filter(r => String(r.id) !== String(reqId)));
        const users = getUsers().filter(u =>
            !(u.role === "member" && u.approved === false && u.userId.toLowerCase() === String(req.userId).toLowerCase())
        );
        saveUsers(users);
        return req;
    }

    function addMember(data) {
        const list = getMembers();
        const joinDate = data.joinDate || toISODate(new Date());
        const plan = parseInt(data.plan, 10) || 1;
        const expiryDate = data.expiryDate || offsetMonthsISO(joinDate, plan);
        const formattedPhone = formatIndianPhone(data.phone);
        const member = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            memberId: data.memberId || getNextMemberId(list),
            name: String(data.name || "").trim(),
            age: Number(data.age) || 0,
            phone: formattedPhone,
            plan,
            shift: data.shift || "Morning",
            fee: Number(data.fee) || 0,
            paymentStatus: data.paymentStatus || "Paid",
            joinDate,
            expiryDate,
            paused: Boolean(data.paused),
            checkIns: Number(data.checkIns) || 0,
            lastCheckIn: data.lastCheckIn || "",
            latestBmi: data.latestBmi || null,
            latestWeight: data.latestWeight || null,
            latestHeight: data.latestHeight || null,
            goal: data.goal || "",
            lastPaymentDate: (data.paymentStatus || "Paid") === "Paid" ? toISODate(new Date()) : ""
        };
        list.unshift(member);
        saveMembers(list);
        autoApproveMatchingUsersForMember(member);
        return member;
    }

    function updateMember(id, patch) {
        const list = getMembers();
        let updated = null;
        const safePatch = patch && patch.phone ? { ...patch, phone: formatIndianPhone(patch.phone) } : patch;
        const next = list.map(m => {
            if (String(m.id) === String(id) || String(m.memberId) === String(id)) {
                updated = { ...m, ...safePatch };
                return updated;
            }
            return m;
        });
        saveMembers(next);
        if (updated) autoApproveMatchingUsersForMember(updated);
        return updated;
    }

    function deleteMember(id) {
        const list = getMembers();
        const next = list.filter(m => String(m.id) !== String(id) && String(m.memberId) !== String(id));
        saveMembers(next);
        return next;
    }

    function findMemberByCodeOrPhone(query) {
        const q = String(query || "").trim().toLowerCase();
        if (!q) return null;
        const digits = q.replace(/\D/g, "");
        return getMembers().find(m => {
            const idMatch = String(m.id) === q || String(m.memberId || "").toLowerCase() === q;
            const nameMatch = String(m.name || "").trim().toLowerCase() === q;
            const phoneDigits = String(m.phone || "").replace(/\D/g, "");
            const phoneMatch = digits.length >= 10 && phoneDigits.endsWith(digits.slice(-10));
            return idMatch || nameMatch || phoneMatch;
        }) || null;
    }

    function updateMemberPhoneEverywhere(userId, memberLookup, newPhoneRaw) {
        const ten = extractTenDigits(newPhoneRaw);
        if (ten.length !== 10) {
            return { ok: false, error: "Please enter a valid 10-digit mobile number." };
        }
        const formatted = `+91${ten}`;

        const users = getUsers();
        let targetUser = null;
        const nextUsers = users.map(u => {
            if (u.userId.toLowerCase() === String(userId || "").toLowerCase()) {
                targetUser = { ...u, phone: formatted };
                return targetUser;
            }
            return u;
        });
        saveUsers(nextUsers);

        const members = getMembers();
        let updatedMember = null;
        const oldTen = targetUser ? extractTenDigits(memberLookup && memberLookup.oldPhone) : "";
        const nextMembers = members.map(m => {
            const matches =
                (memberLookup && memberLookup.id && String(m.id) === String(memberLookup.id)) ||
                (memberLookup && memberLookup.name && m.name.toLowerCase() === String(memberLookup.name).toLowerCase()) ||
                (oldTen && extractTenDigits(m.phone) === oldTen);
            if (matches) {
                updatedMember = { ...m, phone: formatted };
                return updatedMember;
            }
            return m;
        });
        if (updatedMember) saveMembers(nextMembers);

        return { ok: true, phone: formatted, user: targetUser, member: updatedMember };
    }

    function getBmiLogs() {
        ensureInitialized();
        return readJSON(KEYS.BMI_LOGS, []);
    }

    function saveBmiLogs(logs) {
        writeJSON(KEYS.BMI_LOGS, logs);
    }

    function addBmiLog(entry) {
        const logs = getBmiLogs();
        const item = {
            id: `BMI-${Date.now().toString().slice(-6)}`,
            memberId: entry.memberId || "WALK-IN",
            memberName: entry.memberName || "Walk-in / Guest",
            weight: Number(entry.weight),
            height: Number(entry.height),
            bmi: Number(entry.bmi),
            category: entry.category,
            goal: entry.goal,
            maintenanceCalories: Number(entry.maintenanceCalories),
            targetCalories: Number(entry.targetCalories),
            proteinGrams: Number(entry.proteinGrams),
            workoutSplit: entry.workoutSplit,
            date: entry.date || toISODate(new Date())
        };
        logs.unshift(item);
        saveBmiLogs(logs);

        const targetKey = entry.memberRecordId || entry.memberId || entry.memberName;
        if (targetKey && targetKey !== "WALK-IN" && targetKey !== "Walk-in / Guest") {
            const matched = findMemberByCodeOrPhone(targetKey);
            if (matched) {
                updateMember(matched.id, {
                    latestBmi: item.bmi,
                    latestWeight: item.weight,
                    latestHeight: item.height,
                    goal: item.goal
                });
            }
        }
        return item;
    }

    function getEquipment() {
        ensureInitialized();
        const raw = readJSON(KEYS.EQUIPMENT, []);
        return raw.map(normalizeEquipmentItem);
    }

    function saveEquipment(list) {
        writeJSON(KEYS.EQUIPMENT, list.map(normalizeEquipmentItem));
    }

    function addEquipment(item) {
        const list = getEquipment();
        let maxNum = list.length;
        list.forEach(eq => {
            const m = String(eq.id || "").match(/EQ-(\d+)/i);
            if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
        });
        const profile = inferEquipmentProfile(item);
        const record = {
            id: item.id || `EQ-${pad2(maxNum + 1)}`,
            name: String(item.name || "").trim(),
            type: item.type || "Machine",
            profile,
            quantity: Number(item.quantity) || 1,
            condition: item.condition || "Operational",
            lastChecked: item.lastChecked || toISODate(new Date()),
            nextServiceDue: item.nextServiceDue || offsetDaysISO(30),
            checks: item.checks || buildDefaultChecksForProfile(profile, true),
            notes: String(item.notes || "").trim()
        };
        list.unshift(record);
        saveEquipment(list);
        return record;
    }

    function updateEquipment(id, patch) {
        const list = getEquipment();
        let updated = null;
        const next = list.map(eq => {
            if (String(eq.id) === String(id)) {
                updated = { ...eq, ...patch };
                return updated;
            }
            return eq;
        });
        saveEquipment(next);
        return updated;
    }

    function deleteEquipment(id) {
        const next = getEquipment().filter(eq => String(eq.id) !== String(id));
        saveEquipment(next);
        return next;
    }

    function getDispatchLog() {
        ensureInitialized();
        return readJSON(KEYS.DISPATCH_LOG, []);
    }

    function addDispatchLog(entry) {
        const list = getDispatchLog();
        const item = {
            id: `WA-${Date.now().toString().slice(-6)}`,
            timestamp: new Date().toISOString(),
            memberId: entry.memberId || "—",
            memberName: entry.memberName || "Member",
            phone: entry.phone || "",
            type: entry.type || "Notification",
            status: entry.status || "Fallback Ready",
            message: entry.message || "",
            waUrl: entry.waUrl || ""
        };
        list.unshift(item);
        if (list.length > 200) list.length = 200;
        writeJSON(KEYS.DISPATCH_LOG, list);
        return item;
    }

    function updateDispatchStatus(id, status) {
        const list = getDispatchLog().map(item =>
            String(item.id) === String(id) ? { ...item, status } : item
        );
        writeJSON(KEYS.DISPATCH_LOG, list);
        return list;
    }

    function getSettings() {
        ensureInitialized();
        return { ...getDefaultSettings(), ...readJSON(KEYS.SETTINGS, {}) };
    }

    function saveSettings(patch) {
        const merged = { ...getSettings(), ...patch };
        writeJSON(KEYS.SETTINGS, merged);
        return merged;
    }

    function getUsers() {
        ensureInitialized();
        return readJSON(KEYS.USERS, []);
    }

    function saveUsers(list) {
        writeJSON(KEYS.USERS, list);
    }

    function getDashboardStats() {
        const members = getMembers();
        let active = 0;
        let expired = 0;
        let paused = 0;
        let expiringSoon = 0;
        let monthlyRevenue = 0;
        let pendingDues = 0;
        let pendingCount = 0;
        let morningCount = 0;
        let eveningCount = 0;
        const planCounts = {};

        members.forEach(m => {
            const state = computeMemberState(m);
            if (state.status === "Active") active++;
            else if (state.status === "Expired") expired++;
            else if (state.status === "Paused") paused++;

            if (state.isExpiringSoon) expiringSoon++;

            const fee = Number(m.fee) || 0;
            if (m.paymentStatus === "Paid") {
                monthlyRevenue += fee;
            } else {
                pendingDues += fee;
                pendingCount++;
            }

            if (String(m.shift || "Morning").toLowerCase() === "evening") {
                eveningCount++;
            } else {
                morningCount++;
            }

            const planKey = `${m.plan} Month${Number(m.plan) > 1 ? "s" : ""}`;
            planCounts[planKey] = (planCounts[planKey] || 0) + 1;
        });

        let popularPlan = "—";
        let popularPlanCount = 0;
        Object.keys(planCounts).forEach(k => {
            if (planCounts[k] > popularPlanCount) {
                popularPlan = k;
                popularPlanCount = planCounts[k];
            }
        });

        const totalShifts = morningCount + eveningCount;
        let peakShift = "Morning";
        let peakShiftDetail = "No shift data";
        if (totalShifts > 0) {
            if (eveningCount > morningCount) {
                peakShift = "Evening";
                const pct = Math.round((eveningCount / totalShifts) * 100);
                peakShiftDetail = `${pct}% (${eveningCount} Evening vs ${morningCount} Morning)`;
            } else if (morningCount > eveningCount) {
                peakShift = "Morning";
                const pct = Math.round((morningCount / totalShifts) * 100);
                peakShiftDetail = `${pct}% (${morningCount} Morning vs ${eveningCount} Evening)`;
            } else {
                peakShift = "Balanced";
                peakShiftDetail = `50% (${morningCount} Morning / ${eveningCount} Evening)`;
            }
        }

        return {
            totalMembers: members.length,
            activeMembers: active,
            expiredMembers: expired,
            pausedMembers: paused,
            expiringSoonCount: expiringSoon,
            monthlyRevenue,
            pendingDues,
            pendingCount,
            popularPlan,
            popularPlanCount,
            peakShift,
            peakShiftDetail,
            morningCount,
            eveningCount
        };
    }

    function getNotifications() {
        const members = getMembers();
        const equipment = getEquipment();
        const pendingReqs = getPendingRequests();
        const alerts = [];

        pendingReqs.forEach(req => {
            alerts.push({
                category: "approval",
                severity: "warning",
                title: `New Member Approval — ${req.name}`,
                detail: `${req.phone} • ${req.plan}M (${req.shift}) — Approve to unlock login`,
                requestId: req.id,
                targetView: "members"
            });
        });

        members.forEach(m => {
            const state = computeMemberState(m);
            if (m.paymentStatus === "Pending") {
                alerts.push({
                    category: "pending_fee",
                    severity: "warning",
                    title: `Pending Fee — ${m.name}`,
                    detail: `₹${Number(m.fee).toLocaleString("en-IN")} due • ${m.plan}M Plan`,
                    memberName: m.name,
                    memberRecordId: m.id,
                    targetView: "members"
                });
            }
            if (state.status === "Expired") {
                alerts.push({
                    category: "expired",
                    severity: "danger",
                    title: `Expired — ${m.name}`,
                    detail: `Expired ${Math.abs(state.daysLeft)} day(s) ago (${formatDisplayDate(m.expiryDate)})`,
                    memberName: m.name,
                    memberRecordId: m.id,
                    targetView: "members"
                });
            } else if (state.isExpiringSoon) {
                alerts.push({
                    category: "expiring",
                    severity: "warning",
                    title: `Expiring Soon — ${m.name}`,
                    detail: `${state.daysLeft === 0 ? "Expires today" : `Expires in ${state.daysLeft} day(s)`} (${formatDisplayDate(m.expiryDate)})`,
                    memberName: m.name,
                    memberRecordId: m.id,
                    targetView: "members"
                });
            }
        });

        equipment.forEach(eq => {
            const dueDays = daysFromToday(eq.nextServiceDue);
            if (eq.condition === "Out of Order") {
                alerts.push({
                    category: "equipment",
                    severity: "danger",
                    title: `Out of Order — ${eq.name}`,
                    detail: eq.notes || "Immediate repair required",
                    equipmentId: eq.id,
                    targetView: "equipment"
                });
            } else if (eq.condition === "Needs Maintenance" || dueDays <= 0) {
                alerts.push({
                    category: "equipment",
                    severity: "warning",
                    title: `Service Due — ${eq.name}`,
                    detail: dueDays < 0
                        ? `Overdue by ${Math.abs(dueDays)} day(s)`
                        : dueDays === 0
                            ? "Service due today"
                            : `${eq.condition} • Check required`,
                    equipmentId: eq.id,
                    targetView: "equipment"
                });
            }
        });

        return alerts;
    }

    ensureInitialized();

    global.FitZoneStore = {
        KEYS,
        EQUIPMENT_PROFILES,
        inferEquipmentProfile,
        buildDefaultChecksForProfile,
        extractTenDigits,
        formatIndianPhone,
        toISODate,
        offsetDaysISO,
        offsetMonthsISO,
        parseFlexibleDate,
        formatDisplayDate,
        daysFromToday,
        computeMemberState,
        resetDemoData,
        getNextMemberId,
        getMembers,
        saveMembers,
        addMember,
        updateMember,
        deleteMember,
        findMemberByCodeOrPhone,
        updateMemberPhoneEverywhere,
        getPendingRequests,
        savePendingRequests,
        addPendingRequest,
        approvePendingRequest,
        rejectPendingRequest,
        getBmiLogs,
        saveBmiLogs,
        addBmiLog,
        getEquipment,
        saveEquipment,
        addEquipment,
        updateEquipment,
        deleteEquipment,
        getDispatchLog,
        addDispatchLog,
        updateDispatchStatus,
        getSettings,
        saveSettings,
        getUsers,
        saveUsers,
        getDashboardStats,
        getNotifications
    };
})(window);
