// IBDwell: internet nélküli működés.
// Az oldalt mindig először a hálózatról kéri, a mentett másolat csak tartalék, így a frissítések azonnal látszanak.
// Fiók- és naplóadatot nem tárol: a Supabase-kérésekhez nem nyúl.
const TAR = "ibdwell-v2";
const KONYVTARAK = [
  "https://cdnjs.cloudflare.com/ajax/libs/react/18.2.0/umd/react.production.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.2.0/umd/react-dom.production.min.js"
];
const SAJAT = ["/manifest.webmanifest", "/ikon-192.png", "/ikon-512.png", "/apple-touch-icon.png"];
const BETUK = ["/betu-dmsans.woff2", "/betu-dmsans-ext.woff2", "/betu-playfair.woff2", "/betu-playfair-ext.woff2", "/betu-playfair-dolt.woff2", "/betu-playfair-dolt-ext.woff2"];
const VARAKOZAS = 5000;

const kulso = url => fetch(url, { mode: "cors", credentials: "omit" });

// Csak a valódi, teljes oldalt mentjük el, hibaoldalt vagy belépőkaput nem
const oldaltMent = async valasz => {
  if (!valasz.ok || valasz.redirected || !(valasz.headers.get("content-type") || "").includes("text/html")) return;
  const szoveg = await valasz.text();
  if (!szoveg.includes('<div id="root"></div>') || !szoveg.trimEnd().endsWith("</html>")) return;
  const tar = await caches.open(TAR);
  await tar.put("/", new Response(szoveg, { headers: { "content-type": "text/html; charset=UTF-8" } }));
};

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const tar = await caches.open(TAR);
    await Promise.all(KONYVTARAK.map(async u => {
      const v = await kulso(u);
      if (!v.ok) throw new Error(u);
      await tar.put(u, v);
    }));
    const oldal = await fetch("/", { cache: "no-cache" });
    await oldaltMent(oldal);
    if (!(await tar.match("/"))) throw new Error("oldal");
    await Promise.all([...SAJAT, ...BETUK].map(u => tar.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("ibdwell-") && k !== TAR) await caches.delete(k);
    await self.clients.claim();
  })());
});

const oldalKeres = async e => {
  const halozat = fetch(e.request);
  e.waitUntil(halozat.then(v => oldaltMent(v.clone())).catch(() => {}));
  const mentett = await (await caches.open(TAR)).match("/");
  if (!mentett) return halozat;
  let ora;
  const lassu = new Promise(r => { ora = setTimeout(() => r(null), VARAKOZAS); });
  try {
    const v = await Promise.race([halozat, lassu]);
    return v && v.status < 500 ? v : mentett;
  } catch (x) {
    return mentett;
  } finally {
    clearTimeout(ora);
  }
};

const taroltElobb = async (keres, lekeres) => {
  const tar = await caches.open(TAR);
  const van = await tar.match(keres.url);
  if (van) return van;
  const v = await lekeres();
  if (v.ok) await tar.put(keres.url, v.clone());
  return v;
};

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (e.request.mode === "navigate") {
    if (u.origin === self.location.origin && (u.pathname === "/" || u.pathname === "/index.html")) e.respondWith(oldalKeres(e));
    return;
  }
  if (KONYVTARAK.includes(u.href)) {
    e.respondWith(taroltElobb(e.request, () => kulso(u.href)));
  } else if (u.origin === self.location.origin && BETUK.includes(u.pathname)) {
    e.respondWith(taroltElobb(e.request, () => fetch(e.request)));
  } else if (u.origin === self.location.origin && SAJAT.includes(u.pathname)) {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match(u.pathname)) || Response.error()));
  }
});
