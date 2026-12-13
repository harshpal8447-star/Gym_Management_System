/**
 * FITZONE Gym Management System — Welcome / Sign-In & Member Lookup Controller
 */
document.addEventListener("DOMContentLoaded", function () {
    "use strict";

    // Pre-login intro splash animation (replays on every load / refresh)
    const splashOverlay = document.getElementById("fzSplashOverlay");
    let splashTimer = null;

    function dismissSplash() {
        if (!splashOverlay || splashOverlay.classList.contains("fade-out")) return;
        if (splashTimer) {
            clearTimeout(splashTimer);
            splashTimer = null;
        }
        splashOverlay.classList.add("fade-out");
        document.body.classList.remove("splash-active");
        setTimeout(function () {
            splashOverlay.classList.add("hidden");
        }, 500);
    }

    function playSplashIntro() {
        if (!splashOverlay) return;
        if (splashTimer) clearTimeout(splashTimer);
        splashOverlay.classList.remove("hidden", "fade-out");
        document.body.classList.add("splash-active");

        // Restart CSS keyframe animations cleanly on refresh / bfcache restore
        const animated = splashOverlay.querySelectorAll(".fz-splash-emblem, .fz-splash-brand, .fz-splash-sub, .fz-splash-bar-fill");
        animated.forEach(function (el) {
            el.style.animation = "none";
            void el.offsetWidth;
            el.style.animation = "";
        });

        const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        splashTimer = setTimeout(dismissSplash, reduced ? 450 : 1850);
    }

    if (splashOverlay) {
        splashOverlay.addEventListener("click", dismissSplash);
        playSplashIntro();
        window.addEventListener("pageshow", function (ev) {
            if (ev.persisted) playSplashIntro();
        });
    }

    const Auth = window.FitZoneAuth;

    const loginForm = document.getElementById("loginForm");
    const userInput = document.getElementById("user");
    const passwordInput = document.getElementById("password");
    const rememberCheckbox = document.querySelector('input[name="remember"]');
    const togglePassword = document.getElementById("togglePassword");
    const authFeedback = document.getElementById("authFeedback");

    const forgotLink = document.getElementById("forgotPasswordLink");
    const createAccountLink = document.getElementById("createAccountLink");

    const createModal = document.getElementById("createAccountModal");
    const forgotModal = document.getElementById("forgotPasswordModal");

    function showFeedback(message, isError) {
        if (!authFeedback) return;
        authFeedback.textContent = message;
        authFeedback.className = "auth-feedback " + (isError ? "error" : "success");
        authFeedback.style.display = "block";
    }

    function clearFeedback() {
        if (!authFeedback) return;
        authFeedback.style.display = "none";
        authFeedback.textContent = "";
    }

    function openModal(modal) {
        if (!modal) return;
        modal.classList.add("open");
    }

    function closeModal(modal) {
        if (!modal) return;
        modal.classList.remove("open");
    }

    // Pre-fill remembered user
    const savedUser = Auth.getRememberedUser();
    if (savedUser) {
        userInput.value = savedUser;
        if (rememberCheckbox) rememberCheckbox.checked = true;
    }

    // Password eye toggle
    if (togglePassword && passwordInput) {
        togglePassword.addEventListener("click", function () {
            if (passwordInput.type === "password") {
                passwordInput.type = "text";
                togglePassword.classList.remove("fa-eye");
                togglePassword.classList.add("fa-eye-slash");
            } else {
                passwordInput.type = "password";
                togglePassword.classList.remove("fa-eye-slash");
                togglePassword.classList.add("fa-eye");
            }
        });
    }

    // Sign In
    if (loginForm) {
        loginForm.addEventListener("submit", function (event) {
            event.preventDefault();
            clearFeedback();

            const res = Auth.login(
                userInput.value,
                passwordInput.value,
                rememberCheckbox ? rememberCheckbox.checked : false
            );

            if (!res.ok) {
                showFeedback(res.error, true);
                passwordInput.value = "";
                passwordInput.focus();
                return;
            }

            showFeedback("Signed in! Opening FITZONE dashboard...", false);
            setTimeout(function () {
                window.location.href = "./gym.html";
            }, 150);
        });
    }

    // Modal triggers
    if (createAccountLink) {
        createAccountLink.addEventListener("click", function (e) {
            e.preventDefault();
            openModal(createModal);
        });
    }

    if (forgotLink) {
        forgotLink.addEventListener("click", function (e) {
            e.preventDefault();
            const resetUserEl = document.getElementById("resetUserId");
            if (resetUserEl && userInput.value.trim()) {
                resetUserEl.value = userInput.value.trim();
            }
            openModal(forgotModal);
        });
    }

    document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            const targetId = btn.getAttribute("data-close-modal");
            closeModal(document.getElementById(targetId));
        });
    });

    document.querySelectorAll(".fz-modal-backdrop").forEach(function (backdrop) {
        backdrop.addEventListener("click", function (e) {
            if (e.target === backdrop) closeModal(backdrop);
        });
    });

    // Toggle member-specific fields in Create Account modal
    const regRoleEl = document.getElementById("regRole");
    const regPhoneEl = document.getElementById("regPhone");
    const memberExtraFields = document.getElementById("memberExtraFields");
    function syncRegRoleFields() {
        if (!regRoleEl || !memberExtraFields) return;
        const isMember = regRoleEl.value === "member";
        memberExtraFields.style.display = isMember ? "block" : "none";
        if (regPhoneEl) regPhoneEl.required = isMember;
    }
    if (regRoleEl) {
        regRoleEl.addEventListener("change", syncRegRoleFields);
        syncRegRoleFields();
    }

    // Create Account Submit
    const createForm = document.getElementById("createAccountForm");
    const createMsg = document.getElementById("createAccountMsg");
    if (createForm) {
        createForm.addEventListener("submit", function (e) {
            e.preventDefault();
            const res = Auth.registerUser({
                name: document.getElementById("regName").value,
                userId: document.getElementById("regUserId").value,
                phone: document.getElementById("regPhone").value,
                role: document.getElementById("regRole").value,
                plan: document.getElementById("regPlan") ? document.getElementById("regPlan").value : "1",
                shift: document.getElementById("regShift") ? document.getElementById("regShift").value : "Morning",
                password: document.getElementById("regPassword").value
            });

            if (!res.ok) {
                createMsg.textContent = res.error;
                createMsg.className = "auth-feedback error";
                createMsg.style.display = "block";
                return;
            }

            userInput.value = res.user.userId;

            if (res.needsApproval) {
                passwordInput.value = "";
                createMsg.textContent = `Registration submitted (${res.user.phone})! Waiting for Staff / Admin approval. Once approved by gym staff, you can sign in permanently.`;
                createMsg.className = "auth-feedback success";
                createMsg.style.display = "block";
                createForm.reset();
                syncRegRoleFields();
                setTimeout(function () {
                    closeModal(createModal);
                    showFeedback(`Account "${res.user.userId}" is pending Staff approval. Once approved by staff, sign in here.`, false);
                }, 1400);
                return;
            }

            passwordInput.value = document.getElementById("regPassword").value;
            createMsg.textContent = `Account "${res.user.userId}" created! Signing you in...`;
            createMsg.className = "auth-feedback success";
            createMsg.style.display = "block";

            Auth.setSession(res.user, rememberCheckbox ? rememberCheckbox.checked : true);
            setTimeout(function () {
                window.location.href = "./gym.html";
            }, 450);
        });
    }

    // Forgot Password Submit
    const forgotForm = document.getElementById("forgotPasswordForm");
    const forgotMsg = document.getElementById("forgotMsg");
    if (forgotForm) {
        forgotForm.addEventListener("submit", function (e) {
            e.preventDefault();
            const uid = document.getElementById("resetUserId").value;
            const npwd = document.getElementById("resetNewPassword").value;
            const res = Auth.resetPassword(uid, npwd);

            if (!res.ok) {
                forgotMsg.textContent = res.error;
                forgotMsg.className = "auth-feedback error";
                forgotMsg.style.display = "block";
                return;
            }

            userInput.value = res.user.userId;
            passwordInput.value = npwd;
            forgotMsg.textContent = `Password updated for "${res.user.userId}". You can sign in now.`;
            forgotMsg.className = "auth-feedback success";
            forgotMsg.style.display = "block";
            setTimeout(function () {
                closeModal(forgotModal);
                showFeedback(`Password reset complete for ${res.user.userId}. Click SIGN IN.`, false);
            }, 600);
        });
    }

    // Demo Credentials Quick Fill inside Forgot Password Modal
    document.querySelectorAll("[data-fill-cred]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            const uid = btn.getAttribute("data-uid");
            const pwd = btn.getAttribute("data-pwd");
            userInput.value = uid;
            passwordInput.value = pwd;
            clearFeedback();
            closeModal(forgotModal);
            showFeedback(`Filled ${uid} credentials. Click SIGN IN to continue.`, false);
        });
    });
});
