const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createServer } = require('../server');

test('Vercel redirects every www request to the apex before application routes', () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  const [canonicalRedirect, ...applicationRoutes] = config.routes;

  assert.equal(canonicalRedirect.src, '^/(.*)$');
  assert.deepEqual(canonicalRedirect.has, [{ type: 'host', value: 'www.dinkamilk.com' }]);
  assert.equal(canonicalRedirect.status, 308);
  assert.equal(canonicalRedirect.dest, 'https://dinkamilk.com/$1');
  assert.ok(applicationRoutes.some((route) => route.src === '/(.*)' && route.dest === '/server.js'));
});

test('health and static responses include production security headers', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinka-health-'));
  const previousAdminAccounts = process.env.ADMIN_ACCOUNTS;
  delete process.env.ADMIN_ACCOUNTS;
  const server = createServer({ dbPath: path.join(tempDir, 'health.sqlite') });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousAdminAccounts === undefined) delete process.env.ADMIN_ACCOUNTS;
    else process.env.ADMIN_ACCOUNTS = previousAdminAccounts;
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, 'ok');
  assert.match(health.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(health.headers.get('x-frame-options'), 'DENY');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');

  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
});

test('legal pages are publicly available through clean and .html routes', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinka-legal-'));
  const server = createServer({ dbPath: path.join(tempDir, 'legal.sqlite') });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const pages = [
    ['/privacy-policy', '/privacy-policy.html', 'Privacy Policy', 'terms.html'],
    ['/terms', '/terms.html', 'Terms of Service', 'privacy-policy.html']
  ];

  let sharedFooter;
  for (const [cleanPath, htmlPath, title, otherLegalPath] of pages) {
    const cleanResponse = await fetch(`${baseUrl}${cleanPath}`, { redirect: 'manual' });
    assert.equal(cleanResponse.status, 200);
    const cleanHtml = await cleanResponse.text();
    const pageTitle = cleanHtml.match(/<title>(.*?)<\/title>/i);
    assert.ok(pageTitle && pageTitle[1].includes(title));
    assert.match(cleanHtml, /<meta name="robots" content="index, follow">/);
    assert.match(cleanHtml, /<link rel="canonical" href="https:\/\/dinkamilk\.com\//);
    assert.match(cleanHtml, /property="og:title"/);
    assert.match(cleanHtml, /name="twitter:card"/);
    assert.ok(cleanHtml.includes('src="logo.png"'));
    assert.ok(cleanHtml.includes('src="legal-pages.js"'));
    assert.ok(cleanHtml.includes(`href="${otherLegalPath}"`));
    assert.ok(cleanHtml.includes('aria-current="page"'));
    const footer = cleanHtml.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/i);
    assert.ok(footer, `${cleanPath} should include the shared footer`);
    if (sharedFooter === undefined) sharedFooter = footer[1];
    else assert.equal(footer[1], sharedFooter, 'legal pages should have identical footer content');

    const htmlResponse = await fetch(`${baseUrl}${htmlPath}`, { redirect: 'manual' });
    assert.equal(htmlResponse.status, 200);
    assert.equal(await htmlResponse.text(), cleanHtml);
  }

  const assets = [
    ['/logo.png', 'image/png'],
    ['/favicon.ico', 'image/x-icon'],
    ['/favicon-16x16.png', 'image/png'],
    ['/favicon-32x32.png', 'image/png'],
    ['/apple-touch-icon.png', 'image/png'],
    ['/android-chrome-192x192.png', 'image/png'],
    ['/android-chrome-512x512.png', 'image/png'],
    ['/site.webmanifest', 'application/manifest+json; charset=utf-8'],
    ['/robots.txt', 'text/plain; charset=utf-8'],
    ['/sitemap.xml', 'application/xml; charset=utf-8'],
    ['/legal-pages.js', 'application/javascript; charset=utf-8'],
    ['/styles.css', 'text/css; charset=utf-8'],
    ['/auth.js', 'application/javascript; charset=utf-8'],
    ['/app.js', 'application/javascript; charset=utf-8']
  ];
  for (const [assetPath, contentType] of assets) {
    const asset = await fetch(`${baseUrl}${assetPath}`);
    assert.equal(asset.status, 200, `${assetPath} should be publicly available`);
    assert.equal(asset.headers.get('content-type'), contentType);
  }

  const homepage = await fetch(`${baseUrl}/`);
  assert.equal(homepage.status, 200);
  const homepageHtml = await homepage.text();
  assert.match(homepageHtml, /<title>DINKA Milk &amp; Dairy – Dairy Business Management Software<\/title>/);
  assert.match(homepageHtml, /<meta name="description"/);
  assert.match(homepageHtml, /<link rel="canonical" href="https:\/\/dinkamilk\.com\/"/);
  const structuredData = homepageHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(structuredData, 'homepage should include JSON-LD structured data');
  const schema = JSON.parse(structuredData[1]);
  assert.deepEqual(schema['@graph'].map((entry) => entry['@type']), ['Organization', 'WebSite', 'SoftwareApplication']);
  const sitemapResponse = await fetch(`${baseUrl}/sitemap.xml`);
  const sitemap = await sitemapResponse.text();
  assert.match(sitemap, /https:\/\/dinkamilk\.com\/<\/loc>/);
  assert.match(sitemap, /https:\/\/dinkamilk\.com\/privacy-policy<\/loc>/);
  assert.match(sitemap, /https:\/\/dinkamilk\.com\/terms<\/loc>/);
  assert.doesNotMatch(sitemap, /\/login|\/api\//);
  const robots = await (await fetch(`${baseUrl}/robots.txt`)).text();
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Sitemap: https:\/\/dinkamilk\.com\/sitemap\.xml/);
  assert.match(homepageHtml, /id="auth-screen"/);
  const initialAuthScreen = homepageHtml.match(/<main id="auth-screen"[\s\S]*?<\/main>/);
  assert.ok(initialAuthScreen, 'homepage should include its initial authentication screen');
  assert.match(initialAuthScreen[0], /href="privacy-policy\.html">Privacy Policy/);
  assert.match(initialAuthScreen[0], /href="terms\.html">Terms of Service/);
  const loginPage = await fetch(`${baseUrl}/login`);
  assert.equal(loginPage.status, 200);
  assert.equal(loginPage.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(await loginPage.text(), homepageHtml);
});

