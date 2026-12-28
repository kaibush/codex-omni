import assert from "node:assert/strict";
import test from "node:test";

process.env.PREFIX = "/codex";
process.env.UPSTREAM_TLS = "false";
process.env.PUBLIC_HOST = "example.test";
const proxy = await import("./path-prefix-proxy.mjs");

test("prefixes root URLs once", () => {
  const html = '<link rel="icon" href="/favicon.svg" />';
  const rewritten = '<link rel="icon" href="/codex/favicon.svg" />';
  assert.equal(proxy.rewriteHtml(html), rewritten);
  assert.equal(proxy.rewriteHtml(rewritten), rewritten);
});

test("preserves external links and application markup", () => {
  const html =
    '<html><head><script src="/assets/app.js"></script></head><body><div id="root"></div><a href="https://example.com/">External</a><img src="//example.com/icon.svg"></body></html>';
  const rewritten = proxy.rewriteHtml(html);
  assert.match(rewritten, /src="\/codex\/assets\/app.js"/);
  assert.match(rewritten, /<body><div id="root"><\/div>/);
  assert.match(rewritten, /href="https:\/\/example.com\/"/);
  assert.match(rewritten, /src="\/\/example.com\/icon.svg"/);
  assert.equal(proxy.rewriteHtml(rewritten), rewritten);
});

test("prefixes API and preload base without doubling", () => {
  const source =
    'fetch("/api/health");const preload="modulepreload",asset=function(entry){return"/"+entry}';
  const rewritten = proxy.rewriteJavascript(source);
  assert.match(rewritten, /fetch\("\/codex\/api\/health"\)/);
  assert.match(rewritten, /return"\/codex\/"\+entry/);
  assert.equal(proxy.rewriteJavascript(rewritten), rewritten);
});

test("keeps an already mounted API path", () => {
  assert.equal(proxy.rewriteJavascript('fetch("/codex/api/health")'), 'fetch("/codex/api/health")');
});

test("mounts the browser router under the prefix", () => {
  const source =
    "function Router({basename:base,children:children,useTransitions:transitions,window:window}){};jsx(Router,{children:app})";
  const rewritten = proxy.rewriteJavascript(source);
  assert.match(rewritten, /jsx\(Router,\{basename:"\/codex",children:app\}\)/);
  assert.equal(proxy.rewriteJavascript(rewritten), rewritten);
});

test("preserves the existing login cookie name and scope", () => {
  const cookie = "codex_web_session=abc; Path=/; HttpOnly; Secure; SameSite=Lax";
  const rewritten = "codex_web_session_codex=abc; Path=/codex; HttpOnly; Secure; SameSite=Lax";
  assert.equal(proxy.rewriteSetCookie(cookie), rewritten);
  assert.equal(proxy.rewriteSetCookie(rewritten), rewritten);
  assert.equal(
    proxy.rewriteRequestCookie("other=123; codex_web_session_codex=abc"),
    "other=123; codex_web_session=abc"
  );
});

test("strips only the configured prefix and preserves queries", () => {
  assert.equal(proxy.stripPrefix("/codex/api/health?check=1"), "/api/health?check=1");
  assert.equal(proxy.stripPrefix("/codex"), "/");
  assert.equal(proxy.stripPrefix("/codex/"), "/");
  assert.equal(proxy.stripPrefix("/assets/app.js"), "/assets/app.js");
  assert.equal(proxy.stripPrefix("/codex-other/api/health"), "/codex-other/api/health");
});

test("prefixes branding icon literals and leaves the path check intact", () => {
  const source =
    "const href=`/api/branding/icon?v=${id}`;const ok=/^\\/(?:[A-Za-z0-9_-]+\\/)?api\\/branding\\/icon$/.test(path)";
  const rewritten = proxy.rewriteJavascript(source);
  assert.match(rewritten, /\/codex\/api\/branding\/icon\?v=/);
  assert.match(rewritten, /\?api\\\/branding\\\/icon/);
  assert.equal(rewritten.includes("/codex/api\\/branding"), false);
});

test("prefixes same-site redirects without changing external redirects", () => {
  assert.equal(proxy.rewriteLocation("/login"), "/codex/login");
  assert.equal(proxy.rewriteLocation("/codex/login"), "/codex/login");
  assert.equal(
    proxy.rewriteLocation("https://example.test/login?next=1"),
    "https://example.test/codex/login?next=1"
  );
  assert.equal(proxy.rewriteLocation("https://example.com/login"), "https://example.com/login");
});

