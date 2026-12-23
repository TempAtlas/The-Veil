// Shared by every page: the header and footer, data loading, and small helpers.
// The game's name lives here once - change it and every page follows.
const SITE = {
  // (tools/stamp-version.sh: the data is fetched with this, so an update reaches browsers that kept the old files)
  version: "202612231355",
  title: "The Veil",
  tagline: "A Pokémon Emerald descent",
  pages: [
    ["index.html", "About"],
    ["docs.html", "Docs"],
    ["map.html", "Map"],
    ["calc.html", "Damage Calc"],
    ["patcher.html", "Patcher"],
  ],
};

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function chrome() {
  const here = location.pathname.split("/").pop() || "index.html";
  const nav = h("nav", { class: "nav", "aria-label": "Main" },
    SITE.pages.map(([href, label]) => h("a", { href, class: here === href ? "active" : null }, label)));
  document.body.prepend(h("header", { class: "site-header" },
    h("div", { class: "inner" }, h("a", { class: "brand", href: "index.html" }, SITE.title), nav)));
  document.body.append(h("footer", { class: "site-footer" },
    `${SITE.title} is a fan-made ROM hack, not affiliated with Nintendo, Game Freak or The Pokémon Company. `,
    "No ROMs are hosted here. Pokémon sprites from Pokémon Showdown, the starter lines and party icons from the game's own graphics."));
  document.querySelectorAll("[data-title]").forEach((el) => (el.textContent = SITE.title));
  document.title = document.title.replace("{title}", SITE.title);
}

const _cache = {};
function loadJSON(name) {
  if (!_cache[name]) {
    _cache[name] = fetch(`data/${name}?v=${SITE.version}`).then((r) => {
      if (!r.ok) throw new Error(`data/${name}: ${r.status}`);
      return r.json();
    });
  }
  return _cache[name];
}

// ------------------------------------------------------------------------------------ the floors and their codes
// Floor 1 is open. Every floor below it is sealed in a file of its own (data/v): its five-letter code, from the sign in
// that floor's first room, opens it here for good in this browser. The keys a code gives are kept, never the code.
const LOCK = {
  get kept() { return store("floors") || { floors: {}, all: false }; },
  norm: (s) => String(s).normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, ""),
  bytes: (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
  b64: (u8) => btoa(String.fromCharCode(...u8)),
  async open(raw, sealed) {
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.subarray(0, 12) }, key, sealed.subarray(12)));
  },
  // a code (or the password for everything) -> the floors it opened, [] if it fits nothing
  async enter(word) {
    if (!globalThis.crypto?.subtle) throw new Error("This browser can't open codes on an insecure (http) address.");
    const w = LOCK.norm(word);
    if (w.length < 5) return [];
    const K = await loadJSON("keys.json");
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(w), "PBKDF2", false, ["deriveBits"]);
    const d = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: LOCK.bytes(K.salt), iterations: K.rounds }, base, 384));
    const slot = K.slots.find(([tag]) => tag === LOCK.b64(d.subarray(0, 16)));
    if (!slot) return [];
    const got = JSON.parse(new TextDecoder().decode(await LOCK.open(d.subarray(16), LOCK.bytes(slot[1]))));
    const had = LOCK.kept;
    store("floors", { floors: { ...had.floors, ...got.floors }, all: had.all || !!got.all });
    return Object.keys(got.floors).map(Number);
  },
  async floor(key64) {
    const raw = LOCK.bytes(key64);
    const mac = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const id = [...new Uint8Array(await crypto.subtle.sign("HMAC", mac, new TextEncoder().encode("file")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
    const r = await fetch(`data/v/${id}.dat?v=${SITE.version}`);
    if (!r.ok) throw new Error(`a floor's file: ${r.status}`);
    const packed = await LOCK.open(raw, new Uint8Array(await r.arrayBuffer()).subarray(4));
    const all = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const n = new DataView(all.buffer).getUint32(0, true), part = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n)));
    for (const m of part.maps) {
      const [at, len] = part.pics[m.name];
      Object.defineProperty(m, "img", { get() { return (this._url ||= URL.createObjectURL(new Blob([all.subarray(4 + n + at, 4 + n + at + len)], { type: "image/png" }))); } });
    }
    return part;
  },
};

// everything this browser may see: { game, trainers, docs, maps, floors: [1, ...], all: every floor is open }
async function loadVeil() {
  const [game, open] = await Promise.all([loadJSON("game.json"), loadJSON("open.json")]);
  const kept = LOCK.kept, parts = [open.part];
  const got = await Promise.all(Object.values(kept.floors).map((k) => LOCK.floor(k).catch(() => null)));
  parts.push(...got.filter(Boolean));
  parts.sort((a, b) => a.floor - b.floor);
  const flat = (k) => parts.flatMap((p) => p[k]);
  game.caps = flat("caps");
  return { game, floors: parts.map((p) => p.floor), all: kept.all, stale: got.some((p) => !p),
    trainers: { floors: parts.map((p) => p.trainers) }, maps: { tile: open.tile, floors: parts.map((p) => ({ floor: p.floor, maps: p.maps })) },
    docs: { speciesChanges: open.speciesChanges, encounters: parts.map((p) => p.encounters), items: parts.map((p) => p.items),
      special: flat("special"), shops: flat("shops"), trades: flat("trades") } };
}

