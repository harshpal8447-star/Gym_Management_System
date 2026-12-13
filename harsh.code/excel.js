/**
 * FITZONE Gym Management System — Multi-Sheet Excel (.xlsx) Export & Restore (SheetJS)
 */
(function (global) {
    "use strict";

    function ensureXlsxLoaded() {
        if (typeof global.XLSX === "undefined") {
            throw new Error("SheetJS (XLSX) library is still loading or blocked offline.");
        }
        return global.XLSX;
    }

    function autoSizeCols(rows) {
        if (!rows || !rows.length) return [];
        const keys = Object.keys(rows[0]);
        return keys.map(key => {
            let max = key.length;
            rows.forEach(r => {
                const len = String(r[key] == null ? "" : r[key]).length;
                if (len > max) max = len;
            });
            return { wch: Math.min(Math.max(max + 3, 12), 45) };
        });
    }

    function normalizeExcelDate(val) {
        const S = global.FitZoneStore;
        if (!val) return "";
        if (typeof val === "number") {
            // Excel serial date
            const utcDays = Math.floor(val - 25569);
            const d = new Date(utcDays * 86400 * 1000);
            return S.toISODate(d);
        }
        const parsed = S.parseFlexibleDate(String(val));
        return parsed ? S.toISODate(parsed) : String(val);
    }

    function exportWorkbook() {
        const XLSX = ensureXlsxLoaded();
        const S = global.FitZoneStore;

        const members = S.getMembers();
        const bmiLogs = S.getBmiLogs();
        const equipment = S.getEquipment();
        const stats = S.getDashboardStats();

        // Sheet 1: Members Master
        const membersRows = members.map(m => {
            const state = S.computeMemberState(m);
            return {
                "Full Name": m.name,
                "Age": Number(m.age) || 0,
                "Phone": m.phone,
                "Plan (Months)": Number(m.plan) || 1,
                "Shift": m.shift || "Morning",
                "Fee (INR)": Number(m.fee) || 0,
                "Payment Status": m.paymentStatus || "Paid",
                "Join Date": S.formatDisplayDate(m.joinDate),
                "Expiry Date": S.formatDisplayDate(m.expiryDate),
                "Status": state.isExpiringSoon ? "Expiring Soon" : state.status,
                "Days Left": state.daysLeft,
                "Latest BMI": m.latestBmi != null ? m.latestBmi : "",
                "Fitness Goal": m.goal || ""
            };
        });
        const ws1 = XLSX.utils.json_to_sheet(
            membersRows.length ? membersRows : [{ "Full Name": "No records" }]
        );
        ws1["!cols"] = autoSizeCols(membersRows);

        // Sheet 2: Fee & Revenue Ledger
        const ledgerAoA = [
            ["FITZONE GYM — FEE & REVENUE LEDGER", "", "", "", "", "", "", ""],
            ["Export Date", S.formatDisplayDate(S.toISODate(new Date())), "Total Collected (INR)", stats.monthlyRevenue, "Pending Dues (INR)", stats.pendingDues, "Total Members", stats.totalMembers],
            [],
            ["Full Name", "Phone", "Plan (Months)", "Fee (INR)", "Payment Status", "Join Date", "Expiry Date", "Last Payment Date"]
        ];
        members.forEach(m => {
            ledgerAoA.push([
                m.name,
                m.phone,
                Number(m.plan) || 1,
                Number(m.fee) || 0,
                m.paymentStatus || "Paid",
                S.formatDisplayDate(m.joinDate),
                S.formatDisplayDate(m.expiryDate),
                m.lastPaymentDate ? S.formatDisplayDate(m.lastPaymentDate) : "—"
            ]);
        });
        const ws2 = XLSX.utils.aoa_to_sheet(ledgerAoA);
        ws2["!cols"] = [
            { wch: 22 }, { wch: 16 }, { wch: 14 }, { wch: 14 },
            { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 18 }
        ];

        // Sheet 3: BMI & Fitness Logs
        const bmiRows = bmiLogs.map(log => ({
            "Name": log.memberName,
            "Weight (kg)": log.weight,
            "Height (cm)": log.height,
            "BMI": log.bmi,
            "Category": log.category,
            "Goal": log.goal,
            "Maintenance Calories": log.maintenanceCalories,
            "Target Calories": log.targetCalories,
            "Protein (g)": log.proteinGrams,
            "Workout Split": log.workoutSplit,
            "Date": S.formatDisplayDate(log.date)
        }));
        const ws3 = XLSX.utils.json_to_sheet(
            bmiRows.length ? bmiRows : [{ "Name": "No BMI logs recorded" }]
        );
        ws3["!cols"] = autoSizeCols(bmiRows);

        // Sheet 4: Equipment & Plates Care
        const eqRows = equipment.map(eq => {
            const prof = S.EQUIPMENT_PROFILES[eq.profile] || S.EQUIPMENT_PROFILES.strength;
            const passed = prof.items.filter(([k]) => eq.checks && eq.checks[k]).map(([, lbl]) => lbl);
            const failed = prof.items.filter(([k]) => !(eq.checks && eq.checks[k])).map(([, lbl]) => lbl);
            return {
                "Item Name": eq.name,
                "Type": eq.type,
                "Checklist Profile": prof.label,
                "Quantity": Number(eq.quantity) || 1,
                "Condition": eq.condition,
                "Checks Passed": `${passed.length}/${prof.items.length}`,
                "Needs Attention": failed.length ? failed.join(", ") : "None",
                "Last Checked": S.formatDisplayDate(eq.lastChecked),
                "Next Service Due": S.formatDisplayDate(eq.nextServiceDue),
                "Notes": eq.notes || ""
            };
        });
        const ws4 = XLSX.utils.json_to_sheet(
            eqRows.length ? eqRows : [{ "Item Name": "No equipment logged" }]
        );
        ws4["!cols"] = autoSizeCols(eqRows);

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws1, "Members Master");
        XLSX.utils.book_append_sheet(wb, ws2, "Fee & Revenue Ledger");
        XLSX.utils.book_append_sheet(wb, ws3, "BMI & Fitness Logs");
        XLSX.utils.book_append_sheet(wb, ws4, "Equipment & Plates Care");

        const fileName = `FITZONE_Gym_Backup_${S.toISODate(new Date())}.xlsx`;
        XLSX.writeFile(wb, fileName);
        return fileName;
    }

    function importWorkbook(file) {
        return new Promise((resolve, reject) => {
            try {
                const XLSX = ensureXlsxLoaded();
                const S = global.FitZoneStore;
                const reader = new FileReader();

                reader.onload = function (evt) {
                    try {
                        const data = new Uint8Array(evt.target.result);
                        const wb = XLSX.read(data, { type: "array" });
                        let restoredMembers = null;
                        let restoredBmi = null;
                        let restoredEq = null;

                        if (wb.Sheets["Members Master"]) {
                            const rawMembers = XLSX.utils.sheet_to_json(wb.Sheets["Members Master"]);
                            const parsed = rawMembers
                                .filter(r => r["Full Name"] && r["Full Name"] !== "No records")
                                .map((r, i) => {
                                    const joinDate = normalizeExcelDate(r["Join Date"]) || S.toISODate(new Date());
                                    const plan = parseInt(r["Plan (Months)"] || r["Plan"] || 1, 10) || 1;
                                    const expiryDate = normalizeExcelDate(r["Expiry Date"]) || S.offsetMonthsISO(joinDate, plan);
                                    const statusStr = String(r["Status"] || "").toLowerCase();
                                    return {
                                        id: Date.now() + i,
                                        memberId: String(r["Member ID"] || `FZ-${101 + i}`),
                                        name: String(r["Full Name"]).trim(),
                                        age: Number(r["Age"]) || 25,
                                        phone: String(r["Phone"] || "").trim(),
                                        plan,
                                        shift: String(r["Shift"] || "Morning"),
                                        fee: Number(r["Fee (INR)"] ?? r["Fee"] ?? 0),
                                        paymentStatus: String(r["Payment Status"] || "Paid") === "Pending" ? "Pending" : "Paid",
                                        joinDate,
                                        expiryDate,
                                        paused: statusStr === "paused",
                                        checkIns: 0,
                                        lastCheckIn: "",
                                        latestBmi: r["Latest BMI"] !== "" && r["Latest BMI"] != null ? Number(r["Latest BMI"]) : null,
                                        goal: String(r["Fitness Goal"] || ""),
                                        lastPaymentDate: String(r["Payment Status"] || "Paid") === "Paid" ? joinDate : ""
                                    };
                                });
                            if (parsed.length) {
                                S.saveMembers(parsed);
                                restoredMembers = parsed.length;
                            }
                        }

                        if (wb.Sheets["BMI & Fitness Logs"]) {
                            const rawBmi = XLSX.utils.sheet_to_json(wb.Sheets["BMI & Fitness Logs"]);
                            const parsedBmi = rawBmi
                                .filter(r => r["Name"] && r["Name"] !== "No BMI logs recorded" && r["BMI"])
                                .map((r, i) => ({
                                    id: String(r["Log ID"] || `BMI-${i + 1}`),
                                    memberId: String(r["Member ID"] || "WALK-IN"),
                                    memberName: String(r["Name"]),
                                    weight: Number(r["Weight (kg)"]) || 0,
                                    height: Number(r["Height (cm)"]) || 0,
                                    bmi: Number(r["BMI"]) || 0,
                                    category: String(r["Category"] || "Normal"),
                                    goal: String(r["Goal"] || "Body Recomp"),
                                    maintenanceCalories: Number(r["Maintenance Calories"]) || 2200,
                                    targetCalories: Number(r["Target Calories"]) || 2200,
                                    proteinGrams: Number(r["Protein (g)"]) || 120,
                                    workoutSplit: String(r["Workout Split"] || "4-Day Split"),
                                    date: normalizeExcelDate(r["Date"]) || S.toISODate(new Date())
                                }));
                            if (parsedBmi.length) {
                                S.saveBmiLogs(parsedBmi);
                                restoredBmi = parsedBmi.length;
                            }
                        }

                        if (wb.Sheets["Equipment & Plates Care"]) {
                            const rawEq = XLSX.utils.sheet_to_json(wb.Sheets["Equipment & Plates Care"]);
                            const parsedEq = rawEq
                                .filter(r => r["Item Name"] && r["Item Name"] !== "No equipment logged")
                                .map((r, i) => ({
                                    id: String(r["Equipment ID"] || `EQ-${String(i + 1).padStart(2, "0")}`),
                                    name: String(r["Item Name"]),
                                    type: String(r["Type"] || "Machine"),
                                    quantity: Number(r["Quantity"]) || 1,
                                    condition: String(r["Condition"] || "Operational"),
                                    lastChecked: normalizeExcelDate(r["Last Checked"]) || S.toISODate(new Date()),
                                    nextServiceDue: normalizeExcelDate(r["Next Service Due"]) || S.offsetDaysISO(30),
                                    checks: {
                                        cables: String(r["Cables OK"] || "Yes").toLowerCase() !== "no",
                                        belts: String(r["Belts OK"] || "Yes").toLowerCase() !== "no",
                                        bolts: String(r["Bolts OK"] || "Yes").toLowerCase() !== "no",
                                        padding: String(r["Padding OK"] || "Yes").toLowerCase() !== "no",
                                        collars: String(r["Collars OK"] || "Yes").toLowerCase() !== "no"
                                    },
                                    notes: String(r["Notes"] || "")
                                }));
                            if (parsedEq.length) {
                                S.saveEquipment(parsedEq);
                                restoredEq = parsedEq.length;
                            }
                        }

                        if (restoredMembers === null && restoredBmi === null && restoredEq === null) {
                            reject(new Error("No valid FITZONE sheets found in the uploaded Excel file."));
                            return;
                        }

                        resolve({
                            members: restoredMembers || 0,
                            bmiLogs: restoredBmi || 0,
                            equipment: restoredEq || 0
                        });
                    } catch (err) {
                        reject(err);
                    }
                };

                reader.onerror = function () {
                    reject(new Error("Failed to read Excel file."));
                };

                reader.readAsArrayBuffer(file);
            } catch (err) {
                reject(err);
            }
        });
    }

    global.FitZoneExcel = {
        exportWorkbook,
        importWorkbook
    };
})(window);
