/**
 * FITZONE Gym Management System — Authentication, Session & Role Permissions
 */
(function (global) {
    "use strict";

    const SESSION_KEY = "fitzone_session_v1";
    const REMEMBER_KEY = "fitzone_remember_user_v1";
    const LEGACY_USER_KEY = "gymUser";

    const ROLE_META = {
        admin: {
            label: "Owner / Admin",
            greeting: "Admin",
            badgeColor: "#ff5500"
        },
        reception: {
            label: "Front-Desk Staff",
            greeting: "Reception",
            badgeColor: "#38bdf8"
        },
        trainer: {
            label: "Trainer / Coach",
            greeting: "Coach",
            badgeColor: "#23d160"
        },
        member: {
            label: "Gym Member",
            greeting: "Member",
            badgeColor: "#ff5500"
        }
    };

    const PERMISSIONS = {
        admin: {
            viewRevenue: true,
            viewPendingDues: true,
            addMember: true,
            editMember: true,
            deleteMember: true,
            manageFees: true,
            approveMembers: true,
            checkInMember: true,
            useBmi: true,
            logMemberBmi: true,
            sendWhatsapp: true,
            viewEquipment: true,
            manageEquipment: true,
            deleteEquipment: true,
            exportExcel: true,
            importExcel: true,
            editSettings: true,
            resetDemo: true,
            manageStaff: true
        },
        reception: {
            viewRevenue: false,
            viewPendingDues: true,
            addMember: true,
            editMember: true,
            deleteMember: false,
            manageFees: true,
            approveMembers: true,
            checkInMember: true,
            useBmi: true,
            logMemberBmi: false,
            sendWhatsapp: true,
            viewEquipment: false,
            manageEquipment: false,
            deleteEquipment: false,
            exportExcel: true,
            importExcel: false,
            editSettings: false,
            resetDemo: false,
            manageStaff: false
        },
        trainer: {
            viewRevenue: false,
            viewPendingDues: false,
            addMember: false,
            editMember: false,
            deleteMember: false,
            manageFees: false,
            approveMembers: false,
            checkInMember: true,
            useBmi: true,
            logMemberBmi: true,
            sendWhatsapp: true,
            viewEquipment: true,
            manageEquipment: true,
            deleteEquipment: false,
            exportExcel: false,
            importExcel: false,
            editSettings: false,
            resetDemo: false,
            manageStaff: false
        },
        member: {
            viewRevenue: false,
            viewPendingDues: false,
            addMember: false,
            editMember: false,
            deleteMember: false,
            manageFees: false,
            approveMembers: false,
            checkInMember: false,
            useBmi: true,
            logMemberBmi: true,
            sendWhatsapp: false,
            viewEquipment: false,
            manageEquipment: false,
            deleteEquipment: false,
            exportExcel: false,
            importExcel: false,
            editSettings: false,
            resetDemo: false,
            manageStaff: false,
            isMemberRole: true
        }
    };

    function encodePass(plain) {
        return btoa(String(plain || "").trim());
    }

    function decodePass(encoded) {
        try {
            return atob(String(encoded || ""));
        } catch (err) {
            return String(encoded || "");
        }
    }

    function getRememberedUser() {
        return localStorage.getItem(REMEMBER_KEY) || localStorage.getItem(LEGACY_USER_KEY) || "";
    }

    function setRememberedUser(userId, remember) {
        if (remember && userId) {
            localStorage.setItem(REMEMBER_KEY, userId);
            localStorage.setItem(LEGACY_USER_KEY, userId);
        } else {
            localStorage.removeItem(REMEMBER_KEY);
            localStorage.removeItem(LEGACY_USER_KEY);
        }
    }

    function getSession() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            if (!raw) return null;
            const sess = JSON.parse(raw);
            if (!sess || !sess.userId || !sess.role) return null;
            return sess;
        } catch (err) {
            return null;
        }
    }

    function setSession(user, remember) {
        const session = {
            userId: user.userId,
            name: user.name || user.userId,
            role: user.role || "admin",
            phone: user.phone || "",
            memberId: user.memberId || "",
            remember: Boolean(remember),
            loggedInAt: new Date().toISOString()
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        return session;
    }

    function login(userId, password, remember) {
        const uid = String(userId || "").trim();
        const pwd = String(password || "").trim();
        if (!uid || !pwd) {
            return { ok: false, error: "Please enter both User ID and Password." };
        }

        const Store = global.FitZoneStore;
        let users = Store.getUsers();
        let found = users.find(u => u.userId.toLowerCase() === uid.toLowerCase());
        if (!found) {
            return { ok: false, error: "User ID not found. Check credentials or create an account." };
        }

        const storedPlain = decodePass(found.password);
        if (storedPlain !== pwd && found.password !== pwd) {
            return { ok: false, error: "Incorrect password. Try again or use Forgot Password." };
        }

        // Enforce one-time Staff/Admin approval (or direct Staff add-on) for new Gym Members
        if (found.role === "member" && found.approved === false) {
            const matchedMember = Store.findMemberByCodeOrPhone(found.memberId || found.phone);
            if (matchedMember) {
                found = { ...found, approved: true, memberId: matchedMember.memberId, phone: matchedMember.phone };
                users = users.map(u => u.userId.toLowerCase() === found.userId.toLowerCase() ? found : u);
                Store.saveUsers(users);
            } else {
                return {
                    ok: false,
                    pendingApproval: true,
                    error: "Your account is pending Staff / Admin approval. Please wait for gym staff to approve your registration or add your membership."
                };
            }
        }

        setRememberedUser(found.userId, remember);
        const session = setSession(found, remember);
        return { ok: true, session };
    }

    function registerUser({ name, userId, password, role, phone, memberId, plan, shift }) {
        const Store = global.FitZoneStore;
        const cleanId = String(userId || "").trim();
        const cleanName = String(name || "").trim();
        const cleanPwd = String(password || "").trim();
        const cleanRole = ["admin", "reception", "trainer", "member"].includes(role) ? role : "member";
        const tenDigits = Store.extractTenDigits(phone);

        if (!cleanName || !cleanId || !cleanPwd) {
            return { ok: false, error: "All required fields must be filled to create an account." };
        }
        if (cleanRole === "member" && tenDigits.length !== 10) {
            return { ok: false, error: "Please enter a valid 10-digit WhatsApp mobile number (saved as +91)." };
        }
        if (phone && tenDigits.length > 0 && tenDigits.length !== 10) {
            return { ok: false, error: "Please enter a valid 10-digit mobile number." };
        }
        if (cleanPwd.length < 4) {
            return { ok: false, error: "Password must be at least 4 characters." };
        }

        const formattedPhone = tenDigits.length === 10 ? `+91${tenDigits}` : "";

        const users = Store.getUsers();
        if (users.some(u => u.userId.toLowerCase() === cleanId.toLowerCase())) {
            return { ok: false, error: `User ID "${cleanId}" already exists.` };
        }

        let linkedMemberId = "";
        let approved = true;
        let needsApproval = false;

        if (cleanRole === "member") {
            const existingMember = Store.findMemberByCodeOrPhone(formattedPhone) || Store.findMemberByCodeOrPhone(cleanName);
            if (existingMember) {
                // Already added by Staff/Admin -> permanently approved immediately!
                linkedMemberId = existingMember.memberId || "";
                approved = true;
                needsApproval = false;
                if (formattedPhone && existingMember.phone !== formattedPhone) {
                    Store.updateMember(existingMember.id, { phone: formattedPhone });
                }
            } else {
                // Brand-new self-registered Gym Member -> requires one-time Staff/Admin approval
                const settings = Store.getSettings();
                const chosenPlan = parseInt(plan, 10) || 1;
                const defaultFee = (settings.planFees && settings.planFees[String(chosenPlan)]) || 1500;
                approved = false;
                needsApproval = true;
                Store.addPendingRequest({
                    userId: cleanId,
                    name: cleanName,
                    phone: formattedPhone,
                    plan: chosenPlan,
                    shift: shift || "Morning",
                    fee: defaultFee
                });
            }
        }

        const newUser = {
            userId: cleanId,
            name: cleanName,
            password: encodePass(cleanPwd),
            role: cleanRole,
            phone: formattedPhone,
            memberId: linkedMemberId,
            approved,
            createdAt: Store.toISODate(new Date())
        };
        users.push(newUser);
        Store.saveUsers(users);
        return { ok: true, user: newUser, needsApproval };
    }

    function changePassword(userId, currentPassword, newPassword) {
        const cleanPwd = String(newPassword || "").trim();
        if (cleanPwd.length < 4) {
            return { ok: false, error: "New password must be at least 4 characters." };
        }
        const Store = global.FitZoneStore;
        const users = Store.getUsers();
        const idx = users.findIndex(u => u.userId.toLowerCase() === String(userId || "").toLowerCase());
        if (idx === -1) return { ok: false, error: "Account not found." };
        const storedPlain = decodePass(users[idx].password);
        if (storedPlain !== String(currentPassword || "").trim()) {
            return { ok: false, error: "Current password is incorrect." };
        }
        users[idx] = { ...users[idx], password: encodePass(cleanPwd) };
        Store.saveUsers(users);
        return { ok: true };
    }

    function updatePhone(userId, memberLookup, newPhone) {
        const res = global.FitZoneStore.updateMemberPhoneEverywhere(userId, memberLookup, newPhone);
        if (!res.ok) return res;
        const sess = getSession();
        if (sess && sess.userId.toLowerCase() === String(userId || "").toLowerCase()) {
            sess.phone = res.phone;
            localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
        }
        return res;
    }

    function updatePersonalDetails(userId, { name, phone }) {
        const Store = global.FitZoneStore;
        const cleanName = String(name || "").trim();
        if (!cleanName) {
            return { ok: false, error: "Full name cannot be empty." };
        }
        let formattedPhone = "";
        if (phone && String(phone).trim() !== "") {
            const ten = Store.extractTenDigits(phone);
            if (ten.length !== 10) {
                return { ok: false, error: "Please enter a valid 10-digit mobile number." };
            }
            formattedPhone = `+91${ten}`;
        }

        const users = Store.getUsers();
        let updatedUser = null;
        const nextUsers = users.map(u => {
            if (u.userId.toLowerCase() === String(userId || "").toLowerCase()) {
                updatedUser = { ...u, name: cleanName, phone: formattedPhone || u.phone || "" };
                return updatedUser;
            }
            return u;
        });
        if (!updatedUser) return { ok: false, error: "Account not found." };
        Store.saveUsers(nextUsers);

        const sess = getSession();
        if (sess && sess.userId.toLowerCase() === String(userId || "").toLowerCase()) {
            sess.name = updatedUser.name;
            sess.phone = updatedUser.phone;
            localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
        }
        return { ok: true, user: updatedUser };
    }

    function resetPassword(userId, newPassword) {
        const cleanId = String(userId || "").trim();
        const cleanPwd = String(newPassword || "").trim();
        if (!cleanId || !cleanPwd) {
            return { ok: false, error: "Enter User ID and a new password." };
        }
        if (cleanPwd.length < 4) {
            return { ok: false, error: "New password must be at least 4 characters." };
        }

        const users = global.FitZoneStore.getUsers();
        const idx = users.findIndex(u => u.userId.toLowerCase() === cleanId.toLowerCase());
        if (idx === -1) {
            return { ok: false, error: `No account found with User ID "${cleanId}".` };
        }

        users[idx] = { ...users[idx], password: encodePass(cleanPwd) };
        global.FitZoneStore.saveUsers(users);
        return { ok: true, user: users[idx] };
    }

    function logout(redirectUrl) {
        localStorage.removeItem(SESSION_KEY);
        if (redirectUrl !== false) {
            global.location.href = redirectUrl || "./welcome.html";
        }
    }

    function requireAuth(loginUrl) {
        const sess = getSession();
        if (!sess) {
            global.location.replace(loginUrl || "./welcome.html");
            return null;
        }
        if (sess.role === "member") {
            const Store = global.FitZoneStore;
            const u = Store.getUsers().find(x => x.userId.toLowerCase() === String(sess.userId).toLowerCase());
            if (!u || u.approved === false) {
                localStorage.removeItem(SESSION_KEY);
                global.location.replace(loginUrl || "./welcome.html");
                return null;
            }
            if (u.memberId && sess.memberId !== u.memberId) {
                sess.memberId = u.memberId;
                sess.phone = u.phone || sess.phone;
                localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
            }
        }
        return sess;
    }

    function can(action, roleOverride) {
        const sess = getSession();
        const role = roleOverride || (sess && sess.role) || "trainer";
        const table = PERMISSIONS[role] || PERMISSIONS.trainer;
        return Boolean(table[action]);
    }

    function getRoleMeta(role) {
        return ROLE_META[role] || ROLE_META.admin;
    }

    global.FitZoneAuth = {
        ROLE_META,
        getRememberedUser,
        setRememberedUser,
        getSession,
        setSession,
        login,
        registerUser,
        resetPassword,
        changePassword,
        updatePhone,
        updatePersonalDetails,
        logout,
        requireAuth,
        can,
        getRoleMeta
    };
})(window);
