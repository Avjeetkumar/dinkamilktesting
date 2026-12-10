const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const projectFile = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('Firebase authentication UI is email, Google, and password reset only', () => {
  const authScript = projectFile('auth.js');
  assert.match(authScript, /createUserWithEmailAndPassword/);
  assert.match(authScript, /signInWithEmailAndPassword/);
  assert.match(authScript, /signInWithPopup/);
  assert.match(authScript, /sendPasswordResetEmail/);
  assert.match(authScript, /confirmPasswordReset/);
  assert.match(authScript, /browserLocalPersistence/);
  assert.match(authScript, /onAuthStateChanged/);
  assert.match(authScript, /signOut/);
  assert.doesNotMatch(authScript, /signInWithPhoneNumber|RecaptchaVerifier|confirmationResult|OTP|फोन OTP/i);

  const indexHtml = projectFile('index.html');
  assert.doesNotMatch(indexHtml, /OTP|Phone|फोन/i);
  assert.match(indexHtml, /data-auth-action="logout"/);
});

test('login links to the public standalone legal pages', () => {
  const authScript = projectFile('auth.js');
  assert.match(authScript, /!\s*isSignup\s*&&\s*!\s*isForgot/);
  assert.match(authScript, /href="privacy-policy\.html">Privacy Policy/);
  assert.match(authScript, /href="terms\.html">Terms of Service/);

  const indexHtml = projectFile('index.html');
  assert.doesNotMatch(indexHtml, /Privacy Policy|Terms of Service/);

  const privacyPolicy = projectFile('privacy-policy.html');
  const terms = projectFile('terms.html');
  for (const page of [privacyPolicy, terms]) {
    assert.match(page, /<main id="main-content">/);
    assert.match(page, /src="legal-pages\.js"/);
    assert.doesNotMatch(page, /auth\.js|firebase-config\.js/);
  }
  assert.match(privacyPolicy, /href="terms\.html"/);
  assert.match(terms, /href="privacy-policy\.html"/);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'legal-pages.js')), true);
});

test('Vercel deploy configuration has no build or function routing', () => {
  const vercelConfig = JSON.parse(projectFile('vercel.json'));
  const packageConfig = JSON.parse(projectFile('package.json'));

  assert.deepEqual(Object.keys(vercelConfig), ['headers']);
  assert.equal('build' in packageConfig.scripts, false);
  assert.equal('start' in packageConfig.scripts, false);
  assert.equal('start:production' in packageConfig.scripts, false);
  assert.equal('dependencies' in packageConfig, false);
  assert.equal('devDependencies' in packageConfig, false);
});