test("mounts CSS and web manifests under the prefix", () => {
  const css = 'body{background:url("/wallpaper.png")}';
  const rewritten = 'body{background:url("/codex/wallpaper.png")}';
  assert.equal(proxy.rewriteCss(css), rewritten);
  assert.equal(proxy.rewriteCss(rewritten), rewritten);
  const manifest = '{"start_url":"/","scope":"/","icons":[{"src":"/icon.png"}]}';
  const mounted = '{"start_url":"/codex/","scope":"/codex/","icons":[{"src":"/codex/icon.png"}]}';
  assert.deepEqual(JSON.parse(proxy.rewriteManifest(manifest)), JSON.parse(mounted));
  assert.equal(proxy.rewriteManifest(mounted), mounted);
});

test("appends the proxy peer to X-Forwarded-For", () => {
  assert.equal(proxy.appendForwardedFor(undefined, "::ffff:203.0.113.8"), "203.0.113.8");
  assert.equal(proxy.appendForwardedFor("1.1.1.1", "203.0.113.8"), "1.1.1.1, 203.0.113.8");
  assert.equal(proxy.appendForwardedFor("203.0.113.8", "203.0.113.8"), "203.0.113.8");
  assert.equal(proxy.appendForwardedFor("1.1.1.1", ""), "1.1.1.1");
});

test("supports optional navigation with arbitrary regions and escaped labels", () => {
  const regions = proxy.parseRegionNav('jp:日本,sg:新加坡"><script>alert(1)</script>,jp:重复');
  assert.deepEqual(
    regions.map((region) => region.code),
    ["jp", "sg"]
  );
  const markup = proxy.buildRegionNav(regions, "jp", "/jp");
  assert.match(markup, /href="\/sg\/"/);
  assert.match(markup, /src="\/jp\/region-nav\/icons\/sg.svg"/);
  assert.match(markup, /&quot;&gt;&lt;script&gt;/);
  assert.equal(markup.includes("<script>alert"), false);
  assert.equal(proxy.buildRegionNav(regions.slice(0, 1), "jp", "/jp"), "");
});

test("injects navigation only when explicitly configured for the prefix", async () => {
  const priorPrefix = process.env.PREFIX;
  const priorRegions = process.env.REGION_NAV;
  try {
    process.env.PREFIX = "/jp";
    process.env.REGION_NAV = "jp:日本,sg:新加坡";
    const regionalProxy = await import("./path-prefix-proxy.mjs?region-navigation");
    const html = '<html><head></head><body><div id="root"></div></body></html>';
    assert.equal(proxy.rewriteHtml(html).includes("data-codex-region-nav"), false);
    const rewritten = regionalProxy.rewriteHtml(html);
    assert.match(rewritten, /href="\/jp\/region-nav.css"/);
    assert.match(rewritten, /data-current="jp"/);
    assert.match(rewritten, /<\/nav><div id="root"><\/div>/);
    assert.equal(regionalProxy.rewriteHtml(rewritten), rewritten);
  } finally {
    process.env.PREFIX = priorPrefix;
    if (priorRegions === undefined) delete process.env.REGION_NAV;
    else process.env.REGION_NAV = priorRegions;
  }
});

test("exposes the runtime mount prefix in HTML without depending on bundle names", () => {
  const html = '<html><head><title>App</title></head><body><div id="root"></div></body></html>';
  const rewritten = proxy.rewriteHtml(html);
  assert.match(rewritten, /<meta name="codex-omni-base-path" content="\/codex">/);
  assert.equal(proxy.rewriteHtml(rewritten), rewritten);
});

test("keeps external API URLs intact while mounting local API and websocket URLs", () => {
  const source =
    'const registry="https://studio.example.test/api/registry";fetch("/api/health");const ws=`wss://${location.host}/api/ws`';
  const rewritten = proxy.rewriteJavascript(source);
  assert.ok(rewritten.includes('"https://studio.example.test/api/registry"'));
  assert.ok(rewritten.includes('fetch("/codex/api/health")'));
  assert.ok(rewritten.includes("${location.host}/codex/api/ws"));
  assert.equal(proxy.rewriteJavascript(rewritten), rewritten);
});
