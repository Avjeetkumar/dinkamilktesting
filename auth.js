'use strict';

(() => {
  const screen = document.getElementById('auth-screen');
  const appShell = document.getElementById('app-shell');
  let busy = false;
  let heartbeatTimer;

  const oauthMessages = {
    'google-not-configured': 'Google login अभी सेट नहीं है। Admin को Google OAuth credentials configure करने होंगे।',
    'google-session-invalid': 'Google login session expire हो गया। कृपया फिर कोशिश करें।',
    'google-login-failed': 'Google से login नहीं हो सका। कृपया फिर कोशिश करें।',
    'google-email-unverified': 'Google account का verified email आवश्यक है।',
    'google-account-link-required': 'इस email पर पहले password account बना है। पहले उसी तरीके से login करें; सुरक्षित account linking अभी उपलब्ध नहीं है।'
  };

  document.addEventListener('DOMContentLoaded', initializeAuth);
  document.addEventListener('submit', handleAuthSubmit);
  document.addEventListener('click', handleAuthClick);
  window.addEventListener('pagehide', () => clearInterval(heartbeatTimer));

  async function initializeAuth() {
    const oauthCode = new URLSearchParams(location.search).get('auth_error');
    const oauthMessage = oauthMessages[oauthCode] || '';
    if (oauthCode) history.replaceState(null, '', location.pathname);
    try {
      const { user } = await request('/api/auth/session');
      if (user) {
        await showSignedIn(user);
      } else {
        showLogin('user', 'login', oauthMessage);
      }
    } catch (error) {
      showLogin('user', 'login', error.message || 'सर्वर से कनेक्ट नहीं हो पाया।');
    }
  }

  function showLogin(role = 'user', mode = 'login', message = '') {
    role = 'user';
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
            <p>दूध डिलीवरी, ग्राहक और हिसाब-किताब—सब एक ही जगह। आपका कारोबारी डेटा इसी ब्राउज़र में सेव रहेगा।</p>
            <div class="auth-privacy-note"><span aria-hidden="true">✓</span> आपका डेयरी डेटा आपके ब्राउज़र में निजी रहता है</div>
          </div>
          <div class="auth-brand-footer">DINKA Milk &amp; Dairy <span>•</span> सरल, सुरक्षित, भरोसेमंद</div>
        </div>

        <div class="auth-form-panel">
          <div class="auth-form-wrap">
            <div class="auth-mobile-brand"><img src="logo.png" alt="DINKA logo" /><strong>DINKA</strong></div>
            <div class="auth-heading">
              <span class="auth-eyebrow">${mode === 'signup' ? 'नया अकाउंट' : 'वापस स्वागत है'}</span>
              <h2>${mode === 'signup' ? 'अपना अकाउंट बनाएँ' : 'अपने अकाउंट में लॉगिन करें'}</h2>
              <p>${mode === 'signup' ? 'आपकी जानकारी सिर्फ अकाउंट और लॉगिन के लिए उपयोग होगी।' : 'अपना ईमेल या फोन नंबर और पासवर्ड दर्ज करें।'}</p>
            </div>
            ${message ? `<div class="auth-message" role="alert">${escapeHtml(message)}</div>` : ''}
            ${mode === 'login' ? `
              <a class="google-button" href="/api/auth/google/start">
                <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.8 6.1C12.2 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.2-3.2-.5-4.7H24v9h12.4c-.5 2.9-2.1 5.3-4.5 6.9l7.3 5.7c4.3-4 6.9-9.9 6.9-16.9z"/><path fill="#FBBC05" d="M10.4 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.8-6.1A23.9 23.9 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.3 0 11.6-2.1 15.4-5.8l-7.3-5.7c-2 1.3-4.6 2-8.1 2-6.4 0-11.8-4.1-13.7-9.9l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
                Google से जारी रखें
              </a>
              <div class="auth-divider"><span>या पासवर्ड से</span></div>
            ` : ''}
            <form class="auth-form" data-auth-form data-role="user" data-mode="${mode}">
              ${mode === 'signup' ? `
                <label class="auth-field"><span>पूरा नाम</span><input name="name" autocomplete="name" required minlength="2" maxlength="80" placeholder="जैसे: राहुल कुमार" /></label>
              ` : ''}
              <label class="auth-field">
                <span>ईमेल या फोन नंबर</span>
                <input name="identifier" type="text" autocomplete="username" required placeholder="name@example.com या 10 अंकों का फोन" />
              </label>
              <label class="auth-field">
                <span>पासवर्ड</span>
                <input name="password" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required minlength="8" maxlength="128" placeholder="${mode === 'signup' ? 'कम से कम 8 अक्षर' : 'अपना पासवर्ड दर्ज करें'}" />
              </label>
              <button class="auth-submit" type="submit">${mode === 'signup' ? 'अकाउंट बनाएँ' : 'लॉगिन करें'}<span aria-hidden="true">→</span></button>
            </form>
            <p class="auth-switch">${mode === 'signup' ? 'पहले से अकाउंट है?' : 'नए यूज़र हैं?'}
              <button type="button" data-auth-action="mode" data-mode="${mode === 'signup' ? 'login' : 'signup'}">${mode === 'signup' ? 'लॉगिन करें' : 'अकाउंट बनाएँ'}</button>
            </p>
            <p class="auth-footnote">आपका डेयरी डेटा इस डिवाइस के ब्राउज़र में सेव होता है। नियमित बैकअप डाउनलोड करें।</p>
            <nav class="auth-legal-nav" aria-label="Legal information">
              <a href="/privacy-policy">Privacy Policy</a>
              <a href="/terms">Terms of Service</a>
            </nav>
          </div>
        </div>
      </section>
    `;
    const firstField = screen.querySelector('input');
    if (firstField) firstField.focus({ preventScroll: true });
  }

  async function handleAuthSubmit(event) {
    const form = event.target.closest('[data-auth-form]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    const formData = new FormData(form);
    const role = form.dataset.role;
    const mode = form.dataset.mode;
    const payload = {
      identifier: String(formData.get('identifier') || '').trim(),
      password: String(formData.get('password') || '')
    };
    if (mode === 'signup') payload.name = String(formData.get('name') || '').trim();
    busy = true;
    setFormBusy(form, true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/register' : '/api/auth/login';
      const { user } = await request(endpoint, { method: 'POST', body: payload });
      if (user.role !== 'user') {
        await request('/api/auth/logout', { method: 'POST' });
        throw new Error('यह अकाउंट यूज़र लॉगिन के लिए उपलब्ध नहीं है।');
      }
      await showSignedIn(user);
    } catch (error) {
      busy = false;
      showLogin(role, mode, error.message || 'लॉगिन नहीं हो सका।');
    }
  }

  async function handleAuthClick(event) {
    const button = event.target.closest('[data-auth-action]');
    if (!button || busy) return;
    const action = button.dataset.authAction;
    if (action === 'mode') {
      showLogin('user', button.dataset.mode);
      return;
    }
    if (action === 'logout') {
      busy = true;
      button.disabled = true;
      try {
        await request('/api/auth/logout', { method: 'POST' });
        location.reload();
      } catch (error) {
        busy = false;
        button.disabled = false;
        showToast(error.message || 'लॉग आउट नहीं हो सका।');
      }
    }
  }

  async function showSignedIn(user) {
    busy = false;
    if (user.role !== 'user') {
      await request('/api/auth/logout', { method: 'POST' });
      showLogin('user', 'login', 'यह अकाउंट यूज़र लॉगिन के लिए उपलब्ध नहीं है।');
      return;
    }
    screen.hidden = true;
    appShell.hidden = false;
    window.dinkaUser = user;
    document.getElementById('account-name').textContent = user.name;
    document.getElementById('account-identifier').textContent = user.email || user.phone || '';
    document.getElementById('account-avatar').textContent = (user.name.trim()[0] || 'D').toLocaleUpperCase();
    window.dispatchEvent(new CustomEvent('dinka:authenticated', { detail: user }));
    clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(async () => {
      try {
        await request('/api/auth/heartbeat', { method: 'POST' });
      } catch (error) {
        clearInterval(heartbeatTimer);
        showToast(error.message || 'आपका लॉगिन समाप्त हो गया। फिर से लॉगिन करें।');
        setTimeout(() => location.reload(), 1200);
      }
    }, 60 * 1000);
  }

  async function request(url, options = {}) {
    const response = await fetch(url, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'अनुरोध पूरा नहीं हुआ।');
    return result;
  }

  function setFormBusy(form, isBusy) {
    form.querySelectorAll('input, button').forEach((element) => { element.disabled = isBusy; });
    const submit = form.querySelector('[type="submit"]');
    if (submit && isBusy) submit.textContent = 'जाँच हो रही है…';
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }

  function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3200);
  }
})();