// the box a code goes in, the same on every page: <div data-codes></div>
function codeBox(veil) {
  for (const at of document.querySelectorAll("[data-codes]")) {
    const say = h("span", { class: "code-say small", role: "status" });
    const box = h("input", { type: "text", id: "floor-code", placeholder: "Floor code", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", "aria-label": "Floor code" });
    const go = h("button", { class: "primary", type: "submit" }, "Open");
    const form = h("form", { class: "code-form", onsubmit: async (e) => {
      e.preventDefault();
      go.disabled = true; say.className = "code-say small muted"; say.textContent = "Trying it…";
      try {
        const got = await LOCK.enter(box.value);
        if (got.length) { store("floors:new", got.length === 1 ? got[0] : null); location.reload(); return; }
        say.className = "code-say small bad"; say.textContent = "That code doesn't open anything.";
      } catch (err) { say.className = "code-say small bad"; say.textContent = err.message; }
      go.disabled = false; box.select();
    } }, box, go, say);
    const text = veil.all ? "Every floor is open." : veil.floors.length > 1 ? `Open: ${veil.floors.map((f) => `Floor ${f}`).join(", ")}.`
      : "Only Floor 1 is open to begin with.";
    at.className = "codes panel";
    at.replaceChildren(h("div", { class: "code-text" }, h("strong", {}, text), " ",
      veil.all ? null : "The first room of every floor below has a sign with a five-letter code. Type it here to open that floor's pages.",
      veil.stale ? h("span", { class: "bad" }, " A floor you opened has new locks: enter its code again.") : null),
      ...(veil.all ? [] : [form]),
      ...(veil.floors.length > 1 || veil.stale ? [h("button", { class: "code-forget small", onclick: () => { store("floors", null); location.reload(); } }, "Close them again")] : []));
  }
  const fresh = store("floors:new");
  store("floors:new", null);
  return fresh;                                  // (the floor a code has just opened: the page goes to it)
}

// "SPECIES_CONST" display helpers
const titleCase = (s) => String(s).toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
function typeBadge(t) { return h("span", { class: `type t-${t}` }, titleCase(t)); }

// Pokémon Showdown sprite names: lower case, no spaces; a form after a hyphen
const SPRITE_FIX = { "nidoranf": "nidoranf", "nidoranm": "nidoranm", "mrmime": "mrmime", "mimejr": "mimejr" };
const FORM_WORDS = { HISUI: "hisui", GALAR: "galar", ALOLA: "alola", PALDEA: "paldea", CORE: "" };
// the Veil's own starter lines: the artist's sprites from the game (tools/scripts/export_site_starters.py)
const VEIL_STARTERS = new Set(["chikorita", "bayleef", "meganium", "tepig", "pignite", "emboar", "sobble", "drizzile", "inteleon"]);
function spriteURL(key) {
  const parts = String(key).toLowerCase().replace(/^species_/, "").split("_");
  if (parts.length === 1 && VEIL_STARTERS.has(parts[0])) return `assets/starters/${parts[0]}.png`;
  let base = parts[0], form = parts.slice(1).join("");
  if (/^(mr|mime|type|tapu|porygon|ho|jangmo|hakamo|kommo|great|iron|roaring|walking|gouging|raging|scream|brute|flutter|slither|sandy|chien|chi|ting|wo)$/.test(base) && parts.length > 1) {
    base = parts.slice(0, 2).join(""); form = parts.slice(2).join("");
  }
  if (FORM_WORDS[parts[parts.length - 1]?.toUpperCase()] !== undefined && parts.length > 1) {
    form = FORM_WORDS[parts[parts.length - 1].toUpperCase()];
  }
  base = SPRITE_FIX[base] || base;
  const name = form ? `${base}-${form}` : base;
  return `https://play.pokemonshowdown.com/sprites/gen5/${name}.png`;
}
function sprite(key, cls) {
  const img = h("img", { src: spriteURL(key), alt: "", loading: "lazy", class: cls || null, width: 48, height: 48 });
  // (a form without its own sprite falls back to the base form; no sprite at all leaves the space blank)
  img.onerror = () => { img.onerror = () => { img.style.visibility = "hidden"; }; img.src = spriteURL(String(key).split("_")[0]); };
  return img;
}

function store(key, val) {
  try {
    if (val === undefined) return JSON.parse(localStorage.getItem(`veil:${key}`));
    localStorage.setItem(`veil:${key}`, JSON.stringify(val));
  } catch (e) { return null; }
}

document.addEventListener("DOMContentLoaded", chrome);
