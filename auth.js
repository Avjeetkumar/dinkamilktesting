'use strict';

(() => {
  const screen = document.getElementById('auth-screen');
  const appShell = document.getElementById('app-shell');
  let auth;
  let firebase;
  let busy = false;

  document.addEventListener('DOMContentLoaded', initializeAuth);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('click', handleClick);

  async function initializeAuth() {
    const config = window.DINKA_FIREBASE_CONFIG;
    if (!config || !['apiKey', 'authDomain', 'projectId', 'appId'].every((key) => config[key])) {
      renderLogin('Firebase configuration unavailable.');
      return;
    }

    try {
      const [appSdk, authSdk] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js')
      ]);
      const app = appSdk.initializeApp(config);
      auth = authSdk.getAuth(app);
      firebase = authSdk;
      await authSdk.setPersistence(auth, authSdk.browserLocalPersistence);

      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'resetPassword' && params.get('oobCode')) {
        await renderResetPassword(params.get('oobCode'));
        return;
      }

      authSdk.onAuthStateChanged(auth, (user) => {
        if (user) showSignedIn(user);
        else renderLogin();
      }, (error) => renderLogin(getAuthErrorMessage(error)));
    } catch (error) {
      renderLogin(getAuthErrorMessage(error));
    }
  }

  function authLayout(mode, message = '', success = false) {
    const isSignup = mode === 'signup';
    const isForgot = mode === 'forgot';
    appShell.hidden = true;
    screen.hidden = false;
    screen.innerHTML = `
      <section class="auth-layout">
        <div class="auth-brand-panel">
          <div class="auth-brand">
            <img src="logo.png" alt="DINKA logo" />
            <div><strong>DINKA</strong><span>दूध एवं डेयरी प्रबंधन</span></div>
          </div>
          <div class="auth-hero-copy">
            <span class="auth-eyebrow">आपका भरोसेमंद डेयरी साथी</span>
            <h1>आपका काम,<br />अब और आसान।</h1>
            <p>दूध डिलीवरी, ग्राहक और हिसाब-किताब—सब एक ही जगह।</p>
          </div>
          <div class="auth-brand-footer">DINKA Milk &amp; Dairy <span>•</span> सरल, सुरक्षित, भरोसेमंद</div>
        </div>
        <div class="auth-form-panel">
          <div class="auth-form-wrap">
            <div class="auth-mobile-brand"><img src="logo.png" alt="DINKA logo" /><strong>DINKA</strong></div>
            <div class="auth-heading">
              <span class="auth-eyebrow">${isSignup ? 'नया अकाउंट' : isForgot ? 'पासवर्ड रीसेट' : 'वापस स्वागत है'}</span>
              <h2>${isSignup ? 'अपना अकाउंट बनाएँ' : isForgot ? 'पासवर्ड भूल गए?' : 'अपने अकाउंट में लॉगिन करें'}</h2>
              <p>${isSignup ? 'ईमेल और पासवर्ड से अपना DINKA अकाउंट बनाएँ।' : isForgot ? 'अपना रजिस्टर्ड ईमेल दर्ज करें।' : 'ईमेल और पासवर्ड से DINKA में प्रवेश करें।'}</p>
            </div>
            <div class="auth-message" id="auth-message" role="alert" ${message ? '' : 'hidden'}>${escapeHtml(message)}</div>
            ${isSignup ? signupMarkup() : isForgot ? forgotMarkup() : loginMarkup()}
            ${isSignup ? `<p class="auth-switch">पहले से अकाउंट है? <button type="button" data-auth-action="login">लॉगिन करें</button></p>` :
              isForgot ? `<p class="auth-switch"><button type="button" data-auth-action="login">← लॉगिन पर वापस जाएँ</button></p>` :
              `<p class="auth-switch">नए यूज़र हैं? <button type="button" data-auth-action="signup">अकाउंट बनाएँ</button></p>`}
            ${!isSignup && !isForgot ? `
              <nav class="auth-legal-nav" aria-label="Legal information">
                <a href="privacy-policy.html">Privacy Policy</a>
                <a href="terms.html">Terms of Service</a>
              </nav>
            ` : ''}
          </div>
        </div>
      </section>`;
    if (message) {
      const box = document.getElementById('auth-message');
      box.classList.toggle('success', success);
    }
    const firstField = screen.querySelector('input');
    if (firstField) firstField.focus({ preventScroll: true });
  }

  function loginMarkup() {
    return `
      <button class="google-button" type="button" data-auth-action="google">
        <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.8 6.1C12.2 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.2-3.2-.5-4.7H24v9h12.4c-.5 2.9-2.1 5.3-4.5 6.9l7.3 5.7c4.3-4 6.9-9.9 6.9-16.9z"/><path fill="#FBBC05" d="M10.4 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.8-6.1A23.9 23.9 0 0 0 24 0c3.9 0 7.5.9 10.7 2.6z"/><path fill="#34A853" d="M24 48c6.3 0 11.6-2.1 15.4-5.8l-7.3-5.7c-2 1.3-4.6 2-8.1 2-6.4 0-11.8-4.1-13.7-9.9l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
        Google से जारी रखें
      </button>
      <div class="auth-divider"><span>या</span></div>
      <form class="auth-form" data-auth-form="login">
        <label class="auth-field"><span>ईमेल</span><input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="name@example.com" /></label>
        <label class="auth-field"><span>पासवर्ड</span><input name="password" type="password" autocomplete="current-password" required maxlength="128" placeholder="अपना पासवर्ड दर्ज करें" /></label>
        <button class="auth-submit" type="submit">लॉगिन करें<span aria-hidden="true">→</span></button>
      </form>
      <p class="auth-forgot"><button type="button" data-auth-action="forgot">पासवर्ड भूल गए?</button></p>`;
  }

  function signupMarkup() {
    return `
      <form class="auth-form" data-auth-form="signup">
        <label class="auth-field"><span>नाम</span><input name="name" autocomplete="name" required minlength="2" maxlength="80" placeholder="अपना पूरा नाम" /></label>
        <label class="auth-field"><span>ईमेल</span><input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="name@example.com" /></label>
        <label class="auth-field"><span>पासवर्ड</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="कम से कम 8 अक्षर" /></label>
        <label class="auth-field"><span>पासवर्ड की पुष्टि करें</span><input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="पासवर्ड दोबारा दर्ज करें" /></label>
        <button class="auth-submit" type="submit">अकाउंट बनाएँ<span aria-hidden="true">→</span></button>
      </form>
      <div class="auth-divider"><span>या</span></div>
      <button class="google-button" type="button" data-auth-action="google">
        Google से जारी रखें
      </button>`;
  }

  function forgotMarkup() {
    return `
      <form class="auth-form" data-auth-form="forgot">
        <label class="auth-field"><span>ईमेल</span><input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="name@example.com" /></label>
        <button class="auth-submit" type="submit">रीसेट लिंक भेजें<span aria-hidden="true">→</span></button>
      </form>`;
  }

  function renderLogin(message = '', success = false) {
    authLayout('login', message, success);
  }

  async function renderResetPassword(oobCode) {
    appShell.hidden = true;
    screen.hidden = false;
    try {
      await firebase.verifyPasswordResetCode(auth, oobCode);
      screen.innerHTML = `
        <section class="auth-layout">
          <div class="auth-brand-panel"><div class="auth-brand"><img src="logo.png" alt="DINKA logo" /><div><strong>DINKA</strong><span>दूध एवं डेयरी प्रबंधन</span></div></div></div>
          <div class="auth-form-panel"><div class="auth-form-wrap">
            <div class="auth-heading"><span class="auth-eyebrow">पासवर्ड रीसेट</span><h2>नया पासवर्ड बनाएँ</h2></div>
            <div class="auth-message" id="auth-message" role="alert" hidden></div>
            <form class="auth-form" data-auth-form="reset" data-oob-code="${escapeHtml(oobCode)}">
              <label class="auth-field"><span>नया पासवर्ड</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" /></label>
              <label class="auth-field"><span>पासवर्ड की पुष्टि करें</span><input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128" /></label>
              <button class="auth-submit" type="submit">पासवर्ड रीसेट करें</button>
            </form>
            <p class="auth-switch"><button type="button" data-auth-action="login">लॉगिन पर जाएँ</button></p>
          </div></div>
        </section>`;
    } catch (error) {
      authLayout('login', getAuthErrorMessage(error));
    }
  }

  async function handleSubmit(event) {
    const form = event.target.closest('[data-auth-form]');
    if (!form || busy) return;
    event.preventDefault();
    if (!auth || !firebase) return;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(form, true);
    try {
      if (form.dataset.authForm === 'login') {
        await firebase.signInWithEmailAndPassword(auth, String(values.email).trim(), String(values.password));
      } else if (form.dataset.authForm === 'signup') {
        const name = String(values.name).trim();
        const email = String(values.email).trim();
        const password = String(values.password);
        if (name.length < 2) throw new Error('name-required');
        if (password.length < 8) throw new Error('weak-password');
        if (password !== String(values.confirmPassword)) throw new Error('password-mismatch');
        const credential = await firebase.createUserWithEmailAndPassword(auth, email, password);
        await firebase.updateProfile(credential.user, { displayName: name });
        try { await firebase.sendEmailVerification(credential.user); } catch (_) {}
        showSignedIn(credential.user);
      } else if (form.dataset.authForm === 'forgot') {
        await firebase.sendPasswordResetEmail(auth, String(values.email).trim());
        showMessage('पासवर्ड रीसेट ईमेल भेज दिया गया है। अपना इनबॉक्स और स्पैम फ़ोल्डर जाँचें।', true);
      } else if (form.dataset.authForm === 'reset') {
        const password = String(values.password);
        if (password.length < 8) throw new Error('weak-password');
        if (password !== String(values.confirmPassword)) throw new Error('password-mismatch');
        await firebase.confirmPasswordReset(auth, form.dataset.oobCode, password);
        authLayout('login', 'पासवर्ड अपडेट हो गया है। नए पासवर्ड से लॉगिन करें।', true);
      }
    } catch (error) {
      showMessage(getAuthErrorMessage(error));
    } finally {
      setBusy(form, false);
    }
  }

  async function handleClick(event) {
    const button = event.target.closest('[data-auth-action]');
    if (!button || busy) return;
    const action = button.dataset.authAction;
    if (action === 'login') renderLogin();
    else if (action === 'signup') authLayout('signup');
    else if (action === 'forgot') authLayout('forgot');
    else if (action === 'google') {
      if (!auth || !firebase) return;
      button.disabled = true;
      try {
        await firebase.signInWithPopup(auth, new firebase.GoogleAuthProvider());
      } catch (error) {
        showMessage(getAuthErrorMessage(error));
      } finally {
        button.disabled = false;
      }
    } else if (action === 'logout') {
      await firebase.signOut(auth);
    } else if (action === 'logout-menu') {
      const menu = document.getElementById('account-menu');
      if (menu) menu.hidden = !menu.hidden;
    }
  }

  function showSignedIn(user) {
    const name = user.displayName || user.email || 'उपयोगकर्ता';
    screen.hidden = true;
    appShell.hidden = false;
    window.dinkaUser = { id: user.uid, uid: user.uid, name, email: user.email || '', role: 'user' };
    document.getElementById('account-name').textContent = name;
    document.getElementById('account-identifier').textContent = user.email || 'Google अकाउंट';
    document.getElementById('account-avatar').textContent = Array.from(name.trim())[0].toLocaleUpperCase();
    window.dispatchEvent(new CustomEvent('dinka:authenticated', { detail: window.dinkaUser }));
  }

  function showMessage(message, success = false) {
    const box = document.getElementById('auth-message');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
    box.classList.toggle('success', success);
  }

  function getAuthErrorMessage(error) {
    const code = error && error.code;
    const messages = {
      'auth/invalid-email': 'ईमेल का पता सही नहीं है।',
      'auth/user-not-found': 'इस ईमेल से कोई अकाउंट नहीं मिला।',
      'auth/wrong-password': 'पासवर्ड सही नहीं है।',
      'auth/invalid-credential': 'ईमेल या पासवर्ड सही नहीं है।',
      'auth/email-already-in-use': 'इस ईमेल से अकाउंट पहले से मौजूद है।',
      'auth/weak-password': 'पासवर्ड कमज़ोर है। कम से कम 8 अक्षर चुनें।',
      'auth/network-request-failed': 'नेटवर्क से कनेक्ट नहीं हो पाया। अपना इंटरनेट जाँचें।',
      'auth/popup-closed-by-user': 'Google login popup बंद किया गया।',
      'auth/popup-blocked': 'ब्राउज़र ने Google popup रोक दिया। Popup की अनुमति दें।',
      'auth/cancelled-popup-request': 'Google login रद्द किया गया।',
      'auth/operation-not-allowed': 'Firebase Console में Email/Password या Google provider चालू नहीं है।',
      'auth/unauthorized-domain': 'यह वेबसाइट Firebase की authorized domains सूची में नहीं है।',
      'auth/expired-action-code': 'यह रीसेट लिंक समाप्त हो गया है। नया लिंक माँगें।',
      'auth/invalid-action-code': 'यह रीसेट लिंक मान्य नहीं है। नया लिंक माँगें।',
      'auth/too-many-requests': 'बहुत ज़्यादा कोशिशें हुईं। कुछ देर बाद फिर कोशिश करें।'
    };
    if (error && error.message === 'name-required') return 'अपना पूरा नाम दर्ज करें।';
    if (error && error.message === 'weak-password') return 'पासवर्ड कम से कम 8 अक्षर का होना चाहिए।';
    if (error && error.message === 'password-mismatch') return 'दोनों पासवर्ड एक जैसे नहीं हैं।';
    if (code) return messages[code] || 'Authentication पूरा नहीं हो सका। कृपया फिर कोशिश करें।';
    return 'Authentication पूरा नहीं हो सका। कृपया फिर कोशिश करें।';
  }

  function setBusy(form, isBusy) {
    busy = isBusy;
    form.querySelectorAll('input, button').forEach((element) => { element.disabled = isBusy; });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }
})();