test('accounts use password sessions and admin can see account activity without business records', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinka-auth-'));
  const previousAdminAccounts = process.env.ADMIN_ACCOUNTS;
  const previousAdminEmail = process.env.ADMIN_EMAIL;
  const previousAdminPassword = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_ACCOUNTS = JSON.stringify([
    { email: 'admin@example.test', password: 'admin-password-1' },
    { email: 'second-admin@example.test', password: 'admin-password-2' }
  ]);
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  const server = createServer({ dbPath: path.join(tempDir, 'auth.sqlite') });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousAdminAccounts === undefined) delete process.env.ADMIN_ACCOUNTS;
    else process.env.ADMIN_ACCOUNTS = previousAdminAccounts;
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
    if (previousAdminPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousAdminPassword;
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function api(url, options = {}) {
    const response = await fetch(`${baseUrl}${url}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.cookie ? { Cookie: options.cookie } : {}),
        ...options.headers
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    return { response, body: await response.json() };
  }

  const registered = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test User', identifier: 'User@Example.test', password: 'a-secure-pass-1' }
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.body.user.email, 'user@example.test');
  assert.equal(registered.body.user.role, 'user');
  const userCookie = registered.response.headers.get('set-cookie').split(';')[0];

  const wrongPassword = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'user@example.test', password: 'incorrect-password' }
  });
  assert.equal(wrongPassword.response.status, 401);

  const userAdminRequest = await api('/api/admin/summary', { cookie: userCookie });
  assert.equal(userAdminRequest.response.status, 403);

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'ADMIN@example.test', password: 'admin-password-1' }
  });
  assert.equal(adminLogin.response.status, 200);
  const adminCookie = adminLogin.response.headers.get('set-cookie').split(';')[0];

  const secondAdminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'SECOND-ADMIN@example.test', password: 'admin-password-2' }
  });
  assert.equal(secondAdminLogin.response.status, 200);
  const secondAdminCookie = secondAdminLogin.response.headers.get('set-cookie').split(';')[0];
  assert.equal((await api('/api/admin/summary', { cookie: secondAdminCookie })).response.status, 200);

  const initialSummary = await api('/api/admin/summary', { cookie: adminCookie });
  assert.equal(initialSummary.response.status, 200);
  assert.deepEqual(
    { total: initialSummary.body.total, active: initialSummary.body.active, inactive: initialSummary.body.inactive },
    { total: 1, active: 1, inactive: 0 }
  );
  assert.equal(initialSummary.body.users[0].email, 'user@example.test');
  assert.equal(initialSummary.body.users[0].isActive, 1);
  assert.equal(Object.hasOwn(initialSummary.body.users[0], 'customers'), false);

  const duplicate = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Other User', identifier: 'user@example.test', password: 'another-secure-pass' }
  });
  assert.equal(duplicate.response.status, 409);

  const logout = await api('/api/auth/logout', { method: 'POST', cookie: userCookie });
  assert.equal(logout.response.status, 200);
  const afterLogout = await api('/api/admin/summary', { cookie: adminCookie });
  assert.equal(afterLogout.body.total, 1);
  assert.equal(afterLogout.body.active, 0);
  assert.equal(afterLogout.body.inactive, 1);

  const loggedOutSession = await api('/api/auth/session', { cookie: userCookie });
  assert.equal(loggedOutSession.body.user, null);

  const phoneRegistration = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Phone User', identifier: '+91 98765 43210', password: 'phone-password-1' }
  });
  assert.equal(phoneRegistration.response.status, 201);
  assert.equal(phoneRegistration.body.user.phone, '919876543210');
  const phoneCookie = phoneRegistration.response.headers.get('set-cookie').split(';')[0];
  const phoneInitialLogout = await api('/api/auth/logout', { method: 'POST', cookie: phoneCookie });
  assert.equal(phoneInitialLogout.response.status, 200);

  const phoneLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: '919876543210', password: 'phone-password-1' }
  });
  assert.equal(phoneLogin.response.status, 200);
  assert.equal(phoneLogin.body.user.id, phoneRegistration.body.user.id);

  const phoneLoginCookie = phoneLogin.response.headers.get('set-cookie').split(';')[0];
  const phoneLogout = await api('/api/auth/logout', { method: 'POST', cookie: phoneLoginCookie });
  assert.equal(phoneLogout.response.status, 200);
  const phoneSummary = await api('/api/admin/summary', { cookie: adminCookie });
  assert.equal(phoneSummary.body.total, 2);
  assert.equal(phoneSummary.body.active, 0);
});

test('configured admin list replaces legacy admin access after a restart', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dinka-admin-upgrade-'));
  const dbPath = path.join(tempDir, 'auth.sqlite');
  const previousAdminAccounts = process.env.ADMIN_ACCOUNTS;
  const previousAdminEmail = process.env.ADMIN_EMAIL;
  const previousAdminPassword = process.env.ADMIN_PASSWORD;
  let server;

  async function stopServer() {
    if (!server) return;
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    server = null;
  }

  t.after(async () => {
    await stopServer();
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousAdminAccounts === undefined) delete process.env.ADMIN_ACCOUNTS;
    else process.env.ADMIN_ACCOUNTS = previousAdminAccounts;
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
    if (previousAdminPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousAdminPassword;
  });

  delete process.env.ADMIN_ACCOUNTS;
  process.env.ADMIN_EMAIL = 'legacy-admin@example.test';
  process.env.ADMIN_PASSWORD = 'legacy-admin-pass';
  server = createServer({ dbPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await stopServer();

  process.env.ADMIN_ACCOUNTS = JSON.stringify([
    { email: 'current-admin@example.test', password: 'current-admin-pass' }
  ]);
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  server = createServer({ dbPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function login(identifier, password) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password })
    });
    return { response, body: await response.json() };
  }

  const oldAdmin = await login('legacy-admin@example.test', 'legacy-admin-pass');
  assert.equal(oldAdmin.response.status, 200);
  assert.equal(oldAdmin.body.user.role, 'user');
  const oldCookie = oldAdmin.response.headers.get('set-cookie').split(';')[0];
  const forbidden = await fetch(`${baseUrl}/api/admin/summary`, { headers: { Cookie: oldCookie } });
  assert.equal(forbidden.status, 403);

  const currentAdmin = await login('current-admin@example.test', 'current-admin-pass');
  assert.equal(currentAdmin.response.status, 200);
  assert.equal(currentAdmin.body.user.role, 'admin');
});
