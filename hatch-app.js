/* Hatch card 1.26.0. Built by build.mjs from hatch-app.js and app-kit.js: change those, not this file. */
/* Hatch app: a Home Assistant dashboard card that stands in for the Hatch phone app.
 * Works with Hatch Rest and Rest+ (2nd gen) units running the ESPHome firmware from
 * https://github.com/redi2001/hatch-rest-esphome
 * (found by their select.<dev>_stock_sound + light.<dev>_night_light entities).
 *
 * Model (mirrors the Hatch app):
 *  - Touch ring: an ordered list of routines the Hatch keeps: tapping the top of the Hatch cycles through them
 *    and holding turns it off, with or without Wi-Fi.
 *  - Schedule: routines that start at a time on chosen days. The Hatch keeps and runs these too.
 *  - A routine is one to three steps (light, sound, volume, how long).
 * The app reads both lists from the Hatch and changes them there by request (firmware actions hatch_request and
 * hatch_items). A Hatch whose firmware has no such actions is only told to update.
 *
 * Stored in Home Assistant, per device:
 *  - automation <dev>_touch_ring    : "playlists": starts the Music Assistant playlist of the step the Hatch began;
 *                                     its variables keep which step has which playlist. Only while a step has one.
 *  - script.<dev>_sound             : a sound change from the app, with a short fade
 *  - script.<dev>_sleep_timer       : "turn off in N minutes"
 *  - script.<dev>_library           : data only; the list of sound files found on the unit's SD card
 *
 * One source. The page parts every screen shares (bar, tab bar, page moves, question sheet) are app-kit.js, imported
 * below; the published card is this file with that import inlined (build.mjs) and nothing else changed. What a
 * household wants different is a card option (setConfig), never an edit here.
 */
/* ===== app-kit.js: the page parts every screen shares, inlined by build.mjs ===== */
const { FONT, EASE, haptic, openMenu, goHome, sidebarHidden, hosted, chrome, ask, morph, swapPage, nudge, bar, BAR_CSS, PAGE_CSS, TOAST_CSS } = (() => {
const KIT_VERSION = "1.1.0";
const BG = "#0a1429";
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
const EASE = "cubic-bezier(.22,1,.36,1)";   // quick off the mark, soft landing

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduced = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
// A tick in the hand, in the phone apps.
const haptic = (kind = "light") => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: kind })); } catch (e) { /* no matter */ } };
const fire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
// Go to another Home Assistant page.
const navigate = (path, replace = false) => { history[replace ? "replaceState" : "pushState"](null, "", path); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace } })); };
const toggleMenu = (el) => fire(el, "hass-toggle-menu");
const moreInfo = (el, entityId) => fire(el, "hass-more-info", { entityId });
// True where Home Assistant does not keep its sidebar open, so a menu button is the only way in.
const sidebarHidden = (hass) => {
  const ha = document.querySelector("home-assistant"), main = ha && ha.shadowRoot && ha.shadowRoot.querySelector("home-assistant-main");
  return (main ? !!main.narrow : window.matchMedia("(max-width: 870px)").matches) || !!(hass && hass.dockedSidebar === "always_hidden");
};
// "Back to the apps screen". When the app is shown inside the Apps screen, that screen takes it from here (and the
// app just slides away); on a dashboard of its own, `fallback` is the Apps screen's address.
const goHome = (el, fallback) => {
  const ev = new CustomEvent("app-kit-home", { bubbles: true, composed: true, cancelable: true });
  if (el.dispatchEvent(ev) && fallback) navigate(fallback);
};
const hosted = (el) => !!el.__kitHosted;
// False while an app that lives inside the shell is not the one on show: the address then belongs to another app.
// (The shell's main app has no ?app= in its address; the others have their own name there.)
const mine = (el) => {
  if (!el.__kitHosted) return true;
  const a = new URLSearchParams(location.search).get("app");
  return el.__kitBase ? !a : a === el.__kitHosted;
};
// The menu button of an app. Inside the shell this opens the shell's own menu (every app, every part of the house);
// on a dashboard of its own it opens Home Assistant's sidebar.
const openMenu = (el) => {
  const ev = new CustomEvent("app-kit-menu", { bubbles: true, composed: true, cancelable: true });
  if (el.dispatchEvent(ev)) toggleMenu(el);
};
// Ask the shell to open another app ({ key, from: the element that was tapped }). False when there is no shell.
const openApp = (el, detail) => !el.dispatchEvent(new CustomEvent("app-kit-open", { bubbles: true, composed: true, cancelable: true, detail }));

/* ------------------------------------------------------------------ Home Assistant's own toolbar */
// As the only card of a panel view an app is the whole page, and Home Assistant's toolbar above it would be a second
// header. A small style in the dashboard's root hides it (not in edit mode); the app then keeps clear of the phone's
// status bar and home bar itself (--app-top, --app-bottom, height --app-h) and tints the strip the phone apps draw
// behind the status bar. Every app on the page registers here; the style goes when the last one leaves.
const STYLE_ID = "app-kit-chrome", TINT_VARS = ["--app-theme-color", "--app-header-background-color"];
const CHROME_CSS = `div:not(.edit-mode)>.header{display:none!important}
div:not(.edit-mode)>hui-view-container{padding-top:0!important;padding-bottom:0!important;--app-h:100dvh;--app-top:var(--safe-area-inset-top,0px);--app-bottom:var(--safe-area-inset-bottom,0px)}`;
const rootOf = (el) => {
  let n = el, panel = false;
  while (n) {
    n = n.parentNode || n.host;
    if (!n) break;
    if (n.localName === "hui-panel-view") panel = true;
    if (n.localName === "hui-root") return panel && n.shadowRoot ? n : null;
  }
  return null;
};
// The phone apps colour the strip behind the status bar from the theme; this makes them read it again.
const tell = (hass) => {
  try { const ext = hass && hass.auth && hass.auth.external; if (ext && ext.fireMessage) { ext.fireMessage({ type: "theme-update" }); return true; } } catch (e) { /* not inside a companion app */ }
  return !!hass;
};
function applyChrome(root, hass) {
  const k = root.__kit; if (!k || !k.els.length) return;
  if (hass) k.hass = hass;
  if (!root.shadowRoot.getElementById(STYLE_ID)) { const st = document.createElement("style"); st.id = STYLE_ID; st.textContent = CHROME_CSS; root.shadowRoot.appendChild(st); }
  const tint = k.els[k.els.length - 1].__kitTint || BG, html = document.documentElement;
  let changed = false;
  for (const v of TINT_VARS) {
    const cur = html.style.getPropertyValue(v).trim();
    if (cur === tint) continue;
    if (cur !== k.set) k.vars[v] = cur;   // not a colour set here earlier: it is Home Assistant's own
    html.style.setProperty(v, tint); changed = true;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && meta.content !== tint) { if (meta.content !== k.set) k.meta = meta.content; meta.content = tint; changed = true; }
  k.set = tint;
  if (changed || !k.told) k.told = tell(k.hass);
}
const chrome = {
  // From connectedCallback. `keepHeader` leaves Home Assistant's toolbar alone (card option ha_header).
  on(el, { tint = BG, keepHeader = false } = {}) {
    const root = keepHeader ? null : rootOf(el);
    if (!root) return false;
    el.__kitTint = el.__kitTint || tint;
    if (el.__kitRoot !== root) {
      el.__kitRoot = root;
      const k = root.__kit || (root.__kit = { els: [], vars: {}, meta: null, set: null, told: false, hass: null });
      if (!k.els.includes(el)) k.els.push(el);
    }
    applyChrome(root, el.__kitHass);
    return true;
  },
  // From disconnectedCallback.
  off(el) {
    const root = el.__kitRoot; if (!root) return;
    el.__kitRoot = null;
    const k = root.__kit; if (!k) return;
    k.els = k.els.filter((x) => x !== el);
    if (k.els.length) { applyChrome(root); return; }   // another app is still on the page
    const st = root.shadowRoot.getElementById(STYLE_ID); if (st) st.remove();
    const html = document.documentElement;
    for (const v of TINT_VARS) {
      if (html.style.getPropertyValue(v).trim() !== k.set) continue;   // Home Assistant has set its own since
      if (k.vars[v]) html.style.setProperty(v, k.vars[v]); else html.style.removeProperty(v);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && meta.content === k.set && k.meta) meta.content = k.meta;
    root.__kit = null;
    tell(k.hass);
  },
  // On every state update: Home Assistant re-applies its theme now and then, which resets the colours.
  keep(el, hass) { if (hass) el.__kitHass = hass; if (el.__kitRoot) applyChrome(el.__kitRoot, hass); },
  // This app's own colour for the strip behind the status bar; the app shown last decides.
  tint(el, color) { el.__kitTint = color; if (el.__kitRoot) applyChrome(el.__kitRoot); },
  front(el) { const k = el.__kitRoot && el.__kitRoot.__kit; if (!k) return; k.els = k.els.filter((x) => x !== el).concat(el); applyChrome(el.__kitRoot); },
  active(el) { const r = el.__kitRoot; return !!(r && r.isConnected && r.shadowRoot.getElementById(STYLE_ID) && !(r.lovelace && r.lovelace.editMode)); },
  edit(el) { const r = el.__kitRoot; if (r && r.lovelace && r.lovelace.setEditMode) r.lovelace.setEditMode(true); },
};

/* ------------------------------------------------------------------ changing a page in place */
// Make `target`'s children match `html` while keeping every element that is still wanted. What stays keeps its
// scroll position, its focus and its place on screen, so a state change animates (a button changing colour) instead
// of the whole page being built again. Elements pair up by tag and by `data-key` (or id) where one is given.
function morph(target, html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  morphKids(target, t.content);
}
const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute("data-key") || n.id || null : null);
const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);
function morphKids(pa, pb) {
  let a = pa.firstChild, b = pb.firstChild;
  while (b) {
    const next = b.nextSibling;
    if (a && same(a, b)) { patch(a, b); a = a.nextSibling; }
    else {
      let hit = null;
      if (keyOf(b) != null) for (let x = a; x; x = x.nextSibling) if (same(x, b)) { hit = x; break; }
      if (hit) { pa.insertBefore(hit, a); patch(hit, b); }
      else pa.insertBefore(b, a);
    }
    b = next;
  }
  while (a) { const n = a.nextSibling; pa.removeChild(a); a = n; }
}
function patch(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  const tag = a.localName;
  if (tag === "input") {
    // What the page says the value is, unless someone is typing in the box right now.
    if (a.type === "checkbox" || a.type === "radio") a.checked = b.hasAttribute("checked");
    else if (b.hasAttribute("value") && a.value !== b.getAttribute("value") && !(a.getRootNode().activeElement === a && a.type !== "range")) a.value = b.getAttribute("value");
    return;
  }
  if (tag === "textarea") { if (a.getRootNode().activeElement !== a && a.value !== b.textContent) a.value = b.textContent; return; }
  if (a.hasAttribute("data-keep")) return;   // the app looks after what is inside (a frame, a list it fills itself)
  morphKids(a, b);
  if (tag === "select") { const o = [...a.options].find((x) => x.hasAttribute("selected")); if (o && a.value !== o.value) a.value = o.value; }
}

/* ------------------------------------------------------------------ moving between pages */
// Show `next` in `stage` instead of what is there. kind: "push" (a step deeper: in from the right), "pop" (back),
// "fade" (sideways, a tab), "none". Pages are `.page` elements stacked in the stage (PAGE_CSS). The new page can be
// used at once; the old one is removed when it has left the screen.
function swapPage(stage, next, kind = "fade") {
  const prev = [...stage.children].filter((c) => c !== next && !c.__leaving);
  if (kind === "pop" && prev.length) stage.insertBefore(next, prev[0]); else stage.appendChild(next);
  if (kind === "none" || !prev.length || !stage.isConnected || reduced() || !next.animate) { for (const p of [...stage.children]) if (p !== next) p.remove(); return; }
  const slide = kind === "push" || kind === "pop", time = slide ? 340 : 200;
  for (const p of prev) {
    p.__leaving = true; p.style.pointerEvents = "none"; p.setAttribute("aria-hidden", "true");
    const frames = kind === "push" ? [{ transform: "none", opacity: 1 }, { transform: "translateX(-24%)", opacity: 0.3 }]
      : kind === "pop" ? [{ transform: "none" }, { transform: "translateX(100%)" }] : [{ opacity: 1 }, { opacity: 0 }];
    if (kind === "pop") p.classList.add("over");
    const an = p.animate(frames, { duration: slide ? time : 110, easing: slide ? EASE : "ease-out", fill: "forwards" });
    an.onfinish = an.oncancel = () => p.remove();
  }
  if (kind === "push") next.classList.add("over");
  const an = next.animate(kind === "push" ? [{ transform: "translateX(100%)" }, { transform: "none" }]
    : kind === "pop" ? [{ transform: "translateX(-24%)", opacity: 0.3 }, { transform: "none", opacity: 1 }]
      : [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: time, easing: EASE });
  an.onfinish = an.oncancel = () => next.classList.remove("over");
}
// A short entrance for something that just changed (the bar's title when the page under it changes).
function nudge(el, kind = "fade") {
  if (!el || !el.animate || reduced()) return;
  const dx = kind === "push" ? 14 : kind === "pop" ? -14 : 0;
  el.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "none" }], { duration: 240, easing: EASE });
}

/* ------------------------------------------------------------------ the top bar and the tab bar */
// One bar for every screen of every app: same height, the button, the mark and the title in the same places.
//   nav   { icon, act, label, back? }   the round button on the left (menu, all apps, or back), or null
//   mark  { image } or { icon, color }  the app's logo, or the page's own icon
//   end   html for the right-hand side
function bar({ nav, mark, title, end = "", cls = "" }) {
  const left = nav ? `<button class="nb ${nav.back ? "back" : ""}" data-act="${esc(nav.act)}" aria-label="${esc(nav.label)}"><ha-icon icon="${esc(nav.icon)}"></ha-icon></button>` : `<span class="nb none"></span>`;
  const m = !mark ? "" : mark.image ? `<span class="mark img"><img src="${esc(mark.image)}" alt=""></span>`
    : `<span class="mark" style="--c:${esc(mark.color || "#e9cfb0")}"><ha-icon icon="${esc(mark.icon)}"></ha-icon></span>`;
  return `<header class="bar ${cls}">${left}${m}<h1>${esc(title)}</h1><div class="end">${end}</div></header>`;
}
const BAR_CSS = `
.bar{flex:none;height:52px;display:flex;align-items:center;padding:0 14px 0 6px;position:relative;z-index:2}
.bar .nb{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:50%;color:var(--mute,#a7b4d2);--mdc-icon-size:24px;transition:background .15s,transform .12s}
.bar .nb.none{width:10px}
.bar button.nb:active{background:var(--card,#13264a);transform:scale(.92)}
.bar .nb.back{color:var(--accent,#e9cfb0);--mdc-icon-size:30px}
.bar .mark{width:30px;height:30px;border-radius:9px;flex:none;margin:0 10px 0 2px;display:grid;place-items:center;overflow:hidden;background:color-mix(in srgb,var(--c) 20%,transparent);color:var(--c);--mdc-icon-size:18px}
.bar .mark.img{background:none;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.bar .mark img{width:100%;height:100%;object-fit:cover;display:block}
.bar h1{flex:1;min-width:0;margin:0;font-size:20px;line-height:26px;font-weight:650;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar .end{flex:none;display:flex;align-items:center;gap:8px;margin-left:10px}
.bar::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:var(--line,rgba(167,180,210,.14));opacity:0;transition:opacity .2s}
.bar.lift::after{opacity:1}
.wx{display:flex;align-items:center;gap:6px;background:var(--card,#13264a);border-radius:99px;height:36px;padding:0 13px 0 10px;font-size:15px;font-weight:600;--mdc-icon-size:19px;color:var(--ink,#f4f1ea);flex:none}
.wx ha-icon{color:#ffcf70}
`;
// The tab bar at the bottom: tabs is [[key, label, icon]]. The pill behind the chosen tab slides to it.
function tabs(list, current) {
  const i = Math.max(0, list.findIndex((t) => t[0] === current));
  return `<nav class="tabs" style="--n:${list.length};--i:${i}"><i class="ind"></i>${list.map(([k, l, ic]) => `<button class="${k === current ? "on" : ""}" data-act="tab" data-v="${esc(k)}" aria-current="${k === current ? "page" : "false"}"><ha-icon icon="${esc(ic)}"></ha-icon><span>${esc(l)}</span></button>`).join("")}</nav>`;
}
const TABS_CSS = `
.tabs{flex:none;position:relative;display:grid;grid-template-columns:repeat(var(--n),1fr);gap:2px;background:#0d1a36;border-top:1px solid #1d3157;padding:6px 8px calc(6px + var(--app-bottom,0px));z-index:2}
.tabs .ind{position:absolute;left:8px;top:6px;height:50px;width:calc((100% - 16px - (var(--n) - 1) * 2px) / var(--n));border-radius:14px;background:var(--card,#13264a);transform:translateX(calc(var(--i) * (100% + 2px)));transition:transform .32s ${EASE}}
.tabs button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:50px;border-radius:14px;font-size:11px;font-weight:600;color:var(--mute,#a7b4d2);--mdc-icon-size:22px;transition:color .15s}
.tabs button.on{color:var(--ink,#f4f1ea);font-weight:700}.tabs button.on ha-icon{color:var(--accent,#e9cfb0)}
.tabs button:active ha-icon{transform:scale(.9)}.tabs ha-icon{transition:transform .12s}
@media (prefers-reduced-motion:reduce){.tabs .ind{transition:none}}
`;
// The pages of an app: a stage between the bar and the tab bar, one page on it at a time (two while one leaves).
const PAGE_CSS = `
.stage{flex:1;min-height:0;position:relative;overflow:hidden}
.page{position:absolute;inset:0;display:flex;flex-direction:column;background:var(--bg,${BG})}
.page.over{z-index:1;box-shadow:-18px 0 40px rgba(0,0,0,.4)}
.scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
`;
// A short message over the page, above the tab bar: `<div class="toast">…</div>` inside the app's column.
const TOAST_CSS = `
@keyframes kit-toast{from{opacity:0;translate:0 10px}to{opacity:1;translate:0 0}}
.toast{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(84px + var(--app-bottom,0px));z-index:5;width:max-content;max-width:calc(100% - 32px);display:flex;align-items:center;gap:10px;background:var(--ink,#f4f1ea);color:var(--bg,${BG});padding:10px 16px;border-radius:22px;font-size:14px;line-height:1.3;font-weight:650;text-align:center;box-shadow:0 8px 26px rgba(0,0,0,.45);animation:kit-toast .24s ${EASE}}
`;

/* ------------------------------------------------------------------ asking */
// A question on a sheet that comes up from the bottom of the screen (a box in the middle on a wide one), in place of
// the browser's own "OK / Cancel" box.  ask(el, { title, text, ok, cancel, danger, input: { value, type, inputmode } })
// resolves to true or false; with `input`, to what was typed, or null when cancelled.
function ask(host, { title, text = "", ok = "OK", cancel = "Cancel", danger = false, input = null } = {}) {
  return new Promise((resolve) => {
    const root = host.shadowRoot || host, wrap = document.createElement("div"), still = reduced();
    // With a keyboard coming up, the box sits near the top, where the keyboard cannot cover it.
    const box = !!input || window.matchMedia("(min-width: 700px)").matches;
    wrap.className = `kit-ask ${input ? "typed" : ""}`;
    wrap.innerHTML = `<style>${ASK_CSS}</style><div class="shade"></div>
      <div class="sheet" role="alertdialog" aria-modal="true" aria-label="${esc(title)}"><h4>${esc(title)}</h4>${text ? `<p>${esc(text)}</p>` : ""}
        ${input ? `<input type="${esc(input.type || "text")}" value="${esc(input.value ?? "")}" ${input.inputmode ? `inputmode="${esc(input.inputmode)}"` : ""} maxlength="${Number(input.maxlength) || 80}" autocomplete="off" autocapitalize="sentences" aria-label="${esc(title)}">` : ""}
        <div class="btns"><button class="no">${esc(cancel)}</button><button class="yes ${danger ? "danger" : ""}">${esc(ok)}</button></div></div>`;
    root.appendChild(wrap);
    const sheet = wrap.querySelector(".sheet"), shade = wrap.querySelector(".shade"), field = wrap.querySelector("input");
    let done = false;
    const close = (result) => {
      if (done) return; done = true;
      document.removeEventListener("keydown", onKey, true);
      const end = () => { wrap.remove(); resolve(result); };
      if (still || !sheet.animate) { end(); return; }
      shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: "forwards" });
      sheet.animate(box ? [{ transform: "none", opacity: 1 }, { transform: "scale(.96)", opacity: 0 }] : [{ transform: "none" }, { transform: "translateY(105%)" }], { duration: 170, easing: "ease-in", fill: "forwards" }).onfinish = end;
    };
    const yes = () => close(input ? field.value : true), no = () => close(input ? null : false);
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); no(); } else if (e.key === "Enter" && input) { e.preventDefault(); yes(); } };
    document.addEventListener("keydown", onKey, true);
    wrap.querySelector(".yes").addEventListener("click", () => { haptic(danger ? "medium" : "light"); yes(); });
    wrap.querySelector(".no").addEventListener("click", no);
    shade.addEventListener("click", no);
    wrap.addEventListener("click", (e) => e.stopPropagation());   // the app under the sheet does not get these taps
    if (!still && sheet.animate) {
      shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      sheet.animate(box ? [{ transform: "scale(.94)", opacity: 0 }, { transform: "none", opacity: 1 }] : [{ transform: "translateY(105%)" }, { transform: "none" }], { duration: 320, easing: EASE });
    }
    if (field) { field.focus(); field.select(); } else wrap.querySelector(danger ? ".no" : ".yes").focus({ preventScroll: true });
  });
}
const ASK_CSS = `
.kit-ask{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;font-family:${FONT};-webkit-user-select:none;user-select:none;-webkit-font-smoothing:antialiased}
.kit-ask *{box-sizing:border-box}
.kit-ask .shade{position:absolute;inset:0;background:rgba(3,8,20,.64)}
.kit-ask .sheet{position:relative;width:100%;max-width:520px;background:#16294f;color:#f4f1ea;border-radius:26px 26px 0 0;padding:24px 20px calc(18px + var(--app-bottom,env(safe-area-inset-bottom,0px)));box-shadow:0 -10px 40px rgba(0,0,0,.45)}
.kit-ask h4{margin:0;font-size:19px;font-weight:680;letter-spacing:-.01em;line-height:1.25;text-transform:none;color:#f4f1ea}
.kit-ask p{margin:8px 0 0;font-size:15px;line-height:1.45;color:#a7b4d2}
.kit-ask input{display:block;width:100%;margin:16px 0 0;height:50px;border-radius:14px;border:0;outline:0;background:#0d1b3a;color:#f4f1ea;font:inherit;font-size:17px;padding:0 14px;-webkit-user-select:text;user-select:text}
.kit-ask input:focus{box-shadow:0 0 0 2px #e9cfb0}
.kit-ask .btns{display:flex;gap:10px;margin-top:22px}
.kit-ask button{flex:1;min-height:50px;margin:0;padding:0 14px;border:0;border-radius:99px;font:inherit;font-size:16px;font-weight:650;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s,filter .12s}
.kit-ask button:active{transform:scale(.97);filter:brightness(1.12)}
.kit-ask button:focus-visible{outline:2px solid #e9cfb0;outline-offset:2px}
.kit-ask .no{background:#1c3566;color:#f4f1ea}
.kit-ask .yes{background:#e9cfb0;color:#12203c}
.kit-ask .yes.danger{background:#ff9a8f;color:#3d0a0a}
.kit-ask.typed{align-items:flex-start;padding:calc(var(--app-top,env(safe-area-inset-top,0px)) + 11vh) 16px 0}
.kit-ask.typed .sheet{border-radius:24px;padding-bottom:20px}
@media (min-width:700px){.kit-ask{align-items:center;padding:0 16px}.kit-ask .sheet{border-radius:24px;padding-bottom:22px}}
`;
return { FONT, EASE, haptic, openMenu, goHome, sidebarHidden, hosted, chrome, ask, morph, swapPage, nudge, bar, BAR_CSS, PAGE_CSS, TOAST_CSS };
})();
/* ===== end of app-kit.js ===== */

const VERSION = "1.26.0";
// The repository the card is published from. The catalogue (catalog.json) and the cover art (art/<track file>.jpg)
// are looked for beside this file first (HERE), then in that repository through a public CDN.
const REPO = "redi2001/hatch-rest-card";
const CDN = `https://cdn.jsdelivr.net/gh/${REPO}@${VERSION}/`;
const HERE = (() => { try { return new URL(".", import.meta.url).href; } catch (e) { return ""; } })();
// Kept in each helper script's description: a script that does not say this is from an earlier version and is written anew.
const SCRIPT_REV = "helper v12";
const SOUNDS = [
  ["Heartbeat", "mdi:heart-pulse"], ["Stream", "mdi:waves"], ["Pink Noise", "mdi:sine-wave"],
  ["Dryer", "mdi:tumble-dryer"], ["Ocean", "mdi:wave"], ["Wind", "mdi:weather-windy"],
  ["Rain", "mdi:weather-rainy"], ["Birds", "mdi:bird"], ["Crickets", "mdi:grass"],
  ["Brahms", "mdi:piano"], ["Twinkle", "mdi:star-four-points"], ["Rockabye", "mdi:cradle"],
];
const SOUND_ICON = Object.fromEntries(SOUNDS);
// "Basics" = the sounds the Rest+ app itself offers, plus the lullabies, each tied to the file Hatch really
// uses for it (from Hatch's library listing). `stock` is an option of the firmware's sound selector (SOUNDS
// above, the first-generation Rest set); `file` is a path on the SD card. Ocean, Rain and Birds in the Rest+
// app are newer recordings than the selector's, so the selector's versions are kept as CLASSICS under Sleep.
const BASICS = [
  { name: "White Noise", icon: "mdi:sine-wave", stock: "Pink Noise" },
  { name: "Ocean", icon: "mdi:wave", file: "/Sleep_Sounds/Crashing_Ocean_Waves_20210412.wav" },
  { name: "Rain", icon: "mdi:weather-rainy", file: "/Sleep_Sounds/Steady_Rain_20210412.wav" },
  { name: "Birds", icon: "mdi:bird", file: "/Sleep_Sounds/Morning_Birds_20210412.wav" },
  { name: "Wind", icon: "mdi:weather-windy", stock: "Wind" },
  { name: "Water", icon: "mdi:waves", stock: "Stream" },
  { name: "Dryer", icon: "mdi:tumble-dryer", stock: "Dryer" },
  { name: "Heartbeat", icon: "mdi:heart-pulse", stock: "Heartbeat" },
  { name: "Fan", icon: "mdi:fan", file: "/Sleep_Sounds/FanNoise_20191122.wav" },
  { name: "Thunderstorm", icon: "mdi:weather-lightning-rainy", file: "/Sleep_Sounds/Thunderstorm_20210412.wav" },
  { name: "Brahms Lullaby", icon: "mdi:piano", stock: "Brahms" },
  { name: "Twinkle", icon: "mdi:star-four-points", stock: "Twinkle" },
  { name: "Rockabye", icon: "mdi:cradle", stock: "Rockabye" },
  { name: "Crickets", icon: "mdi:grass", stock: "Crickets" },
];
const CLASSICS = [["Ocean (older recording)", "Ocean"], ["Rain (older recording)", "Rain"], ["Birds (older recording)", "Birds"]];
// The file behind each selector option, used to find its cover art.
const STOCK_FILE = {"Heartbeat": "001_heartbeat.wav", "Stream": "002_waterstreamsmallclose16.wav", "Pink Noise": "003_pinknoise16.wav", "Dryer": "004_dryerclothes16.wav", "Ocean": "005_oceanwaves16.wav", "Wind": "006_wind16.wav", "Rain": "007_rain16.wav", "Birds": "009_birdschorus16.wav", "Crickets": "010_crickets16.wav", "Brahms": "011_brahms16.wav", "Twinkle": "013_twinkle16.wav", "Rockabye": "014_rockabye16.wav"};
// Cover art: one picture per track, named after the track's file name plus ".jpg", in the folder `art/` next to the
// catalogue that was found, or the one card option `art_base` names ("" for none). NO_ART: files with no picture.
let ART_BASE = "", NO_ART = new Set();
const artBase = (v) => { const s = String(v || "").trim(); return !s ? "" : s.endsWith("/") ? s : `${s}/`; };
const hasArt = (file) => !!(ART_BASE && file);
const artUrl = (file) => `${ART_BASE}${encodeURIComponent(file)}.jpg`;
const artImg = (file, cls) => `<img class="${cls}" loading="lazy" decoding="async" alt="" src="${esc(artUrl(file))}">`;
const STOCK_LABEL = Object.fromEntries(BASICS.filter((b) => b.stock).map((b) => [b.stock, b.name]).concat(CLASSICS.map(([n, o]) => [o, n])));
// The Hatch's sound list ("Stock Sound") comes in two forms. Before firmware 2026.12.63 its choices are the
// first-generation names above (SOUNDS), and Ocean, Rain and Birds are the older recordings. From 2026.12.63 its
// choices are the names this app shows (BASICS, then CLASSICS) and it says what plays, whoever started it.
// `sel` is the select's state object. stockKeyOf: the library entry a choice stands for ("" for none of them);
// stockShown: the choice as people read it.
const listNamesFiles = (sel) => !!(sel && sel.attributes && Array.isArray(sel.attributes.options) && sel.attributes.options.includes("White Noise"));
const stockKeyOf = (sel) => {
  if (!sel || !sel.state || sel.state === "None") return "";
  if (!listNamesFiles(sel)) return `stock:${sel.state}`;
  const b = BASICS.find((x) => x.name === sel.state), c = CLASSICS.find(([n]) => n === sel.state);
  return b ? (b.stock ? `stock:${b.stock}` : `hatch-library://${b.file}`) : c ? `stock:${c[1]}` : "";
};
const stockShown = (sel) => (listNamesFiles(sel) ? sel.state : STOCK_LABEL[sel.state] || sel.state);
// Library tracks that are NOT on the card: [file, title, seconds, group, narrator or author]. They are played
// from an address instead. STREAM_BASE is Hatch's own server; card option `stream_base` names another one.
// The list comes with the catalogue (loadCatalog).
let STREAMS = [];
// Color handling.
// What the LEDs get. The original firmware multiplies a color's four numbers (red, green, blue, white, 0-65535 each)
// by one brightness factor and puts them on the LEDs as they are, each channel up to its own cap (the written notes on
// on the original firmware). This firmware's night light applies ESPHome's curve (gamma 2.8 on
// brightness x channel), so a number is sent as v ^ (1 / 2.8) (toEsp) and reaches the LEDs as v again: the same mix.
// Which numbers. The ones Hatch's own app sends a Rest+ for each named color: read from the state
// Hatch's cloud keeps for a Hatch on its original firmware, while each color was tapped in Hatch's app (LIBRARY).
// They are not the ones in Hatch's public color list (content/v1/fetchByProduct?product=riot: Orange EEAA00 + 33 %
// white, Yellow FFF750 + 33 % white ...), which this app used at first: put straight on a Rest+'s LEDs those
// make Orange a yellow and Yellow nearly white, as a side-by-side with an original one showed.
// Everything the app stores and sends is what Home Assistant's rgbw_color takes ("ESPHome space").
const GAMMA = 2.8;
const toEsp = (c) => c.map((v) => Math.round(255 * Math.pow(Math.max(0, Math.min(255, v)) / 255, 1 / GAMMA)));
const fromEsp = (c) => c.map((v) => Math.round(255 * Math.pow(Math.max(0, Math.min(255, v)) / 255, GAMMA)));
// Each named light: its name, the four numbers Hatch's app sends (0-65535), and the color Hatch's app paints its
// swatch with (the tint of the picture in Hatch's color list), which is what is drawn here.
const LIBRARY = [
  /*LIBRARY-BEGIN*/
  ["White", [0, 0, 0, 65535], "#ffffff"], ["Red", [65535, 0, 0, 0], "#fa5353"], ["Orange", [65535, 20560, 0, 0], "#ff862f"],
  ["Yellow", [65535, 53456, 0, 0], "#ffd700"], ["Green", [0, 65535, 0, 0], "#00e677"], ["Sky", [0, 52171, 65535, 0], "#8beaff"],
  ["Blue", [0, 0, 65535, 0], "#4b93ff"], ["Purple", [43433, 0, 65535, 0], "#c76cff"], ["Pink", [65535, 0, 38550, 0], "#df3e8b"],
  /*LIBRARY-END*/
];
const COLORS = LIBRARY.map(([n, c, swatch]) => [n, toEsp(c.map((v) => v / 257)), swatch]);
// Dreamy Rainbow, as the original firmware plays it (read out of that firmware): red for 1 s, then to green over
// 25 s, to blue over 25 s, back to red over 25 s, and round again, each a fade in a straight line per channel. The
// Hatch plays it itself: its night light has a "Rainbow" switch, a touch ring item or schedule saved with it starts
// it again, and it ends when the light is turned off or given another color. The app only turns the switch on and
// off; RAINBOW[0] is the color it starts on.
const RAINBOW = [[255, 0, 0, 0], [0, 255, 0, 0], [0, 0, 255, 0]].map(toEsp);
const RAINBOW_CSS = "linear-gradient(180deg,#8a3cff,#2f6bff,#22d37a,#ffd84a,#ff8a2a,#ff3b3b)";
// The night light's other effects, played by the Hatch itself (firmware with the "Light Effect" select: None, Rainbow,
// Candle, Ocean, Breathing). A step keeps one as `effect`; the rainbow stays `rainbow: true`, as items saved before
// have it. Candle and Ocean bring their own colors; Breathing is the step's color swelling and fading.
const CANDLE_CSS = "radial-gradient(circle at 50% 70%,#ffe9a8,#ff9a2a 50%,#b93b0a)", OCEAN_CSS = "linear-gradient(180deg,#1436c9,#14a3ad,#46d69c)", BREATH_CSS = "radial-gradient(circle,var(--c) 30%,transparent 72%)", SOUND_CSS = "url(data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%2024%2024%27%20fill=%27none%27%20stroke-linecap=%27round%27%20stroke-linejoin=%27round%27%3E%3Cg%20stroke=%27%230008%27%20stroke-width=%273.6%27%3E%3Cpath%20d=%27M4%209.5h3l4.5-4v13l-4.5-4H4z%27/%3E%3Cpath%20d=%27M15%209a4.2%204.2%200%200%201%200%206M17.8%206.5a8%208%200%200%201%200%2011%27/%3E%3C/g%3E%3Cg%20stroke=%27%23fff%27%20stroke-width=%271.8%27%3E%3Cpath%20d=%27M4%209.5h3l4.5-4v13l-4.5-4H4z%27%20fill=%27%23fff%27/%3E%3Cpath%20d=%27M15%209a4.2%204.2%200%200%201%200%206M17.8%206.5a8%208%200%200%201%200%2011%27/%3E%3C/g%3E%3C/svg%3E) center/62% no-repeat,var(--c)";
const AURORA_CSS = "linear-gradient(180deg,#22d36a,#19b3c9,#8a3cff)", SUNSET_CSS = "linear-gradient(180deg,#ff8a2a,#ff3b7a,#8a3cd9)", TWINKLE_CSS = "radial-gradient(circle at 30% 32%,#fff 0 9%,transparent 10%),radial-gradient(circle at 68% 62%,#fff 0 7%,transparent 8%),var(--c)";
// [name, its own colors as CSS ("" for an effect in the light's own color), how a dot in the light's color shows it],
// in the order they are offered. (The same table as the Hatch's own page's: the editor is drawn from it.)
const FX = { rainbow: ["Rainbow", RAINBOW_CSS], candle: ["Candle", CANDLE_CSS], ocean: ["Ocean", OCEAN_CSS], aurora: ["Aurora", AURORA_CSS], sunset: ["Sunset", SUNSET_CSS],
  breathing: ["Breathing", "", BREATH_CSS], twinkle: ["Twinkle", "", TWINKLE_CSS], sound: ["With the sound", "", SOUND_CSS] };
// Effects in the light's own color: a new color keeps them going.
const OWN_FX = ["breathing", "twinkle", "sound"];
const setFx = (s, k) => { s.rainbow = k === "rainbow"; if (FX_MORE.includes(k)) s.effect = k; else delete s.effect; };
const fxCss = (k, rgbw, swatch) => (FX[k] && FX[k][1] ? `background:${FX[k][1]}` : OWN_FX.includes(k) ? `--c:${cssColor(rgbw)};background:${k === "sound" && swatch ? SOUND_CSS : k === "twinkle" ? TWINKLE_CSS : BREATH_CSS}` : `--c:${cssColor(rgbw)}`);
// Sounds on the Hatch's SD card beyond the 12 the firmware lists. They are played by address
// (hatch-library:///folder/file). KINDS are the groups the sound browser shows.
const KINDS = ["Basics", "Sleep", "Stories", "Music", "Meditation", "Wake-ups", "My recordings"];
// Folder, then the group assumed for files the catalogue doesn't know. Tracks a Hatch downloaded for its own
// routines can be anything, so those are guessed from the file name (guessKind).
// "/Recordings" holds what people put on the card themselves (a story read aloud): their own group, and a
// recording's title is its file name. A Hatch takes one on its own page; from here it goes through Home Assistant to
// the Hatch in pieces, or, to a firmware without those actions, by way of Home Assistant's media folder, which the
// Hatch fetches it from (_addRecording).
const LIB_DIRS = [["/Sleep_Sounds", 1], ["/RestMini_Sounds", 3], ["/Restore_Sounds", 4], ["/Downloaded", null], ["/Recordings", 6]];
const REC_DIR = "/Recordings", REC_KIND = 6, REC_D = 4, REC_HA_MAX = 10 * 1024 * 1024;   // Home Assistant takes uploads up to 10 MB; in pieces that much is some three minutes of sending, and it is held whole in the page meanwhile
const REC_SOURCE_MAX = 100 * 1024 * 1024;   // the largest file the browser is asked to decode (what it makes of it is far smaller)
const guessKind = (file) => (/TTR|Morning|Wake|Rise|Alarm/i.test(file) ? 5 : /Noise|Rain|Creek|Ocean|Wind|Water|Fan|Storm|Stream|Wave/i.test(file) ? 1
  : /Stor(y|ies)|Tale/i.test(file) ? 2 : /Meditat|Breath|Calm|Relax/i.test(file) ? 4 : 3);
// Not sounds: Hatch's silent placeholder, a test tone, an empty file and two factory test files some cards carry.
// File name -> [title, seconds, group (index into KINDS), narrator or author]. Kept in catalog.json, never in this file:
// { "catalog": { file: [title, seconds, group, by] }, "streams": [[file, title, seconds, group, by]], "no_art": [file] }.
// It is read from beside this file, then from the CDN, or from the address card option `catalog_url` names.
// Until it is there (and for a file it doesn't know) a card file is listed under a name made from its file name
// (prettyName), in the group of its folder (LIB_DIRS, guessKind), with no length.
let CATALOG = {}, CAT_REV = 0, CAT_KEY = null, CAT_BASE = "";
const loadCatalog = (urls) => {
  const key = urls.join(" ");
  if (!urls.length || CAT_KEY === key) return Promise.resolve(false);
  CAT_KEY = key;
  const take = (j, url) => {
    const data = soundCatalog(j || {});
    CATALOG = data.catalog;
    STREAMS = data.streams;
    NO_ART = data.noArt;
    CAT_BASE = url.split("?")[0].replace(/[^/]*$/, "");
    CAT_REV++;
    return true;
  };
  const attempt = (n) => (n >= urls.length ? Promise.resolve(false)
    : fetch(urls[n], { credentials: urls[n].startsWith(CDN) ? "omit" : "same-origin" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => take(j, urls[n])).catch(() => attempt(n + 1)));
  return attempt(0).then((got) => { if (!got) CAT_KEY = null; return got; });
};
// Fallback for a file the catalogue doesn't know (for example a track another unit downloaded).
const prettyName = (file) => {
  let s = file.replace(/\.[a-z0-9]+$/i, "").replace(/_\d{8}$/, "").replace(/^(Be)?RIOT_?/, "").replace(/^TFB_/, "").replace(/_?(CG|MF)V\d+\b/g, "").replace(/_?SMA_\d+/g, "");
  const rise = /TTR/.test(s);
  s = s.replace(/TTR/g, "").replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  return rise ? `${s} (time to rise)` : s;
};
const fmtLen = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} hr${Math.round((sec % 3600) / 60) ? ` ${Math.round((sec % 3600) / 60)} min` : ""}` : sec >= 60 ? `${Math.round(sec / 60)} min` : "");
/* PAGE-PART-BEGIN archive.js: shared sound list rules */
// Small inline icons for the long sound lists (hundreds of rows; lighter than an icon element per row).
const svgIcon = (d) => `<svg class="f" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;   // a filled picture (the page's own are line drawings: svg.f)
const I_STAR = svgIcon("M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z");
const I_STAR_O = svgIcon("M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z");
const I_PLAY = svgIcon("M8 5v14l11-7z");
const I_NOTE = svgIcon("M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z");
const LIB_SKIP = /^(noSound\.wav|153_testcomplete16\.wav|Yin_for_Quiet_Mind_20200303\.mp3|2\.wav|Test1\.wav)$/i;
const STREAM_BASE = "https://images.hatchbaby.com/content/windDowns/";
// A stream is a single file under the configured source. The browser never fetches the audio.
function soundCatalog(j) {
  const row = (r) => [String(r[0] ?? ""), Number(r[1]) || 0, Math.min(KINDS.length - 1, Math.max(0, Math.round(Number(r[2]) || 0))), String(r[3] ?? "")];
  const catalog = Object.create(null);
  for (const [file, r] of Object.entries(j.catalog || {})) {
    if (Array.isArray(r) && r[0]) catalog[file] = row(r);
  }
  const streams = (Array.isArray(j.streams) ? j.streams : [])
    .filter((r) => Array.isArray(r) && typeof r[0] === "string" && /^[a-z0-9_-][a-z0-9_.-]*$/i.test(r[0]) && r[1])
    .map((r) => [r[0], ...row(r.slice(1))]);
  return { catalog, streams, noArt: new Set((Array.isArray(j.no_art) ? j.no_art : []).map(String)) };
}

// Near-duplicates kept out of the lists: [archived, kept instead, why]. An id is a path on the card, "stock:<name>" for one
// of the twelve built-in sounds, or the file name of a streamed track. A sound is only archived on a Hatch that has the
// one kept instead, so nothing disappears from a Hatch whose card holds less.
const ARCHIVE = [
  ["/Restore_Sounds/Amber_20201201.mp3", "/RestMini_Sounds/Amber_20201201.mp3", "copy"],
  ["/Restore_Sounds/Pinchon_20201201.mp3", "/RestMini_Sounds/Pinchon_20201201.mp3", "copy"],
  ["/Restore_Sounds/SameMoon_20201201.mp3", "/RestMini_Sounds/SameMoon_20201201.mp3", "copy"],
  ["/Restore_Sounds/LightHailVirginia_20200228.mp3", "/RestMini_Sounds/LightHailVirginia_20200228.mp3", "copy"],
  ["/Restore_Sounds/DimondSandBeach_20200228.mp3", "/RestMini_Sounds/DimondSandBeach_20200228.mp3", "copy"],
  ["/Restore_Sounds/WoodlandSavannaAustralia_20201201.mp3", "/RestMini_Sounds/WoodlandSavannaAustralia_20201201.mp3", "copy"],
  ["/Restore_Sounds/RiverRainforestThailand_20201201.mp3", "/RestMini_Sounds/RiverRainforestThailand_20201201.mp3", "copy"],
  ["/Restore_Sounds/PortlandCityscape_20201201.mp3", "/RestMini_Sounds/PortlandCityscape_20201201.mp3", "copy"],
  ["/Restore_Sounds/Aperture_20201201.mp3", "/RestMini_Sounds/Aperture_20210211.mp3", "older"],
  ["/Restore_Sounds/ByTheAshTree_20201201.mp3", "/RestMini_Sounds/ByTheAshTree_20210211.mp3", "older"],
  ["/Restore_Sounds/Body_Scan_For_Ease_20200106.mp3", "/Restore_Sounds/Body_Scan_For_Ease_20200229.mp3", "older"],
  ["/Sleep_Sounds/Big_Singing_Bowl_20200115.wav", "/Sleep_Sounds/Big_Singing_Bowl_20191220.wav", "noart"],
  ["/Sleep_Sounds/Fireplace_20200303.wav", "/Sleep_Sounds/Fireplace_20191220.wav", "noart"],
  ["/Sleep_Sounds/Brown_Noise_2_20210412.wav", "/Sleep_Sounds/Brown_Noise_20191220.wav", "noart"],
  ["/Downloaded/RIOT_BrownNoise_CGV3_20240115.wav", "/Sleep_Sounds/Brown_Noise_20191220.wav", "noart"],
  ["/Sleep_Sounds/Hair_Dryer_2_20210412.wav", "/Sleep_Sounds/Hair_Dryer_20191220.wav", "noart"],
  ["/Sleep_Sounds/Pink_Noise_2_20210412.wav", "/Sleep_Sounds/Pink_Noise_20121220.wav", "noart"],
  ["/Sleep_Sounds/Vacuum_20210412.wav", "/Sleep_Sounds/Vacuum_Cleaner_20191220.wav", "noart"],
  ["/RestMini_Sounds/KindnessForAllEvenYou_20210324.mp3", "/Restore_Sounds/KindnessforEveryoneEvenYourself_20201201.mp3", "noart"],
  ["/RestMini_Sounds/RestWellLittleOne_20210324.mp3", "/Restore_Sounds/RestWellLittleOne_20201201.mp3", "noart"],
  ["/RestMini_Sounds/TwoMinutesForYou_20210324.mp3", "/Restore_Sounds/TwoMinutesforYou_20201201.mp3", "noart"],
  ["stock:Ocean", "/Sleep_Sounds/Crashing_Ocean_Waves_20210412.wav", "basic"],
  ["stock:Rain", "/Sleep_Sounds/Steady_Rain_20210412.wav", "basic"],
  ["stock:Birds", "/Sleep_Sounds/Morning_Birds_20210412.wav", "basic"],
  ["/Sleep_Sounds/Water_Seawaves_20191223.wav", "/Sleep_Sounds/Crashing_Ocean_Waves_20210412.wav", "name"],
  ["/Sleep_Sounds/White_Noise_20191220.wav", "stock:Pink Noise", "name"],
  ["Amber_60m_20210801.mp3", "/RestMini_Sounds/Amber_20201201.mp3", "loop"],
  ["Aperture_60m_20210801.mp3", "/RestMini_Sounds/Aperture_20210211.mp3", "loop"],
  ["AwakenTheWorld_60m_20210801.mp3", "/Restore_Sounds/AwakeTheWorld_20201201.mp3", "loop"],
  ["ByTheAshTree_60m_20210801.mp3", "/RestMini_Sounds/ByTheAshTree_20210211.mp3", "loop"],
  ["Pinchon_60m_20210801.mp3", "/RestMini_Sounds/Pinchon_20201201.mp3", "loop"],
  ["SameMoon_60m_20210801.mp3", "/RestMini_Sounds/SameMoon_20201201.mp3", "loop"],
];
const WHY = { copy: "The same file is on the card twice", older: "An older version of the same track", noart: "A second recording, without artwork",
  basic: "The older recording of a Basics sound", name: "Shares its name with a Basics sound", loop: "An hour-long loop of a track on the card, which repeats anyway" };

function soundArchive(map, keyOf) {
  const gone = new Map();
  for (const [id, keep, why] of ARCHIVE) {
    const x = map.get(keyOf(id)), k = map.get(keyOf(keep));
    if (x && k) gone.set(keyOf(id), { name: x.name, why: WHY[why], kept: k.name === x.name ? "" : k.name });
  }
  const rows = [...gone.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return { gone, rows };
}

function archiveLine(arch, open, action, esc) {
  return `${arch.length ? `<div class="line"><span class="two">Archive<small>${arch.length} near-duplicate${arch.length === 1 ? "" : "s"} kept out of the lists</small></span><button class="small" ${action}="archui" aria-expanded="${!!open}">${open ? "Hide" : "Show"}</button></div>
        ${open ? `<ul class="arch">${arch.map((x) => `<li><b>${esc(x.name)}</b><small>${esc(x.why)}${x.kept ? ` · kept: ${esc(x.kept)}` : ""}</small></li>`).join("")}</ul>
        ` : ""}` : ""}`;
}

function filterSounds(all, kind, query, stars) {
  const q = query.trim().toLowerCase();
  const byName = (x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" });
  if (q) return all.filter((x) => `${x.name} ${x.who} ${KINDS[x.kind]}`.toLowerCase().includes(q)).sort(byName);
  if (kind === "star") return all.filter((x) => stars.has(x.key || x.uri)).sort(byName);
  return all.filter((x) => x.kind === Number(kind));
}

function soundRows(list, { action, choose, query, kind, stars, mark, preview, playing, picture, recordingMenu, menu }) {
  const letters = !query && list.length > 40, mixed = query || kind === "star";
  let out = `<p class="count">${list.length} ${list.length === 1 ? "sound" : "sounds"}</p>`, letter = "";
  for (const x of list) {
    if (letters) {
      const initial = (x.name[0] || "").normalize("NFD")[0] || "";
      const next = /[a-z]/i.test(initial) ? initial.toUpperCase() : "#";
      if (next !== letter) { letter = next; out += `<div class="letter">${letter}</div>`; }
    }
    const key = x.key || x.uri, star = stars.has(key);
    const sub = [fmtLen(x.sec), x.who, x.stream ? "streams" : "", mixed ? KINDS[x.kind] : ""].filter(Boolean).join(" · ");
    const active = choose && (preview?.job?.key === key || (playing === key && preview?.onSpeaker(playing)));
    const showMenu = recordingMenu && x.rec;
    const expanded = menu === "c" + key;
    out += `<div class="prow ${x.rec ? "rec" : ""} ${mark === key ? "sel" : ""}">
      <button class="pmain" ${action}="${action === "data-a" ? "sound" : "pick"}" data-v="${esc(key)}"><span class="pth">${choose ? I_NOTE : I_PLAY}${picture(x)}</span>
      <span class="ptxt"><span class="pt">${esc(x.name)}</span>${sub ? `<span class="ps">${esc(sub)}</span>` : ""}</span></button>
      ${choose ? `<button class="iconbtn" ${action}="preview" data-v="${esc(key)}" aria-label="${active ? "Stop" : "Play"} ${esc(x.name)} on ${preview?.hatch ? "the Hatch" : "this device"}">${active ? preview.job?.loading ? '<span class="pvwait"></span>' : svgIcon("M6 6h12v12H6z") : I_PLAY}</button>` : ""}
      <button class="iconbtn star ${star ? "on" : ""}" ${action}="star" data-v="${esc(key)}" aria-label="${star ? "Remove the star from" : "Star"} ${esc(x.name)}" aria-pressed="${star}">${star ? I_STAR : I_STAR_O}</button>
      ${showMenu ? `<button class="iconbtn" ${action}="menu" data-v="c${esc(key)}" aria-label="More for ${esc(x.name)}" aria-expanded="${expanded}">${I.dots}</button>
        ${expanded ? `<div class="menu"><button ${action}="recname" data-v="${esc(key)}">${I.pencil}Rename</button>
        <button class="danger" ${action}="recdel" data-v="${esc(key)}">${I.trash}Delete</button></div>` : ""}` : ""}</div>`;
  }
  return out;
}
/* PAGE-PART-END archive.js */
/* PAGE-PART-BEGIN preview.js: shared sound previews */
// Shared by the page and the card. Each new picker starts on this device. The level belongs to
// the picker, never to the step. A failed local preview must never switch on a room speaker.
class SoundPreview {
  constructor(volume, read, redraw, say) {
    this.volume = volume;
    this.read = read;
    this.redraw = redraw;
    this.say = say;
    this.hatch = false;
    this.job = null;
  }
  controls(action) {
    const phone = '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18.5h2"/></svg>';
    const lamp = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4.3 18 6 6Q6.4 3 12 3t6 3l1.7 12Q20.1 21 12 21t-7.7-3Z"/><path d="M5 15q7 2 14 0M7 5q5 2 10 0"/></svg>';
    const option = (h, text) => `<button class="${this.hatch === h ? "on" : ""}" ${action}="preview-to" data-v="${h ? "hatch" : "local"}" aria-pressed="${this.hatch === h}">${text}</button>`;
    return `<div class="previewctl"><div class="destrow"><span>Preview on</span>
      <div class="seg mini" role="group" aria-label="Preview on">${option(false, phone + "This device")}${option(true, lamp + "Hatch")}</div></div>
      ${this.hatch ? `<div class="levels"><span>${this.volume ? I.vol : I.mute}</span>
        <input type="range" min="0" max="100" value="${this.volume}" style="--p:${this.volume}%" data-k="preview-vol" aria-label="Preview volume on Hatch">
        <output>${this.label()}</output></div>` : ""}</div>`;
  }
  label() { return this.volume ? this.volume + "%" : "Muted · 0%"; }
  slide(input) {
    this.volume = Number(input.value);
    input.parentNode.querySelector("output").textContent = this.label();
    input.parentNode.querySelector("span").innerHTML = this.volume ? I.vol : I.mute;
  }
  onSpeaker(playing) { return this.hatch && !!playing && playing === this.speakerKey; }
  select(value) {
    this.stop();
    this.hatch = value === "hatch";
  }
  stop() {
    const job = this.job;
    if (!job) return;
    this.job = null;
    clearTimeout(job.timer);
    document.removeEventListener("visibilitychange", job.hide);
    window.removeEventListener("pagehide", job.end);
    if (job.ctx) job.ctx.close().catch(() => {});
    if (job.audio) {
      job.audio.pause();
      job.audio.removeAttribute("src");
      job.audio.load();
    }
  }
  async play(key, uri, stream, onHatch) {
    const repeat = this.job?.key === key;
    this.stop();
    if (repeat) { this.redraw(); return; }
    if (this.hatch) {
      if (!this.volume) return this.say("Preview muted");
      this.speakerKey = key;
      return onHatch(this.volume);
    }
    const job = this.job = { key, loading: true };
    const current = () => this.job === job;
    job.end = () => { if (current()) { this.stop(); this.redraw(); } };
    job.hide = () => { if (document.hidden) job.end(); };
    const fail = (msg) => { if (current()) { job.end(); this.say(msg || "Preview unavailable on this device"); } };
    document.addEventListener("visibilitychange", job.hide);
    window.addEventListener("pagehide", job.end);
    job.timer = setTimeout(() => fail("Preview timed out"), 15000);
    this.redraw();
    try {
      if (stream) {
        // Only catalogue streams use the browser's media player. Never send a library path to a server.
        const a = job.audio = new Audio();
        a.onended = job.end;
        a.onerror = () => fail();
        a.referrerPolicy = "no-referrer";
        a.src = uri;
        await a.play();
        if (!current()) return;
        job.loading = false;
        clearTimeout(job.timer);
        job.timer = setTimeout(job.end, 5000);
        this.redraw();
        return;
      }
      if (!uri || !uri.startsWith("hatch-library:///")) return fail();
      // Resume in the tap handler, before waiting for the first chunk (mobile browsers).
      const ctx = job.ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();
      const bytes = new Uint8Array(96000);
      let offset = 0, rate, queued = 0, end = 0;
      while (current()) {
        const piece = await this.read({ op: "preview", uri, offset });
        if (!current()) return;
        if (piece.error) return fail(piece.error.includes("does not know") ? "Update the Hatch for device previews" : piece.error);
        const raw = atob(piece.data);
        if (rate == null) rate = piece.rate;
        if (rate !== piece.rate || !Number.isInteger(rate) || (rate !== 0 && (rate < 8000 || rate > 48000)) ||
            !raw.length || raw.length > 3000 || offset + raw.length > bytes.length) return fail();
        for (let i = 0; i < raw.length; i++) bytes[offset++] = raw.charCodeAt(i);
        const last = piece.next === -1;
        if (!last && (piece.next !== offset || raw.length !== 3000 || offset === bytes.length)) return fail();
        // Queue mono chunks while the rest arrives. MP3 frames need a contiguous prefix to decode.
        if (!last && (!rate || (!queued && offset < 9000))) continue;
        let buffer;
        if (rate) {
          buffer = ctx.createBuffer(1, offset - queued, rate);
          const samples = buffer.getChannelData(0);
          for (let i = 0; i < samples.length; i++) {
            const u = bytes[queued++] ^ 255, value = (((u & 15) * 8 + 132) << ((u >> 4) & 7)) - 132;
            samples[i] = (u & 128 ? -value : value) / 32768;
          }
        } else buffer = await ctx.decodeAudioData(bytes.slice(0, offset).buffer);
        if (!current()) return;
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.connect(ctx.destination);
        if (last) node.onended = job.end;
        const start = Math.max(end, ctx.currentTime);
        node.start(start, 0, Math.min(5, buffer.duration));
        end = start + buffer.duration;
        if (job.loading) { job.loading = false; this.redraw(); }
        if (last) return;
      }
    } catch (_) { fail(); }
  }
}
/* PAGE-PART-END preview.js */
const I_VOL = svgIcon("M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z");
const TIMERS = [15, 30, 60, 90, 120];
// Fades, as the original firmware did them: every volume change takes 400 ms and the light glides between colors.
const FADE = 1, FADE_OFF = 2, VOL_FADE_MS = 400, VOL_STEPS = 5, VOL_FLOOR = 0.02;
const I_PAUSE = svgIcon("M6 5h4v14H6zm8 0h4v14h-4z");

// The color to draw for a light. One of the named lights: Hatch's own swatch (what comes back from the Hatch can be
// a step off what was sent, hence "close to"). Anything else, such as a color from the slider: worked out from its mix.
const cssColor = (c) => {
  if (!c) return "#ffe1b0";
  const named = COLORS.find(([, k]) => k.every((v, i) => Math.abs(v - (c[i] || 0)) <= 3));
  if (named) return named[2];
  const [r, g, b, w = 0] = fromEsp(c);
  if (!r && !g && !b) return w ? "#ffffff" : "#2b3460";
  const mix = (x) => Math.round(x + (255 - x) * (w / 255) * 0.75); // matches the swatches Hatch shows
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
};
const hueToRgbw = (h) => {
  const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1)))); };
  return toEsp([f(5), f(3), f(1), 0]);
};
const rgbwToHue = (c) => {
  if (!c) return 30;
  const [r, g, b] = fromEsp(c), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 30;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
};
const fmtTime = (t) => {
  const [h, m] = String(t).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
// 3:07, 1:02:45: where a story is and how long it runs.
const fmtClock = (sec) => {
  const t = Math.max(0, Math.round(sec)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
};
// The battery in the header: a plain outline with the level in it.
const battSvg = (pct, bolt) => { const n = Math.round(pct), wide = n > 99, x = bolt ? (wide ? 11.4 : 11) : 14; return `<svg class="bat" viewBox="0 0 31 15" aria-hidden="true"><rect class="bo" width="28" height="15" rx="4.6"/><svg width="${((28 * Math.max(8, Math.min(100, pct))) / 100).toFixed(1)}" height="15"><rect class="lv" width="28" height="15" rx="4.6"/></svg><rect class="bn" x="29.2" y="4.6" width="1.8" height="5.8" rx=".9"/><text x="${x}" y="11.3"${bolt && wide ? ' class="s"' : ""}>${n}</text>${bolt ? `<path class="bz" d="M${wide ? 23.6 : 22.4} 2.6l-3.5 5.6h2.5l-.9 4.2 3.7-5.8h-2.6z"/>` : ""}</svg>`; };
// Minutes of charging from a shown level until it reads full, by the rates the Hatch raises the level with while it
// charges (half a percent a minute up to 80 %, a twentieth from there, up to 99). An estimate.
const fullMin = (n) => (n >= 99 ? 0 : n >= 80 ? (99 - n) / 0.05 : (80 - Math.max(0, n)) / 0.5 + 19 / 0.05);
// "40 min", "6 h 30 min": an estimate is not told to the minute.
const fmtAbout = (min) => { const m = min < 90 ? Math.max(5, Math.round(min / 5) * 5) : Math.round(min / 30) * 30; return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };
const fmtMin = (n) => (n >= 60 ? `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ""}` : `${n} min`);
const fmtDur = (steps) => {
  const total = steps.reduce((a, s) => a + (s.minutes || 0), 0), forever = steps.some((s) => !s.minutes);
  const base = !total ? "Stays on" : forever ? `${fmtMin(total)}, then stays on` : fmtMin(total);
  return steps.length > 1 ? `${steps.length} steps · ${base}` : base;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A Hatch on another Home Assistant, worked by way of this one: every request goes through a relay integration
// (hatch_relay; used only when card option `relay` names the other places), which passes Hatch requests on and
// refuses anything else.
// `view` looks like the `hass` object the rest of the app reads, so the app works a far Hatch as it works a near one.
class FarSite {
  constructor(card, name, label) { this.card = card; this.name = name; this.label = label || name; this.view = null; this.err = ""; this.at = 0; this.regAt = 0; this.busy = false; this.reg = null; }
  _relay(body) { return this.card._home.callApi("POST", "hatch_relay/call", { site: this.name, ...body }); }
  rest(method, path, body) { return this._relay({ rest: { method, path: String(path).replace(/^\/?(api\/)?/, ""), body } }); }
  ws(msg) { return this._relay({ ws: msg }).then((r) => { if (r && r.success === false) throw (r.error || r); return r && "result" in r ? r.result : r; }); }
  soon() { this.at = 0; }
  async poll(force) {
    if (this.busy) return; this.busy = true;
    try {
      if (force || !this.reg || Date.now() - this.regAt > 300000) {
        const [ents, devs, svc, cfg] = await Promise.all([this.ws({ type: "config/entity_registry/list" }), this.ws({ type: "config/device_registry/list" }),
          this.rest("GET", "services"), this.rest("GET", "config").catch(() => ({}))]);
        if (!Array.isArray(ents) || !Array.isArray(devs) || !Array.isArray(svc)) throw new Error("no answer");
        const services = {}; for (const d of svc) services[d.domain] = { ...(services[d.domain] || {}), ...d.services };
        this.reg = { entities: Object.fromEntries((ents || []).map((e) => [e.entity_id, e])), devices: Object.fromEntries((devs || []).map((d) => [d.id, d])), services, config: cfg || {} };
        this.regAt = Date.now();
      }
      const list = await this.rest("GET", "states"), home = this.card._home;
      if (!Array.isArray(list)) throw new Error("no answer");
      const view = { states: Object.fromEntries((list || []).map((x) => [x.entity_id, x])), entities: this.reg.entities, devices: this.reg.devices, services: this.reg.services,
        config: { ...((home && home.config) || {}), ...this.reg.config }, user: home && home.user, language: home && home.language, locale: home && home.locale, far: this.name,
        callService: (d, sv, data, target) => this.rest("POST", `services/${d}/${sv}`, { ...(data || {}), ...(target || {}) }).then((r) => { this.soon(); return r; }),
        callApi: (m, p, b) => this.rest(String(m).toUpperCase(), p, b),
        callWS: (m) => this.ws(m) };
      this.view = view; this.err = "";
    } catch (err) {
      // Said plainly in the list: the link or the other server is down, or this server has no relay.
      const st = err && (err.status_code || err.status);
      this.err = st === 404 ? "this server has no relay" : st === 403 ? "only an administrator can see them" : "no answer from there";
    } finally { this.at = Date.now(); this.busy = false; }
  }
}
/* HATCH-MODEL-BEGIN
 * The app's rules without the page: the lists as the Hatch gives and takes them, the playlists' automation, dates
 * in Home Assistant's time zone, which states a screen depends on, the names of what the app keeps in Home Assistant.
 * Nothing between the two markers touches the page, `window` or Home Assistant, so the tests run it by itself:
 * hatch-model.js cuts this block out of this file (see README.md, "Tests"). */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const DAYS = [["sun", "S"], ["mon", "M"], ["tue", "T"], ["wed", "W"], ["thu", "T"], ["fri", "F"], ["sat", "S"]];
// The picture of each group of Settings: the Hatch's own page's.
const SET_ICON = { get clock() { return I.clock; }, get lock() { return I.lock; }, get sound() { return I.vol; }, get updates() { return I.get; }, get about() { return I.info; }, get recent() { return I.list; } };
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// The light effects a step can keep besides the rainbow, and the one a step has ("" for none).
const FX_MORE = ["candle", "ocean", "aurora", "sunset", "breathing", "twinkle", "sound"];
const fxOf = (s) => (!s.light_on ? "" : s.rainbow ? "rainbow" : FX_MORE.includes(s.effect) ? s.effect : "");
// The file name a recording gets on the card, as the Hatch itself would clean it (sd_cache/recordings.h): plain
// letters, digits, space, dash and underscore, at most 48, then .mp3 or .wav. "" when it is neither by name.
const recName = (given) => {
  const m = /\.(mp3|wav)$/i.exec(given);
  if (!m) return "";
  const stem = given.slice(0, -4).split(/[\\/]/).pop().replace(/\./g, " ").replace(/[^A-Za-z0-9 _-]/g, "").replace(/ +/g, " ").replace(/^ /, "").slice(0, 48).replace(/ $/, "");
  return `${stem || "Recording"}.${m[1].toLowerCase()}`;
};
// A name the card does not have yet: "<title> 2", "<title> 3"... `have`: the names there now, in lower case.
const recTarget = (name, have) => {
  const dot = name.lastIndexOf(".");
  let target = name;
  for (let n = 2; have.has(target.toLowerCase()); n++) target = `${name.slice(0, dot).slice(0, 48 - String(n).length - 1).replace(/ $/, "")} ${n}${name.slice(dot)}`;
  return target;
};
// A recording passes through Home Assistant's media folder under a name of its own, "hatch-recording-<time in
// base 36>.<ext>", and is taken away when the Hatch has it. One left behind (the page was closed meanwhile) is
// removed the next time recordings are read, once it is older than any address signed for it can still be good.
const REC_TEMP = /^hatch-recording-([0-9a-z]+)\.(mp3|wav)$/, REC_TEMP_KEEP_MS = 20 * 60000;
const recTempName = (now, ext) => `hatch-recording-${Number(now).toString(36)}.${ext}`;
const staleRecordings = (children, now) => (children || []).filter((c) => {
  const m = c && REC_TEMP.exec(String(c.title || "")), made = m ? parseInt(m[1], 36) : NaN;
  return !!m && !!c.media_content_id && Number.isFinite(made) && now - made > REC_TEMP_KEEP_MS;
}).map((c) => c.media_content_id);
// How long the Hatch may take to fetch a recording (at most 10 MB, over the home network) before it is called off.
const REC_FETCH_MAX_MS = 5 * 60000;
// A recording in pieces (the Hatch's actions recording_begin, recording_piece, recording_finish, recording_cancel;
// firmware: sd_cache/recording_pieces.h). REC_PIECE is the most one piece holds unless the Hatch names less: 6144
// bytes are 8192 letters of base64, a quarter of the largest message the Hatch reads. The file's CRC-32 goes with
// the first call, as eight hex digits, and the Hatch compares it at the end.
const REC_PIECE = 6144, REC_CALL_MS = 20000, REC_RETRY_MS = 500, REC_WAIT_MS = 100, REC_WAITS = 100;
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crcHex = (bytes) => { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, "0"); };
const b64 = (bytes) => { let text = ""; for (let i = 0; i < bytes.length; i += 3072) text += String.fromCharCode(...bytes.subarray(i, i + 3072)); return btoa(text); };
// How large the pieces sent to a Hatch are, from what it said when the transfer began.
const pieceSize = (said) => (Number.isInteger(said) && said >= 3 && said <= REC_PIECE ? said : REC_PIECE);
// Sends `bytes` in pieces. `call(action, data)` asks the Hatch and gives its reply (it may reject: no answer);
// `wait(ms)`; `progress(sent)`; `stop()` throws when the person has cancelled. A piece that did not go in (no
// answer, or the Hatch is somewhere else in the file) is sent once more, from where the Hatch says it is; twice in
// a row ends it. Gives { path } when the file is in place. An error carries `over` when the Hatch has already
// ended the transfer, so that it is not called off again; `id` is on every error once the transfer has begun.
const sendPieces = async ({ call, wait, progress, stop, name, bytes }) => {
  const fail = (text, over, id) => Object.assign(new Error(text), { over: !!over, id });
  const begun = await call("recording_begin", { name, size: bytes.length, crc: crcHex(bytes) });
  if (!begun || begun.error || !begun.transfer) throw fail((begun && begun.error) || "The Hatch said no", true);
  const id = begun.transfer, piece = pieceSize(begun.piece);
  // Where the Hatch is, asked with a piece that holds nothing.
  const where = async () => { const r = await call("recording_piece", { transfer: id, offset: 0, b64: "" }); if (r.error) throw fail(r.error, true, id); return r.next; };
  try {
    for (let at = 0, failed = 0, waits = 0; at < bytes.length;) {
      stop();
      const r = await call("recording_piece", { transfer: id, offset: at, b64: b64(bytes.subarray(at, at + piece)) }).catch(() => null);
      stop();
      if (r && r.error) throw fail(r.error, true, id);
      if (r && r.wait) { if (++waits > REC_WAITS) throw fail("The Hatch's card is too slow", false, id); await wait(REC_WAIT_MS); continue; }
      waits = 0;
      if (r && r.next > at) { at = r.next; failed = 0; progress(at); continue; }
      if (++failed > 1) throw fail("The Hatch stopped answering", false, id);
      await wait(REC_RETRY_MS);
      at = r && Number.isInteger(r.next) ? r.next : await where().catch((e) => { throw e && e.over ? e : fail("The Hatch stopped answering", false, id); });
    }
    for (let waits = 0, failed = 0; ;) {
      stop();
      const r = await call("recording_finish", { transfer: id }).catch(() => null);
      // (An answer that was lost may have been the one that said it is in place: then the Hatch knows of no
      // transfer now, and whoever asked looks whether the file is there.)
      if (r && r.error && failed) return { path: begun.path, unsure: true };
      if (r && r.error) throw fail(r.error, true, id);
      if (r && !r.wait) return { path: r.path || begun.path };
      if (!r && ++failed > 1) throw fail("The Hatch stopped answering", false, id);
      if (r && ++waits > REC_WAITS) throw fail("The Hatch's card is too slow", false, id);
      await wait(r ? REC_WAIT_MS : REC_RETRY_MS);
    }
  } catch (err) {
    throw err && err.id ? err : Object.assign(err instanceof Error ? err : new Error(String(err)), { id });
  }
};
// A recording the Hatch cannot play as it is (a phone's voice memo is AAC, and the Hatch has no decoder for it) is
// decoded by the browser (_toWav) and sent as a WAV file made here: 16-bit PCM, one channel, 16000 samples a second,
// which is what the Hatch's own alarm tone is and what sounds its card came with are. A minute is 1.9 MB. Twenty
// minutes is as much as a phone's browser is asked to hold decoded; the size the file may have can make it less.
const WAV = { rate: 16000, head: 44, minutes: 20 };
// Whether a file goes up as it is: an MP3 or WAV file by its name and by its first bytes (a voice memo renamed to
// .mp3 is still not one). Anything else is decoded and sent as a WAV file.
const recAsIs = (name, head) => {
  const kind = (/\.(mp3|wav)$/i.exec(name) || ["", ""])[1].toLowerCase(), tag = String.fromCharCode(...head.slice(0, 12));
  if (kind === "wav") return tag.startsWith("RIFF") && tag.slice(8) === "WAVE";
  return kind === "mp3" && (tag.startsWith("ID3") || (head[0] === 255 && (head[1] & 224) === 224));
};
// The name the converted file is given: the same title, ending in .wav.
const wavName = (name) => `${name.replace(/\.[a-z0-9]+$/i, "") || "Recording"}.wav`;
// How large the WAV file of a recording that many seconds long is.
const wavSize = (seconds) => WAV.head + 2 * Math.ceil(seconds * WAV.rate);
// The longest recording, in whole minutes, whose WAV file is no larger than `maxBytes`.
const wavMinutes = (maxBytes) => Math.max(0, Math.min(WAV.minutes, Math.floor((maxBytes - WAV.head) / (2 * WAV.rate * 60))));
const wavTooLong = (seconds, maxBytes) => seconds > wavMinutes(maxBytes) * 60;
// Every channel into one: the mean, sample by sample. One channel is given back as it is.
const mixMono = (channels) => {
  if (channels.length === 1) return channels[0];
  const n = channels.length ? Math.min(...channels.map((c) => c.length)) : 0, out = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) out[i] += c[i];
  for (let i = 0; i < n; i++) out[i] /= channels.length;
  return out;
};
// The WAV file of samples between -1 and 1 (louder is cut off at full scale), as bytes. `rate`: samples a second
// (a recording made here is first a file at the microphone's rate).
const wavFile = (samples, rate = WAV.rate) => {
  const data = 2 * samples.length, bytes = new Uint8Array(WAV.head + data), v = new DataView(bytes.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, "RIFF"); v.setUint32(4, 36 + data, true); text(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, 2 * rate, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, "data"); v.setUint32(40, data, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] || 0));
    v.setInt16(WAV.head + 2 * i, Math.round(s < 0 ? s * 32768 : s * 32767), true);
  }
  return bytes;
};
// A recording made here, with this phone's microphone. Its sound comes in pieces: one more piece onto those kept,
// never past `most` samples in all (the piece is copied: the browser uses its buffer again). Gives how many samples
// are kept now.
const takeChunk = (chunks, have, chunk, most) => {
  const keep = Math.max(0, Math.min(chunk.length, most - have));
  if (keep > 0) chunks.push(chunk.slice(0, keep));
  return have + keep;
};
const joinChunks = (chunks) => {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
};
// How long it has been recording, as a clock shows it.
const recClock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, "0")}`;
// The title a recording is offered: "Recording 2026-03-01 19-05" (only what a name on the card may hold).
const recTitle = (d) => { const two = (n) => String(n).padStart(2, "0"); return `Recording ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`; };
// A name on the Hatch holds 32 bytes; it is cut between characters.
const cutName = (s) => {
  const enc = new TextEncoder(); let out = "";
  for (const ch of String(s || "").replace(/[\u0000-\u001f]+/g, " ").trim()) { if (enc.encode(out + ch).length > 32) break; out += ch; }
  return out;
};
const daysMask = (days) => DAYS.reduce((m, [d], i) => m | ((days || []).includes(d) ? 1 << i : 0), 0);
// A slow light at the two ends of a schedule of one step: fade_in, the minutes the light takes to come up at the
// start (a sunrise before it is time to get up), and fade_out, the last minutes over which it goes down while the
// sound stays (a wind-down). Only where there is a light to be slow with, and an end to wind down to.
const slowLight = (x) => { const t = x.steps[0]; return x.steps.length === 1 && !!t.light_on && !fxOf(t); };
const fadeIn = (x) => (slowLight(x) ? Math.min(60, x.fade_in || 0) : 0);
// The wind-down comes after the sunrise: it gets at most what the sunrise leaves of the schedule (the Hatch cuts it the same way).
const fadeOut = (x) => { const t = x.steps[0]; return x.steps.length === 1 && t.light_on && !fxOf(t) && t.minutes ? Math.max(0, Math.min(60, t.minutes - fadeIn(x), x.fade_out || 0)) : 0; };
// The colors of a sunrise while the light comes up: red, orange and amber, then the schedule's own color. Only
// with a slow start.
const sunriseOf = (x) => !!(x.sunrise && fadeIn(x));
// The snooze a wake-up alarm gets unless another is chosen, in minutes (0: no snooze). While such an alarm is on,
// a tap on the top snoozes it and holding the top ends it.
const SNOOZE = 9;

/* ----- dates and times: always Home Assistant's time zone, which is the one its automations and the Hatch run on;
 * the phone's own zone can be another (away from home). ----- */
// The wall clock of time zone `tz` at the moment `at`: { ymd: "2026-03-08", dow: 0-6 (Sunday 0), minute: of the day }.
// A zone the browser does not know falls back to the phone's own.
const zoneNow = (tz, at) => {
  const d = at || new Date(), opt = { hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" };
  let parts;
  try { parts = new Intl.DateTimeFormat("en-US", { ...opt, timeZone: tz || undefined }).formatToParts(d); }
  catch (e) { parts = new Intl.DateTimeFormat("en-US", opt).formatToParts(d); }
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { ymd: `${v.year}-${v.month}-${v.day}`, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v.weekday), minute: (Number(v.hour) % 24) * 60 + Number(v.minute) };
};
const ymdAdd = (ymd, days) => { const [Y, M, D] = ymd.split("-").map(Number); return new Date(Date.UTC(Y, M - 1, D + days)).toISOString().slice(0, 10); };
const ymdDow = (ymd) => { const [Y, M, D] = ymd.split("-").map(Number); return new Date(Date.UTC(Y, M - 1, D)).getUTCDay(); };
const timeMinute = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
// The day ("2026-03-08") this schedule runs next, from `now` (a zoneNow()): today if its time is still to come.
const nextRun = (x, now) => {
  for (let k = 0; k < 8; k++) {
    const day = ymdAdd(now.ymd, k);
    if ((x.days || []).includes(DAYS[ymdDow(day)][0]) && (k > 0 || timeMinute(x.time) > now.minute)) return day;
  }
  return null;
};
// Three things a schedule can have: the sound coming up slowly (sound_in, minutes; off unless chosen), running only
// once (once, with once_date: the day it runs), and leaving out its next run (skip_date). `today` is zoneNow().ymd.
const skipping = (x, today) => !!x.skip_date && x.skip_date >= today;
// A schedule for once whose day has passed (its time, plus a minute) has run.
const onceDone = (x, now) => !!(x.once && x.once_date) && (now.ymd > x.once_date || (now.ymd === x.once_date && now.minute >= timeMinute(x.time) + 1));
// The schedule the Hatch would start next, if one is due within six hours (what schedule_start_next starts), of
// those `usable` passes. Null when there is none.
const nextSched = (scheds, now, usable) => {
  let best = null, wait = 361;
  for (const x of scheds || []) {
    if (!usable(x)) continue;
    for (let ahead = 0; ahead < 2; ahead++) {
      if (!(x.days || []).includes(DAYS[(now.dow + ahead) % 7][0])) continue;
      const until = ahead * 1440 + timeMinute(x.time) - now.minute;
      if (until >= 1 && until < wait) { wait = until; best = x; }
    }
  }
  return best;
};

/* ----- what the app keeps in Home Assistant ----- */
// Their ids, by the Hatch's entity prefix: automation <prefix>_touch_ring, <prefix>_spotify_pulse; script
// <prefix>_sound, _sleep_timer, _library. (<prefix>_sched_<number> was 1.x's: still named, so that what is left of
// those can be read and taken away.) The relay passes a config on only under one of these names
// (custom_components/hatch_relay/policy.py has the same two patterns).
const APP_AUTOMATION = /^(touch_ring|spotify_pulse|sched_\d+)$/, APP_SCRIPT = /^(sound|sleep_timer|library)$/;
const appConfigId = (prefix, kind, id) => { const p = `${prefix}_`; return String(id).startsWith(p) && (kind === "automation" ? APP_AUTOMATION : APP_SCRIPT).test(String(id).slice(p.length)); };
// What a Hatch's firmware can do, from the actions it offers Home Assistant (`esphome`: hass.services.esphome).
const capsOf = (esphome, p) => {
  const e = esphome || {}, has = (...names) => names.every((k) => !!e[`${p}_${k}`]);
  return { snooze: has("routine_snooze"), more: has("more_time"), startNext: has("schedule_start_next"),
    nightSet: has("night_light_set"), nightLight: has("night_light_capture"), clock: has("clock_hold"),
    seek: has("media_seek"), library: has("library_page"), fetch: has("library_fetch"), fetchCancel: has("library_fetch_cancel"),
    pieces: has("recording_begin", "recording_piece", "recording_finish", "recording_cancel"),
    items: has("hatch_request", "hatch_items"), stock: has("hatch_stock") };
};
// Which prefix a Hatch's actions have. The firmware's actions are named after its ESPHome node
// ("esphome.hatch_a1b2c3_hatch_request"); the app finds a Hatch by its entity ids ("select.<prefix>_stock_sound").
// Both start the same until the entity ids are renamed in Home Assistant ("select.nursery_hatch_stock_sound"): then
// the actions are found by the device's own name in the registry (`name`, which a rename in Home Assistant leaves
// alone: that goes in name_by_user), and failing that, when one Hatch is left without actions and one set of Hatch
// actions without a Hatch, those are its. The card option `action_prefix` says it outright: a name, for a single
// Hatch, or { "<entity prefix>": "<action prefix>" }.
// e: hass.services.esphome; hatches: [{ p, name }] of one Home Assistant. Gives { p: prefix }, null where none was found.
const HATCH_ACTIONS = ["hatch_request", "hatch_items", "favorite_play", "favorite_capture", "routine_snooze", "routine_next_step",
  "schedule_set", "schedule_skip", "night_light_toggle", "night_light_set", "clock_hold", "media_seek", "library_page", "more_time"];
const slugOf = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const actionCount = (e, a) => (a ? HATCH_ACTIONS.filter((k) => !!(e || {})[`${a}_${k}`]).length : 0);
// Prefixes with at least three of a Hatch's actions (one alone could be another device's: "send_text" is common).
const hatchActionPrefixes = (e) => {
  const seen = new Set();
  for (const s of Object.keys(e || {})) for (const k of HATCH_ACTIONS) if (s.endsWith(`_${k}`)) seen.add(s.slice(0, -k.length - 1));
  return [...seen].filter((a) => actionCount(e, a) >= 3).sort();
};
const actionPrefixFor = (e, hatches, override) => {
  const out = {}, list = hatches || [];
  const given = (p) => { const v = typeof override === "string" ? (list.length === 1 ? override : "") : override && typeof override === "object" ? override[p] : "";
    return v ? slugOf(String(v)) : ""; };
  for (const h of list) out[h.p] = given(h.p) || [h.p, slugOf(h.name)].find((a) => actionCount(e, a) > 0) || null;
  const lost = list.filter((h) => !out[h.p]), claimed = new Set(Object.values(out)), left = hatchActionPrefixes(e).filter((a) => !claimed.has(a));
  if (lost.length === 1 && left.length === 1) out[lost[0].p] = left[0];
  return out;
};

/* ----- the touch ring and the schedules as the Hatch keeps them ----- */
// The Hatch keeps both lists itself (firmware with the actions hatch_request and hatch_items; capsOf: items): the
// app reads them from the Hatch and changes them there with the requests of the Hatch's own page (ring_save,
// ring_delete, ring_move, sched_save, sched_on, sched_skip, sched_delete). A save stores values: nothing is lit or
// played. What follows turns what the Hatch gives (its /api/items) into the app's items and back without losing
// what the app does not edit: a step keeps its timing as the Hatch has it (`tm`), an item the rest of its plan
// (`pl`), a schedule the length its entry had (`hz`).
// lib: { stockFile: { "Ocean": "005_oceanwaves16.wav", ... }, title(uri) } - the built-in sounds and a sound's title.
const HATCH_STEPS = 3;                                   // the steps one item holds on the Hatch
const STOCK_DIR = "hatch-library:///Rest_Sounds/wav/";   // where the built-in sounds are on the card
const HOLD = 0, TIMER = 1, TRACK = 2, TAP_SNOOZE = 2;    // a step's end and tap, as the Hatch numbers them
const within = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const uriFile = (uri) => { try { return decodeURIComponent(String(uri || "").split(/[?#]/)[0].split("/").pop() || ""); } catch (e) { return ""; } };
const stepFromHatch = (o, timing, lib) => {
  const s = { light_on: !!o.on, rgbw: Array.isArray(o.rgbw) && o.rgbw.length === 4 ? o.rgbw.map((v) => within(v, 0, 255)) : [255, 0, 0, 0], brightness: within(o.b || 30, 1, 100),
    sound: "None", volume: within(o.vol, 0, 100), minutes: null };
  const uri = String(o.uri || ""), file = uriFile(uri);
  const builtIn = uri.startsWith(STOCK_DIR) ? Object.keys(lib.stockFile).find((name) => lib.stockFile[name] === file) : "";
  // A built-in sound this app has no file for is kept by its address and shown by the name the Hatch gives it.
  if (o.stock) { s.sound = String(o.stock); if (uri && !lib.stockFile[s.sound]) s.sound_uri = uri; }
  else if (builtIn) s.sound = builtIn;
  else if (uri) { s.sound_uri = uri; s.sound = lib.title(uri) || file || "Sound"; }
  if (s.light_on && (o.effect === "rainbow" || (o.rainbow && (!o.effect || o.effect === "none")))) s.rainbow = true;
  else if (s.light_on && FX_MORE.includes(o.effect)) s.effect = o.effect;
  if (Number(o.clock) > 0) s.clock = within(o.clock, 1, 100);
  if (o.loop === false) s.loop = false;
  const t = timing || {};
  s.tm = { end: within(t.end, 0, 2), seconds: within(t.seconds, 0, 86400), tap: within(t.tap, 0, 3), fade_seconds: t.fade_seconds == null ? 1 : within(t.fade_seconds, 0, 600) };
  // The name of the event the step sends Home Assistant as it begins (firmware with step_events); none is left out.
  if (typeof t.event === "string") s.tm.event = t.event;
  if (s.tm.end === TIMER && s.tm.seconds > 0) s.minutes = Math.max(1, Math.round(s.tm.seconds / 60));
  return s;
};
const stepToHatch = (s, lib) => {
  const f = fxOf(s), o = { on: !!s.light_on, vol: within(s.volume, 0, 100), effect: f || "none", rainbow: f === "rainbow", clock: within(s.clock, 0, 100),
    uri: s.sound_uri || (s.sound && s.sound !== "None" && lib.stockFile[s.sound] ? STOCK_DIR + lib.stockFile[s.sound] : "") };
  // The color and brightness go with a step whose light is off too: they are the step's, to come back with its light.
  if (s.light_on || Array.isArray(s.rgbw)) { o.rgbw = (s.rgbw || [255, 0, 0, 0]).map((v) => within(v, 0, 255)); o.b = within(s.brightness || 30, 1, 100); }
  if (s.loop === false) o.loop = false;
  return o;
};
// A step's end: after its minutes; with its track, where the Hatch has it so; else it stays on. Seconds that the
// Hatch has and that come to the same minutes are kept as they are.
const timingToHatch = (s, snooze) => {
  const t = s.tm || { end: HOLD, seconds: 0, tap: 0, fade_seconds: 1 }, m = Math.min(1440, Math.max(0, Number(s.minutes) || 0));
  // A tap snoozes in the steps where it snoozed or did the usual; a tap that goes to the next step, or is ignored, stays.
  const out = { end: HOLD, seconds: 0, tap: t.tap === TAP_SNOOZE || !t.tap ? (snooze ? TAP_SNOOZE : 0) : t.tap, fade_seconds: t.fade_seconds == null ? 1 : t.fade_seconds };
  if (typeof t.event === "string" && t.event) out.event = t.event;
  if (m > 0) { out.end = TIMER; out.seconds = t.end === TIMER && Math.max(1, Math.round(t.seconds / 60)) === m ? t.seconds : m * 60; }
  else if (t.end === TRACK) out.end = TRACK;
  return out;
};
const itemFromHatch = (o, lib) => {
  const plan = o.plan || null, x = { name: String(o.name || ""), steps: [stepFromHatch(o, plan && plan.timing, lib)].concat(((plan && plan.extra) || []).map((e) => stepFromHatch(e, e.timing, lib))) };
  if (plan && (plan.child_lock || plan.wait_if_playing)) x.pl = { child_lock: !!plan.child_lock, wait_if_playing: !!plan.wait_if_playing };
  if (plan && plan.wake_alarm) { x.wake_alarm = true; x.snooze_minutes = within(plan.snooze_minutes, 0, 60); }
  return x;
};
// The plan of an item (sched: of a schedule, which alone can be a wake-up alarm or wait while something plays).
// Whether such an alarm can be is the Hatch's to say: one made on its page with several steps stays one.
const planToHatch = (x, sched, lib) => {
  const alarm = !!sched && !!x.wake_alarm, snooze = alarm ? within(x.snooze_minutes == null ? SNOOZE : x.snooze_minutes, 0, 60) : 0, timings = x.steps.map((s) => timingToHatch(s, snooze > 0));
  return { child_lock: !!(x.pl && x.pl.child_lock), wake_alarm: alarm, wait_if_playing: !!(sched && x.pl && x.pl.wait_if_playing), snooze_minutes: snooze, timing: timings[0],
    extra: x.steps.slice(1).map((s, i) => ({ ...stepToHatch(s, lib), timing: timings[i + 1] })) };
};
// The request that stores a touch ring item (i: its place; left out for a new one at the end).
const ringSave = (x, i, lib) => ({ op: "ring_save", ...(i == null ? {} : { i }), name: cutName(x.name), step: stepToHatch(x.steps[0], lib), plan: planToHatch(x, false, lib) });
// The request that stores a schedule (i: its entry; left out for a new one). A schedule of one step has its length
// with its entry, which is what the Hatch winds a light down to and picks up again after a power cut; one of
// several steps ends as its steps say.
const schedSave = (x, i, lib) => {
  const [h, m] = String(x.time).split(":").map(Number), one = x.steps.length === 1, plan = planToHatch(x, true, lib), hz = x.hz || {}, s = x.steps[0];
  let minutes = !one && hz.steps > 1 ? hz.minutes || 0 : 0;
  if (one) {
    const want = Math.min(1440, Math.max(0, Number(s.minutes) || 0)), inPlan = plan.timing.end === TIMER && !hz.minutes && hz.steps === 1 && s.tm && s.tm.end === TIMER;
    // As the Hatch had it: the length in its entry (whatever its plan says besides), or only in its plan.
    if (hz.steps === 1 && hz.minutes === want && want > 0 && s.tm) { minutes = want; plan.timing = { ...plan.timing, end: s.tm.end, seconds: s.tm.seconds }; }
    else if (!inPlan) { minutes = want; if (plan.timing.end === TIMER) plan.timing = { ...plan.timing, end: HOLD, seconds: 0 }; }
  }
  // The slow light is the app's to set where it shows the controls for it (slowLight). A schedule that came from
  // the Hatch outside that (several steps, an effect) and still is keeps what the Hatch had for it.
  const keep = !slowLight(x) && hz.fades && !hz.fades.shown ? hz.fades : null;
  return { op: "sched_save", ...(i == null ? {} : { i }), name: cutName(x.name), h, m, days: daysMask(x.days), minutes, enabled: x.on !== false, step: stepToHatch(s, lib), plan,
    fade_in: keep ? keep.fade_in : fadeIn(x), fade_out: keep ? keep.fade_out : fadeOut(x), sound_in: s.sound !== "None" ? within(x.sound_in, 0, 60) : 0, once: !!x.once,
    sunrise: keep ? keep.sunrise : sunriseOf(x) };
};
const schedFromHatch = (e, lib, now) => {
  const x = itemFromHatch(e, lib), pad = (n) => String(n).padStart(2, "0");
  Object.assign(x, { id: `entry:${e.i}`, entry: e.i, slot: e.slot, time: `${pad(e.h)}:${pad(e.m)}`, days: DAYS.filter((d, k) => e.days & (1 << k)).map(([d]) => d), on: e.enabled !== false,
    fade_in: e.fade_in || 0, fade_out: e.fade_out || 0, sunrise: !!e.sunrise, sound_in: e.sound_in || 0, once: !!e.once, skip: e.skip || 0, hz: { minutes: e.minutes || 0, steps: x.steps.length } });
  x.hz.fades = { fade_in: within(e.fade_in, 0, 60), fade_out: within(e.fade_out, 0, 60), sunrise: !!e.sunrise, shown: slowLight(x) };
  if (x.steps.length === 1 && e.minutes > 0) x.steps[0].minutes = e.minutes;
  // The day its next run is on: what "once" and "skip" are shown with.
  const next = now ? nextRun(x, now) : null;
  if (x.once && next) x.once_date = next;
  if (x.skip && next) x.skip_date = next;
  return x;
};
// Everything the Hatch gave: { ring: [item with i, its place], scheds: [schedule, by time], room, schedRoom, rev,
// stepEvents: whether a step can send an event to Home Assistant }.
const listsFromHatch = (raw, lib, now) => ({
  ring: (raw.ring || []).map((o, i) => (o && o.used ? { ...itemFromHatch(o, lib), i } : null)).filter(Boolean),
  scheds: (raw.scheds || []).map((e) => schedFromHatch(e, lib, now)).sort((a, b) => String(a.time).localeCompare(String(b.time)) || a.entry - b.entry),
  room: Number(raw.room) || 0, schedRoom: !!raw.sched_room, rev: raw.rev, stepEvents: !!raw.step_events });
// The pieces of hatch_items joined: next(offset) gives one reply. A list that changed between two pieces (its
// `rev`) is read again from the start.
const readHatchItems = async (next) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    let text = "", offset = 0, rev = null, again = false;
    for (let n = 0; offset >= 0 && n < 200; n++) {
      const r = await next(offset);
      if (!r || r.status !== 200 || typeof r.data !== "string") throw new Error(hatchError(r) || "The Hatch did not answer");
      if (rev != null && r.rev !== rev) { again = true; break; }
      rev = r.rev; text += r.data; offset = Number.isInteger(r.next) ? r.next : -1;
    }
    if (!again) return JSON.parse(text);
  }
  throw new Error("The Hatch's lists kept changing");
};
// What a reply of hatch_request or hatch_items says went wrong, in the Hatch's own words ("" when nothing did).
const hatchError = (r) => {
  if (!r) return "The Hatch did not answer";
  if (r.status === 200) return "";
  try { return String(JSON.parse(r.body || "{}").error || "") || "The Hatch refused"; } catch (e) { return "The Hatch refused"; }
};

/* ----- playlists, which only Home Assistant can start ----- */
// The Hatch runs its items and schedules itself and cannot start a playlist (Music Assistant). A step's playlist
// is therefore kept in Home Assistant, beside the Hatch's lists and not in them:
//   music = { ring: { "<place>": { name, steps: { "<step>": { uri, name, type, image?, shuffle? } } } }, sched: { "<entry>": the same },
//             lost: [{ kind: "ring" | "sched", name, steps }], left: [{ kind, name, steps }] }
// A playlist belongs to the item of that NAME (the Hatch gives its items no other identity); the place or entry is
// where it was last seen and settles which of two items of one name is meant. `lost`: playlists whose item is not
// on the Hatch under that name any more. They are kept, and named on the screen, until their item is back or
// someone says to forget them: a playlist is never dropped because a list was changed somewhere else. `left` is
// kept the same way and is no playlist: a ring item from 1.x with all its steps, more than the Hatch holds.
const musicOf = (x) => {
  const steps = {};
  x.steps.forEach((s, k) => { if (s.music && s.music.uri) steps[k] = { ...s.music, ...(s.shuffle ? { shuffle: true } : {}) }; });
  return Object.keys(steps).length ? { name: cutName(x.name), steps } : null;
};
const withMusic = (x, kept) => {
  if (!kept || kept.name !== x.name) return x;
  for (const [k, m] of Object.entries(kept.steps || {})) {
    const s = x.steps[k];
    if (!s || !m || !m.uri) continue;
    const { shuffle, ...music } = m;
    s.music = music; if (shuffle) s.shuffle = true;
  }
  return x;
};
// The playlists the items of these lists carry in their steps (what an edit made of them), by place and entry.
const musicFor = (lists) => {
  const out = { ring: {}, sched: {}, lost: [], left: [] };
  for (const it of lists.ring) { const m = musicOf(it); if (m) out.ring[it.i] = m; }
  for (const x of lists.scheds) { const m = musicOf(x); if (m) out.sched[x.entry] = m; }
  return out;
};
// What was kept, laid on the lists as the Hatch has them now: each playlist goes to the item of its name, at the
// place it was kept under if that item is still there, else at the first item of that name that has none; one
// whose name is nowhere goes to `lost`. Made on every read, so a list reordered on the Hatch's page (or by
// someone who cannot write to Home Assistant) is followed.
const k0 = (kept) => kept || {};
const musicMatch = (kept, lists) => {
  const out = { ring: {}, sched: {}, lost: [], left: (k0(kept).left || []).slice() }, k = k0(kept);
  for (const [kind, items, at] of [["ring", lists.ring, (it) => it.i], ["sched", lists.scheds, (x) => x.entry]]) {
    const want = Object.entries(k[kind] || {}).map(([pos, m]) => ({ pos: Number(pos), m }))
      .concat((k.lost || []).filter((l) => l && l.kind === kind).map((l) => ({ pos: null, m: { name: l.name, steps: l.steps } })))
      .filter((w) => w.m && w.m.steps && Object.keys(w.m.steps).length);
    const rest = [];
    for (const w of want) {
      const here = w.pos == null ? null : items.find((x) => at(x) === w.pos);
      if (here && here.name === w.m.name && !out[kind][w.pos]) out[kind][w.pos] = w.m; else rest.push(w);
    }
    for (const w of rest) {
      const there = items.find((x) => x.name === w.m.name && !out[kind][at(x)]);
      if (there) out[kind][at(there)] = w.m;
      else if (!out.lost.some((l) => l.kind === kind && l.name === w.m.name)) out.lost.push({ kind, name: w.m.name, steps: w.m.steps });
    }
  }
  return out;
};
// The automation that starts them: one for a Hatch, under the touch ring's id. It is woken when the Hatch says
// what it is on changed (the favourite, the step of its routine, a schedule it decided to start or that ended; see
// the firmware's "Schedule Decision") and when the top or the bottom button is let go. It then asks the Hatch for
// its lists (hatch_items, piece by piece: MUSIC_PIECES of them at most) and looks up the NAME of what the Hatch is
// on: a playlist is started only for the item it was given to, wherever that item is now, so a list that was
// reordered or changed elsewhere never starts another item's playlist. Only when the Hatch's lists cannot be read
// (no answer, or longer than those pieces) does it go by the place the playlist was kept under. Music that plays
// for a step that is over is stopped. It never starts anything on the Hatch itself.
// o: { device, music, lists, ma, light, speaker, favorite, step, decision, touch, bottom } (entity ids), items (the
// Hatch's action hatch_items, "esphome.<prefix>_hatch_items").
const MUSIC_PIECES = 6;
// A name is kept with "=" before it: Home Assistant reads an automation's variables as values, and a name such as
// "12" would otherwise come back as a number.
const musicKey = (name) => `=${name}`;
const musicConfig = (o) => {
  const list = [], put = (kind, name, slot, m) => list.push({ kind, key: musicKey(name), slot,
    steps: Object.fromEntries(Object.entries(m.steps).map(([k, v]) => [k, { uri: v.uri, type: v.type || "playlist", shuffle: !!v.shuffle }])) });
  for (const it of o.lists.ring) if (o.music.ring[it.i]) put("ring", it.name, it.i, o.music.ring[it.i]);
  for (const x of o.lists.scheds) if (o.music.sched[x.entry]) put("sched", x.name, x.slot, o.music.sched[x.entry]);
  const T = (t) => ({ condition: "template", value_template: `{{ ${t} }}` }), MT = { entity_id: o.ma };
  const pieces = Array.from({ length: MUSIC_PIECES }, (_, n) => `p${n}`);
  // A piece is asked for from where the one before it ended; -1 (a read of the revision alone) once there is no more.
  const read = pieces.map((p, n) => ({ action: o.items, data: { offset: n ? `{{ (${pieces[n - 1]}.next | int(-1)) if (${pieces[n - 1]} is defined and ${pieces[n - 1]} is mapping and ${pieces[n - 1]}.status == 200) else -1 }}` : 0 },
    response_variable: p, continue_on_error: true }));
  // The playlist of what the Hatch is on: `who` is the item in its slot as the Hatch's lists have it.
  const pick = [
    "{% set ns = namespace(text='', ok=true, done=false, rev=none) %}",
    `{% for p in [${pieces.map((p) => `${p} | default(none)`).join(", ")}] %}{% if not ns.done %}`,
    "{% if p is mapping and p.status == 200 and p.data is string and (ns.rev is none or p.rev == ns.rev) %}{% set ns.text = ns.text ~ p.data %}{% set ns.rev = p.rev %}{% if (p.next | int(-1)) < 0 %}{% set ns.done = true %}{% endif %}",
    "{% else %}{% set ns.ok = false %}{% set ns.done = true %}{% endif %}{% endif %}{% endfor %}",
    "{% set who = namespace(read=false, kind='', key='') %}",
    "{% if ns.ok and ns.done and ns.text %}{% set lists = ns.text | from_json %}{% if lists is mapping %}{% set who.read = true %}{% set ring = lists.ring | default([]) %}",
    "{% if slot >= 0 and slot < (ring | length) %}{% if ring[slot].used | default(false) %}{% set who.kind = 'ring' %}{% set who.key = '=' ~ (ring[slot].name | default('')) %}{% endif %}",
    "{% else %}{% for e in (lists.scheds | default([])) %}{% if e.slot == slot %}{% set who.kind = 'sched' %}{% set who.key = '=' ~ (e.name | default('')) %}{% endif %}{% endfor %}{% endif %}{% endif %}{% endif %}",
    "{% set hit = namespace(e=none, exact=false) %}",
    "{% for x in music %}{% if who.read %}{% if x.kind == who.kind and (x.key | string) == who.key and (hit.e is none or (not hit.exact and x.slot == slot)) %}{% set hit.e = x %}{% set hit.exact = (x.slot == slot) %}{% endif %}",
    "{% elif x.slot == slot and hit.e is none %}{% set hit.e = x %}{% endif %}{% endfor %}",
    "{{ hit.e.steps.get(at | string) if hit.e is not none else none }}"].join("");
  return {
    alias: `${o.device}: playlists`, mode: "restart",
    description: "Starts the playlist of the touch ring item or schedule step that the Hatch has begun, through Music Assistant, and stops it when that step is over. The Hatch keeps and runs its touch ring and schedules itself. Managed by the Hatch app.",
    variables: { hatch_meta: { hatch: 1, music: { ring: o.music.ring, sched: o.music.sched, ...((o.music.lost || []).length ? { lost: o.music.lost } : {}), ...((o.music.left || []).length ? { left: o.music.left } : {}) } }, music: list },
    triggers: [{ trigger: "state", entity_id: [o.favorite, o.step], id: "moved", not_from: ["unavailable", "unknown"], not_to: ["unavailable", "unknown"] },
      { trigger: "state", entity_id: o.decision, id: "decided", not_from: ["unavailable", "unknown"], not_to: ["unavailable", "unknown"] },
      { trigger: "state", entity_id: [o.touch, o.bottom], from: "on", to: "off", id: "button" }],
    conditions: [],
    actions: [
      // What woke it, before the wait: a routine that ran out (its step went back to none), and a decision's word.
      { variables: { why: "{{ trigger.id | default('app') }}",
        over: `{{ trigger.id is defined and trigger.id == 'moved' and trigger.entity_id == '${o.step}' and (trigger.to_state.state | int(-1)) < 0 }}`,
        word: "{{ (trigger.to_state.state.split(' ') | last) if (trigger.id is defined and trigger.id == 'decided') else '' }}" } },
      { delay: { milliseconds: 1500 } },
      { variables: { slot: `{{ states('${o.favorite}') | int(-1) }}`, at: `{{ [states('${o.step}') | int(0), 0] | max }}`,
        lit: `{{ is_state('${o.light}', 'on') or is_state('${o.speaker}', 'playing') }}` } },
      ...read,
      { variables: { m: pick } },
      { choose: [
        { conditions: [T("m is not none and lit and not over and why != 'button' and (why != 'decided' or word in ['started', 'early', 'back'])")], sequence: [
          { action: "media_player.shuffle_set", target: MT, data: { shuffle: "{{ m.shuffle }}" }, continue_on_error: true },
          { action: "media_player.repeat_set", target: MT, data: { repeat: "all" }, continue_on_error: true },
          { action: "music_assistant.play_media", target: MT, data: { media_id: "{{ m.uri }}", media_type: "{{ m.type }}", enqueue: "replace" }, continue_on_error: true }] },
        { conditions: [{ condition: "state", entity_id: o.ma, state: "playing" },
          T("not lit or over or (why == 'moved' and m is none) or (why == 'decided' and word in ['ended', 'stopped', 'snoozed'])")], sequence: [
          { action: "media_player.media_stop", target: MT, continue_on_error: true }] },
      ] },
    ],
  };
};

/* ----- the revision of the Hatch's lists ----- */
// The Hatch numbers every state of "the ring, the schedules and their options" (`rev`: in its lists, and alone in a
// read from offset -1). A request that changes them carries the revision the app last read; the Hatch answers 409
// when that is not its own any more, and a request that worked answers with the new one. A Hatch from before this
// ignores the field and answers without one: its requests then go as they always did.
const REV_OPS = new Set(["ring_save", "ring_delete", "ring_move", "sched_save", "sched_delete", "sched_on", "sched_skip"]);
const withRev = (ask, rev) => (REV_OPS.has(ask.op) && Number.isFinite(rev) ? { ...ask, rev } : ask);
// What a reply of hatch_request says: { ok, conflict (409), error (the Hatch's own words), rev (a number, or null) }.
const hatchReply = (r) => {
  let body = {};
  try { body = JSON.parse((r && r.body) || "{}") || {}; } catch (e) { body = {}; }
  const ok = !!r && r.status === 200;
  return { ok, answered: !!r && Number.isFinite(r.status), conflict: !!r && r.status === 409, error: ok ? "" : hatchError(r), rev: typeof body.rev === "number" ? body.rev : null };
};

/* ----- what a screen depends on ----- */
// Entities of a Hatch that change all the time and that no screen draws as they change.
const NOISE = /_(uptime|acceleration_[xyz]|tilt_angle|battery_report_age|wi_fi_signal|touch|[a-z_]*button|memory_free|memory_free_lowest|memory_largest_block|loop_time|media_position|battery_voltage_estimate|hardware_id_voltage|card_free_space|sd_cache_used|sd_cache_files)$/;
// The entities whose state a screen is drawn from: a redraw is due when one of their state objects is replaced.
const watchIds = (...lists) => [...new Set([].concat(...lists).filter((id) => id && !NOISE.test(id)))];
// What the list of Hatches shows of each: light, sound, power, and whether it is in travel mode.
const LIST_SUFFIXES = [["select", "stock_sound"], ["light", "night_light"], ["media_player", "speaker"], ["sensor", "now_playing"], ["sensor", "current_favorite"], ["sensor", "battery"],
  ["binary_sensor", "external_power_present"], ["binary_sensor", "wireless_voltage_present"], ["binary_sensor", "charger_reports_charging"], ["switch", "travel_mode"]];
const changed = (ids, states, seen) => ids.length !== seen.size || ids.some((id) => seen.get(id) !== states[id]);

/* ----- travel mode ----- */
// Travel mode takes a Hatch off the network on purpose, and Home Assistant then only says "unavailable". A Hatch
// that was last seen with travel mode on counts as travelling for TRAVEL_MAX_MS; after that long without a word it
// is shown as offline like any other that does not answer (its battery is long empty, or it is lost).
const TRAVEL_MAX_MS = 10 * 86400e3;
const travelling = (lastOn, now) => Number.isFinite(lastOn) && lastOn > 0 && now - lastOn < TRAVEL_MAX_MS;
// From Home Assistant's history of the switch: when it was last "on" if that is the last thing it said, else 0.
const travelFromHistory = (rows, now) => {
  const said = (rows || []).map((x) => ({ s: x.s !== undefined ? x.s : x.state, t: x.lu !== undefined ? x.lu * 1000 : x.lc !== undefined ? x.lc * 1000 : Date.parse(x.last_updated || x.last_changed || "") }))
    .filter((x) => x.s === "on" || x.s === "off").pop();
  return !said ? null : said.s === "on" ? (Number.isFinite(said.t) ? said.t : now) : 0;
};

/* ----- "Recent" ----- */
// Home Assistant (or the Wi-Fi) reconnecting logs every value again as it was, without the gap: an entry that
// repeats what its entity last showed is not a change and is not listed. A short gap that is logged goes too.
const quietGaps = (ev) => {
  const skip = new Set(), last = {};
  ev.forEach((e, i) => {
    if (!e.entity_id || e.message) return;
    const prev = last[e.entity_id];
    if (e.state === "unavailable" || e.state === "unknown") { last[e.entity_id] = { gap: i, at: e.when, st: prev && prev.st }; return; }
    if (prev && prev.st === e.state && (prev.gap == null || e.when - prev.at < 60)) { skip.add(i); if (prev.gap != null) skip.add(prev.gap); }
    else if (!prev && e.state === "off" && /_toddler_lock$/.test(e.entity_id)) skip.add(i);   // "off" with no "on" before it
    last[e.entity_id] = { st: e.state };
  });
  return ev.filter((e, i) => !skip.has(i));
};

/* ----- markup that carries names from outside (a card's file names, Home Assistant's names) ----- */
// The Basics tiles. `picture(x)` gives the tile's picture as markup, or "" for the icon.
const renderTiles = (list, playing, picture) => `<div class="tiles">${list.map((x) => `<button class="stile ${playing === x.key ? "sel" : ""}" data-act="pick" data-v="${esc(x.key)}"><span class="sic">${I.music}${picture(x)}</span><span>${esc(x.name)}</span></button>`).join("")}</div>`;
// One Hatch in the list. `lamp` is a CSS color, `power` markup made by the app.
const renderDevCard = (d, o) => `<button class="devcard" data-act="open" data-v="${esc(d.p)}"><span class="lamp ${o.on ? "lit" : ""}" style="--c:${esc(o.lamp)}"></span>
        <span class="dn"><b>${esc(d.name)}</b><small>${esc(o.status)}</small></span>${o.power || ""}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`;

/* ---------- the favorites the Hatch's own app left on the card ---------- */
// The original firmware's routine file (RDL_data.ini), handed over by the Hatch in base64 pieces (firmware action
// hatch_stock, from 2026.12.53). The reader below is the Hatch's own page's, line for line
// (esphome/components/hatch_web/page/stock.js in the firmware repository: its layout notes are there).
const STOCK = { ROUTINE: 23, STEP: 0xba0, STEPS_MAX: 10, SERIES_MAX: 20, TRIGGER: 88, RAINBOW: 9997, NEXT_STEP: 0x0200, FULL: 65535 };
// The file's bytes (a Uint8Array) as { version, routines: [{ id, steps }], ring: [id] }. Throws with a plain reason
// for a file that is not one, is cut short, or says more than the firmware ever writes.
function stockRead(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), size = bytes.byteLength;
  const need = (at, n) => { if (at < 0 || at + n > size) throw new Error("The saved favorites are cut short"); };
  const u16 = (at) => (need(at, 2), v.getUint16(at, true)), u32 = (at) => (need(at, 4), v.getUint32(at, true));
  // Ids are 64 bits; those the app gives fit a JavaScript number, and one is written as text so that none is rounded.
  const id = (at) => { need(at, 8); const hi = v.getUint32(at + 4, true), lo = v.getUint32(at, true); return hi ? `${hi.toString(16)}${lo.toString(16).padStart(8, "0")}` : lo.toString(16); };
  const text = (at, max) => { need(at, max); let s = ""; for (let i = 0; i < max && bytes[at + i]; i++) s += String.fromCharCode(bytes[at + i]); return s; };
  const n = u32(0);
  if (n < 2 || n > 32) throw new Error("This is not the original firmware's favorites file");
  const version = text(4, n);
  if (!/^\d+\.\d+\.\d+/.test(version)) throw new Error("This is not the original firmware's favorites file");
  let at = 4 + n;
  const count = u32(at); at += 4;
  if (count > 64) throw new Error("The saved favorites are not readable");
  const routines = [];
  for (let r = 0; r < count; r++) {
    const steps = u16(at + 0x0c), routine = { id: id(at), steps: [] };
    if (steps > STOCK.STEPS_MAX) throw new Error("The saved favorites are not readable");
    at += STOCK.ROUTINE;
    for (let s = 0; s < steps; s++, at += STOCK.STEP) {
      need(at, STOCK.STEP);
      const colours = Math.min(u16(at + 0x30), STOCK.SERIES_MAX), series = [];
      for (let k = 0; k < colours; k++) { const c = at + 0x48 + 12 * k; series.push({ r: u16(c), g: u16(c + 2), b: u16(c + 4), w: u16(c + 6), seconds: u32(c + 8) }); }
      routine.steps.push({ tap: u16(at + 0x06),
        color: { id: u32(at + 0x2c), brightness: u16(at + 0x3a), seconds: u32(at + 0x3c), until: u32(at + 0x44), series },
        sound: { id: id(at + 0x240), volume: u16(at + 0x250), url: text(at + 0x253, 257), seconds: u32(at + 0x354), until: u32(at + 0x464) } });
    }
    routines.push(routine);
  }
  const triggers = u32(at); at += 4;
  if (triggers > 64) throw new Error("The saved favorites are not readable");
  const schedules = [];
  for (let k = 0; k < triggers; k++, at += STOCK.TRIGGER) {
    need(at, STOCK.TRIGGER);
    const start = text(at + 0x10, 20), clock = /(\d{1,2}):(\d{2})/.exec(start.split(" ")[1] || "");
    schedules.push({ days: bytes[at + 0x04] & 127, routine: id(at + 0x08), start, hour: clock ? Number(clock[1]) : bytes[at + 0x4c],
      minute: clock ? Number(clock[2]) : bytes[at + 0x4d], interrupt: bytes[at + 0x55] !== 0 });
  }
  const ringed = u32(at); at += 4;
  if (ringed > 64) throw new Error("The saved favorites are not readable");
  const ring = [];
  for (let i = 0; i < ringed; i++, at += 16) ring.push(id(at));
  return { version, routines, ring, schedules };
}
// The routines in the order of the top ring (those on the ring first, as they stand there; then any others).
function stockInRingOrder(read) {
  const by = new Map(read.routines.map((r) => [r.id, r])), out = [];
  for (const i of read.ring) if (by.has(i)) { out.push(by.get(i)); by.delete(i); }
  return out.concat([...by.values()]);
}
// The file a sound's address names: the last part of its path, without what follows a "?".
const stockFile = (url) => decodeURIComponent(String(url || "").split(/[?#]/)[0].split("/").pop() || "");
// One of the original's steps as a step of this firmware's touch ring. `find(file)` gives the card's address for a
// sound file's name, or "" where the card has none by that name. Gives { step, missing } (missing: a sound's file
// name that the card does not have; the step is then its light alone).
function stockStep(s, find) {
  const pct = (x) => Math.max(0, Math.min(100, Math.round((x * 100) / STOCK.FULL))), byte = (x) => Math.round((x * 255) / STOCK.FULL);
  const c = s.color.series[0], rainbow = s.color.id === STOCK.RAINBOW, lit = s.color.brightness > 0 && (rainbow || (!!c && c.r + c.g + c.b + c.w > 0));
  const file = stockFile(s.sound.url), wanted = s.sound.id !== "0" && !!file, uri = wanted ? find(file) || "" : "";
  // How it ends: with its sound where that is set and there is a sound; else after its time; else when turned off.
  const timed = [s.color, s.sound].filter((x) => x.until === 1 && x.seconds > 0).map((x) => x.seconds);
  const end = uri && s.sound.until === 2 ? 2 : timed.length ? 1 : 0;
  return { step: { on: lit, rgbw: lit && !rainbow ? [byte(c.r), byte(c.g), byte(c.b), byte(c.w)] : [0, 0, 0, 255], b: Math.max(1, pct(s.color.brightness)), rainbow: lit && rainbow,
      effect: lit && rainbow ? "rainbow" : "none", uri, vol: pct(s.sound.volume), clock: 0, loop: end !== 2,
      timing: { end, seconds: end === 1 ? Math.min(86400, Math.max(...timed)) : 0, tap: s.tap === STOCK.NEXT_STEP ? 1 : 0, fade_seconds: 1 } },
    missing: wanted && !uri ? file : "" };
}
// A routine as what "ring_save" takes: its steps, with every step that has neither light nor sound left out. Null
// where nothing is left. `name(step)` names it (the page knows the sounds' titles).
function stockItem(routine, find, name) {
  const made = routine.steps.map((s) => stockStep(s, find)), steps = made.map((m) => m.step).filter((s) => s.on || s.uri);
  if (!steps.length) return null;
  const more = Math.max(0, steps.length - 3);
  steps.length = Math.min(steps.length, 3);
  // The last step has nothing after it: a tap there goes to the next item of the ring.
  steps[steps.length - 1].timing.tap = 0;
  const [step, ...extra] = steps;
  return { name: name(step), step, more, missing: made.map((m) => m.missing).filter(Boolean),
    plan: { child_lock: false, timing: step.timing, extra, wake_alarm: false, wait_if_playing: false, snooze_minutes: 0 } };
}
// One of the original's schedules as what "sched_save" takes: its time and days as they are, and the routine it
// starts made as stockItem() makes a favorite. A routine of one timed step becomes a schedule of that length (the
// schedule ends it, as one made here does); one of several steps keeps each step's own end. Null where it cannot be
// kept: no day (a dated one-time schedule), no time of day, or a routine that is gone or empty.
function stockSchedule(s, read, find, name) {
  if (!s.days || !(s.hour >= 0 && s.hour <= 23 && s.minute >= 0 && s.minute <= 59)) return null;
  const routine = read.routines.find((r) => r.id === s.routine), item = routine ? stockItem(routine, find, name) : null;
  if (!item) return null;
  const timing = item.step.timing, timed = !item.plan.extra.length && timing.end === 1 && timing.seconds > 0;
  const minutes = timed ? Math.max(1, Math.min(1440, Math.round(timing.seconds / 60))) : 0;
  if (timed) { timing.end = 0; timing.seconds = 0; }
  item.plan.wait_if_playing = !s.interrupt;
  return { ...item, h: s.hour, m: s.minute, days: s.days, minutes };
}
// "6:00 AM · Mon to Fri · 60 min": a schedule in a line.
function stockWhen(s) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].filter((_, i) => s.days & (1 << i));
  const days = names.length === 7 ? "Every day" : s.days === 62 ? "Mon to Fri" : s.days === 65 ? "Sat, Sun" : names.join(", ");
  return `${((s.h + 11) % 12) + 1}:${String(s.m).padStart(2, "0")} ${s.h < 12 ? "AM" : "PM"} · ${days}${s.minutes ? ` · ${s.minutes} min` : ""}`;
}
// The pieces of hatch_stock joined: next(offset) gives one reply. The file's bytes, or null where the Hatch has none.
const unb64 = (text) => Uint8Array.from(atob(String(text || "")), (c) => c.charCodeAt(0));
const readHatchStock = async (next) => {
  const parts = [];
  let offset = 0, size = 0;
  for (let n = 0; n < 200 && offset >= 0; n++) {
    const r = await next(offset);
    if (!r) throw new Error("The Hatch did not answer");
    if (r.status === 404) return null;
    if (r.status !== 200) throw new Error(hatchError(r) || "The Hatch said no");
    const piece = unb64(r.data);
    parts.push(piece); size += piece.length;
    if (Number.isFinite(r.next) && r.next >= 0 && r.next <= offset) throw new Error("The Hatch gave the same piece twice");
    offset = Number.isFinite(r.next) ? r.next : -1;
  }
  if (offset >= 0) throw new Error("The saved favorites are too long");
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const piece of parts) { bytes.set(piece, at); at += piece.length; }
  return bytes;
};
// The card's address for a sound file's name: a built-in sound's, or one from the list read off the card ("" for none).
const stockFinder = (library, stockFiles) => {
  const by = new Map();
  for (const f of Object.values(stockFiles || {})) by.set(String(f).toLowerCase(), STOCK_DIR + f);
  for (const x of library || []) { const f = decodeURIComponent(String(x.uri || "").split("/").pop() || "").toLowerCase(); if (f && !by.has(f)) by.set(f, x.uri); }
  return (file) => by.get(String(file).toLowerCase()) || "";
};

/* ----- Settings, Buttons: drawn from the Hatch's own page's file (see tools/page_parts.mjs) ----- */
/* PAGE-PART-BEGIN zones.js: shared clock fields and timezone rules */
/* ---------- timezones ---------- */
const US = [[3, 2, 0, 7200], [11, 1, 0, 7200]], H = 3600;
const EU = (std) => [[3, 5, 0, 3600 - std], [10, 5, 0, 7200 - std]];   // the change is at 01:00 UTC everywhere
const ZONES = [
  ["Eastern (New York)", 5 * H, 4 * H, ...US, "America/New_York America/Detroit America/Toronto"], ["Central (Chicago)", 6 * H, 5 * H, ...US, "America/Chicago"],
  ["Mountain (Denver)", 7 * H, 6 * H, ...US, "America/Denver America/Boise"], ["Arizona (no summer time)", 7 * H, 0, 0, 0, "America/Phoenix"], ["British Columbia (Vancouver)", 7 * H, 0, 0, 0, "America/Vancouver"],
  ["Pacific (Los Angeles)", 8 * H, 7 * H, ...US, "America/Los_Angeles"], ["Alaska", 9 * H, 8 * H, ...US, "America/Anchorage"], ["Hawaii", 10 * H, 0, 0, 0, "Pacific/Honolulu"],
  ["Atlantic (Halifax)", 4 * H, 3 * H, ...US, "America/Halifax"], ["Mexico City", 6 * H, 0, 0, 0, "America/Mexico_City"], ["Alberta (Edmonton)", 6 * H, 0, 0, 0, "America/Edmonton"], ["Manitoba (Winnipeg)", 5 * H, 0, 0, 0, "America/Winnipeg"], ["São Paulo, Buenos Aires", 3 * H, 0, 0, 0, "America/Sao_Paulo America/Argentina/Buenos_Aires"],
  ["UK, Ireland, Portugal", 0, -H, ...EU(0), "Europe/London Europe/Dublin Europe/Lisbon"], ["Central Europe (Paris, Berlin)", -H, -2 * H, ...EU(-H), "Europe/Paris Europe/Berlin Europe/Madrid Europe/Rome Europe/Amsterdam Europe/Stockholm Europe/Vienna Europe/Zurich Europe/Warsaw Europe/Brussels Europe/Copenhagen Europe/Oslo Europe/Prague"],
  ["Eastern Europe (Helsinki, Athens)", -2 * H, -3 * H, ...EU(-2 * H), "Europe/Helsinki Europe/Athens Europe/Kyiv Europe/Bucharest"], ["South Africa", -2 * H, 0, 0, 0, "Africa/Johannesburg"],
  ["Gulf (Dubai)", -4 * H, 0, 0, 0, "Asia/Dubai"], ["India", -5.5 * H, 0, 0, 0, "Asia/Kolkata Asia/Calcutta"], ["China, Singapore, Perth", -8 * H, 0, 0, 0, "Asia/Shanghai Asia/Singapore Australia/Perth Asia/Hong_Kong Asia/Manila"],
  ["Japan, Korea", -9 * H, 0, 0, 0, "Asia/Tokyo Asia/Seoul"], ["Sydney, Melbourne", -10 * H, -11 * H, [10, 1, 0, 7200], [4, 1, 0, 10800], "Australia/Sydney Australia/Melbourne Australia/Hobart"],
  ["Brisbane", -10 * H, 0, 0, 0, "Australia/Brisbane"], ["Adelaide", -9.5 * H, -10.5 * H, [10, 1, 0, 7200], [4, 1, 0, 10800], "Australia/Adelaide"], ["New Zealand", -12 * H, -13 * H, [9, 5, 0, 7200], [4, 1, 0, 10800], "Pacific/Auckland"],
  ["UTC", 0, 0, 0, 0, "UTC Etc/UTC"],
];
const zoneBody = (z) => (z[3] ? { label: z[0], std: z[1], dst: z[2], start: z[3], end: z[4] } : { label: z[0], std: z[1] });
// A timezone's rule as the Hatch writes it (zone_book.h, posix()): how the page finds the name of a timezone the Hatch
// has without one (Home Assistant's, the firmware's own). No name: the rule itself is shown.
const zoneRule = (z) => {
  const clock = (s) => { const a = Math.abs(s), two = (n) => String(n).padStart(2, "0"); return (s < 0 ? "-" : "") + Math.floor(a / 3600) + (a % 60 ? `:${two(Math.floor(a / 60) % 60)}:${two(a % 60)}` : a % 3600 ? `:${two(Math.floor(a / 60) % 60)}` : ""); };
  const name = (w) => { const a = Math.abs(w), two = (n) => String(n).padStart(2, "0"); return `<${w > 0 ? "-" : "+"}${two(Math.floor(a / 3600))}${Math.floor(a / 60) % 60 ? two(Math.floor(a / 60) % 60) : ""}>`; };
  const rule = (r) => `M${r[0]}.${r[1]}.${r[2]}${r[3] !== 7200 ? "/" + clock(r[3]) : ""}`;
  return name(z[1]) + clock(z[1]) + (z[3] ? `${name(z[2])}${clock(z[2])},${rule(z[3])},${rule(z[4])}` : "");
};
const zoneNamed = (rule) => ZONES.filter((x) => zoneRule(x) === rule).map((x) => x[0]).join(" / ") || rule;
// What the Hatch's timezone is called, and in a word who said it.
const zoneName = (t) => t.zone || zoneNamed(t.rule || "");
const ZONE_FROM = { page: "Chosen here", ha: "From Home Assistant", browser: "From the phone it was set up with", original: "From Hatch's app", built: "Built in" };
const browserZone = () => { try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; return ZONES.find((z) => z[5].split(" ").includes(tz)) || null; } catch (e) { return null; } };

// Both screens use the clock the Hatch reports, including the source of its timezone.
function zoneFields(t, use24, connected, attr) {
  if (!t || !t.zone_from) return "";
  const z = zoneName(t), mine = browserZone(), pad = (n) => String(n).padStart(2, "0");
  const hour12 = (h, m) => `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
  return `<label class="field">Timezone<select data-k="zone"><option value="">${esc(z)}</option>${t.zone_from === "page" ? `<option value="@auto">Automatic${t.ha ? ` (Home Assistant: ${esc(zoneNamed(t.ha))})` : connected ? " (Home Assistant)" : ""}</option>` : ""}${ZONES.filter((x) => x[0] !== z).map((x, i) => `<option value="${esc(x[0])}">${esc(x[0])}</option>`).join("")}</select></label>
      <p class="hint flat" id="zone-from">${ZONE_FROM[t.zone_from] || ""}${t.zone_from === "page" && t.ha ? ` · Home Assistant: ${esc(zoneNamed(t.ha))}` : ""}</p>
      ${mine && mine[0] !== z ? `<button class="ghost wide" ${attr}="zonehere">Use this phone's: ${esc(mine[0])}</button>` : ""}
      <p class="hint flat">${t.valid ? `The Hatch's clock says ${use24 ? pad(t.h) + ":" + pad(t.m) : hour12(t.h, t.m)}, ${DAY_NAMES[(t.dow + 6) % 7]}.` : "The Hatch doesn't know the time yet."}</p>
      ${t.valid ? "" : `<button class="ghost wide" ${attr}="timehere">Set time from this phone</button>`}`;
}
/* PAGE-PART-END zones.js */
/* PAGE-PART-BEGIN recent.js: shared device history */
function recentList(r, stemTitle) {
  if (!r) return "";
  if (!r.recent.length) return '<p class="hint flat">Nothing yet since the Hatch started.</p>';
  const when = (x) => x.at ? new Date(x.at * 1000).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })
    : `${Math.max(0, Math.round((r.up - x.up) / 60))} min ago`;
  return `<ul class="recent">${r.recent.map((x) => `<li><b>${esc(x.what.replace(/^Played (.+)$/, (m, f) => `Played ${stemTitle(f)}`))}</b><small>${esc(x.who)} · ${esc(when(x))}</small></li>`).join("")}</ul>`;
}
function recentSection(r, stemTitle, attr) {
  return `<section>${recentList(r, stemTitle)}<button class="ghost wide" ${attr}="recent">${r ? "Refresh" : "Show what happened lately"}</button></section>`;
}
/* PAGE-PART-END recent.js */
/* PAGE-PART-BEGIN icons.js: the Hatch's own page's file, word for word (firmware repository, esphome/components/hatch_web/page/). Not edited here: tools/page_parts.mjs puts it in. */
// The page's pictures: line drawings on a 24 by 24 grid, in the color of the text around them. SHARED word for word
// with the Home Assistant card (which carries this file between two marks; nothing of the page is used here).
//   svg(d, filled)   d: paths, with "|" between them; a part that starts with "c" is a circle ("ccx=12 cy=5 r=1.6").
const svg = (d, f) => `<svg viewBox="0 0 24 24" aria-hidden="true"${f ? ' class="f"' : ""}>${d.split("|").map((p) => (p[0] === "c" ? `<circle ${p.slice(1).replace(/(\w+)=([\d.]+)/g, '$1="$2"')}/>` : `<path d="${p}"/>`)).join("")}</svg>`;
const I = {
  copy: svg("M8 8h12v13H8z|M4 16V3h11"),
  mic: svg("M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z|M5 11a7 7 0 0 0 14 0|M12 18v3"),
  back: svg("M15 5l-7 7 7 7"), plus: svg("M12 5v14M5 12h14"), dots: svg("ccx=12 cy=5 r=1.6|ccx=12 cy=12 r=1.6|ccx=12 cy=19 r=1.6", 1),
  play: svg("M8 5v14l11-7z", 1), pause: svg("M6 5h4v14H6zm8 0h4v14h-4z", 1), note: svg("M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z", 1),
  vol: svg("M4 9v6h4l5 4V5L8 9H4z|M16.5 8.5a5 5 0 0 1 0 7|M19 6a8.5 8.5 0 0 1 0 12"), mute: svg("M4 9v6h4l5 4V5L8 9H4z|M17 9l5 6M22 9l-5 6"),
  timer: svg("ccx=12 cy=13.5 r=7.5|M12 9.5v4l2.5 2|M9.5 2.5h5"), pencil: svg("M4 20h4L19 9l-4-4L4 16v4z"), trash: svg("M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"),
  up: svg("M12 19V5M6 11l6-6 6 6"), down: svg("M12 5v14M6 13l6 6 6-6"), cal: svg("M5 6h14v14H5zM5 10h14M9 3v4M15 3v4"),
  ring: svg("ccx=12 cy=12 r=8.5|ccx=12 cy=12 r=3"), cog: svg("M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1|ccx=15 cy=7 r=2|ccx=9 cy=12 r=2|ccx=17 cy=17 r=2"),
  bulb: svg("M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z"), bulboff: svg("M9 18h6M10 21h4M8 13.2A6 6 0 0 1 8 6.5M10.5 3.2A6 6 0 0 1 15.5 13.9M4 4l16 16"),
  refresh: svg("M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4"), lock: svg("M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"), clock: svg("ccx=12 cy=12 r=8.5|M12 7.5V12l3 2"),
  sun: svg("ccx=12 cy=12 r=3.5|M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"), x: svg("M6 6l12 12M18 6L6 18"),
  music: svg("M9 18V6l10-2v12|ccx=6.5 cy=18 r=2.5|ccx=16.5 cy=16 r=2.5"), moon: svg("M20 14.5A8 8 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z"), power: svg("M12 4v8M7 6.5a7 7 0 1 0 10 0"),
  go: svg("M9 5l7 7-7 7"), wifi: svg("M4.5 10a11 11 0 0 1 15 0|M7.8 13.4a6.2 6.2 0 0 1 8.4 0|ccx=12 cy=17.3 r=1.1"), info: svg("ccx=12 cy=12 r=8.5|M12 11v5.5|M12 7.6v.4"),
  list: svg("M9 7h10M9 12h10M9 17h10M5 7h.5M5 12h.5M5 17h.5"), get: svg("M12 4v11M7 10.5l5 5 5-5M5 20h14"),
};
/* PAGE-PART-END icons.js */
/* PAGE-PART-BEGIN buttons.js: the Hatch's own page's file, word for word (firmware repository, esphome/components/hatch_web/page/). Not edited here: tools/page_parts.mjs puts it in. */
/* ---------- Settings, Buttons: Child Lock, Lock automatically, Program buttons, Night light button ---------- */
// ONE FILE FOR TWO PLACES. The Hatch's own page is built from this file (build_page.py), and the Home Assistant card
// carries it word for word between its PAGE-PART marks (the card's tools/page_parts.mjs puts it there; a test of the
// card fails when the two differ). What these screens show, say and ask of the Hatch is written here and nowhere else;
// how they look is buttons.css, shared the same way. Nothing of the page or of the card is used in here. What a place
// has of its own comes in as `x`.
//
//   m  what the Hatch says: the page's state, or its answer to {"op":"controls"}. Read here: time, lock, lock_by,
//      local_controls, buttons (absent: this Hatch has no such choice), night ({ rgbw, b }: what the night light
//      button turns on; absent on a firmware before 2026.12.68). The Night light button screen needs only `night`.
//   w  what is being chosen and is not saved yet: an object the place keeps for as long as one Hatch is open, {} at
//      first. w.rule (Lock automatically), w.night (Night light button). fresh(w) forgets both: a place calls it
//      whenever someone goes to another screen.
//   x  the place: x.a (the attribute a press is named by), x.lit (the Hatch's light is on now), x.colors (the named
//      colors, [name, rgbw] each), x.css(rgbw) (a color for the screen), x.hue(rgbw) and x.fromHue(0..359) (the
//      any-color slider), x.level(per cent, key) (the place's brightness slider, with data-k="key").
//
// draw(which, m, w, x) gives a screen's content. press(...) and change(...) take what was pressed or changed.
// press() answers null (not one of these screens' presses) or what follows from it:
//   ask    a request for the Hatch ({ op, ... }); without one, nothing is asked and the screen is only drawn again
//   guess  (m) => changes m to what the Hatch will say, to show until it has answered; seen(m): it now says so
//   done   called once the Hatch has said yes;  go: the screen to show then;  say: a line to show then (or at once,
//          when nothing is asked)
const BUTTONS = (() => {
  // The screens: title, and the screen "back" goes to ("": the Settings list).
  const CLOCK = ["Always", "In a time window", "While light or sound is on", "While light and sound are off"];
  const TITLES = { clockrule: ["When it shows", "clock"], lock: ["Buttons", ""], program: ["Program buttons", "lock"], lockrule: ["Lock automatically", "lock"], night: ["Night light button", "lock"] };
  // The rows of Program buttons: what the Hatch calls the button (or the pair, without _up and _down), its name, its job.
  const ROWS = [["touch", "Touch ring", "Tap for next favorite · Hold to turn off"], ["volume", "Volume", "Up · down"], ["brightness", "Brightness", "Up · down"], ["night_light", "Night light", "Light on · off"]];
  const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], LETTER = ["S", "M", "T", "W", "T", "F", "S"];
  const pic = (d) => `<svg class="bp" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const LOCK = pic("M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"), GO = pic("M9 5l7 7-7 7");
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const hhmm = (minute) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  const clock = (minute, h24) => (h24 ? hhmm(minute) : `${((Math.floor(minute / 60) + 11) % 12) + 1}:${String(minute % 60).padStart(2, "0")} ${minute < 720 ? "AM" : "PM"}`);
  // One row's buttons as the Hatch tells them (a pair has two).
  const of = (m, k) => [k, k + "_up", k + "_down"].map((n) => (m.buttons || {})[n]).filter(Boolean);
  const ruleOf = (m, w) => w.rule || (w.rule = { ...m.local_controls[w.clock ? "clock" : "child_lock"] });
  const nightOf = (m, w) => w.night || m.night || { rgbw: [0, 0, 0, 255], b: 50 };
  const hasNight = (m) => !!m.night && (!m.buttons || !!m.buttons.night_light);
  const colorOf = (v) => String(v).replace(/[^\d,]/g, "").split(",").map(Number);
  // Child Lock's own rule in words, and the line under "Buttons are": why it is locked now, or when it locks next.
  function words(m) {
    const c = m.local_controls, r = c.child_lock, t = m.time || {}, at = (minute) => clock(minute, c.clock_24h);
    const days = r.days === 127 ? "Every day" : r.days === 62 ? "Mon to Fri" : r.days === 65 ? "Sat, Sun" : DAY.filter((n, d) => r.days & (1 << d)).map((n) => n.slice(0, 3)).join(", ");
    const rule = r.mode === 1 ? `${days} · ${at(r.start)} – ${at(r.end)}` : r.mode === 2 ? "While light or sound is on" : "Never";
    let why = "";
    if (m.lock) why = c.manual_lock ? "" : m.lock_by & 2 ? `Automatic · until ${at(r.end)}` : m.lock_by & 4 ? "Automatic · while light or sound is on" : m.lock_by & 1 ? "Automatic · while this plays" : "";
    else if (r.mode === 2) why = "Automatic · locks when light or sound is on";
    else if (r.mode === 1) {
      // The next start: today if it is still ahead, else the next day the rule names (a day's name when that is not within a day).
      const now = t.h * 60 + t.m, d0 = (t.dow + 6) % 7;
      let k = 0;
      while (k < 8 && !(r.days & (1 << ((d0 + k) % 7)) && (k > 0 || now < r.start))) k++;
      why = `Automatic · locks ${!t.valid || k === 0 || (k === 1 && now >= r.start) ? "at" : DAY[(d0 + k) % 7].slice(0, 3)} ${at(r.start)}`;
    }
    return { rule, why };
  }
  // The line beside "Buttons" in the Settings list.
  const summary = (m) => (m.lock ? "Locked" : "Unlocked");
  function draw(which, m, w, x) {
    if (!m || (which !== "night" && !m.local_controls)) return "";
    const a = (name, v) => `${x.a}="${name}"${v == null ? "" : ` data-v="${v}"`}`;
    const nav = (to, title, small) => `<button class="navrow plain" ${a("set", to)}><span class="two">${title}<small>${small}</small></span>${GO}</button>`;
    if (which === "lock") {
      const t = words(m), on = !!m.lock, n = m.night;
      const rows = (m.buttons ? nav("program", TITLES.program[0], "Hatch actions and Home Assistant events") : "")
        + (hasNight(m) ? nav("night", TITLES.night[0], `<i class="nd" style="--c:${x.css(n.rgbw)}"></i>${n.b}%`) : "");
      return `<h3 class="sec">Child Lock</h3><section><div class="line bl wrap"><span>Buttons are</span><div class="seg mini st" role="group" aria-label="Child Lock">${[[0, "Unlocked"], [1, "Locked"]].map(([v, l]) => `<button class="${on === !!v ? "on" : ""}" ${a("b-lock", v)} aria-pressed="${on === !!v}">${l}</button>`).join("")}</div>${t.why ? `<small class="why${on ? " on" : ""}">${on ? LOCK : ""}${t.why}</small>` : ""}</div>
      <div class="line bl"><span class="two">${TITLES.lockrule[0]}<small>${t.rule}</small></span><button class="small" ${a("set", "lockrule")}>Change</button></div>
      <p class="inl">While locked, presses are ignored.${!m.buttons || m.buttons.night_light ? "<br>Night light button still works." : ""}</p></section>
      ${rows ? `<section class="navs">${rows}</section>` : ""}`;
    }
    if (which === "program") {
      if (!m.buttons) return "";
      const row = ([k, name, job]) => {
        const b = of(m, k), held = m.lock && k !== "night_light";
        if (!b.length) return "";
        const sw = (f, l) => { const on = b.every((one) => one[f]); return `<span class="c"><button class="sw-t ${on ? "on" : ""}" role="switch" aria-checked="${on}" aria-label="${name} ${l}" ${a("b-btn", k)} data-f="${f}"><i></i></button></span>`; };
        const local = b.some((one) => one.act), report = b.some((one) => one.tell);
        const state = local ? job : (report ? "Home Assistant only" : "No action");
        return `<span class="n">${name}<small class="${held ? "on" : ""}">${held ? `${LOCK}Child Lock on` : state}</small></span>${sw("act", "controls the Hatch")}${sw("tell", "is sent to Home Assistant")}`;
      };
      return `<section><div class="bt"><span></span><span class="h">Hatch<br>action</span><span class="h">Send to Home<br>Assistant</span>${ROWS.map(row).join("")}</div>
      <p class="inl">Home Assistant gestures<br>Tap · Double tap · Triple tap · Hold</p></section>`;
    }
    if (which === "lockrule" || which === "clockrule") {
      w.clock = which === "clockrule";
      const r = ruleOf(m, w), opt = (mode, l) => `<button class="opt ${r.mode === mode ? "on" : ""}" ${a("b-mode", mode)} role="radio" aria-checked="${r.mode === mode}"><i class="rd"></i>${l}</button>`;
      return `<section role="radiogroup" aria-label="${TITLES[which][0]}">${opt(0, w.clock ? CLOCK[0] : "Never")}${opt(1, w.clock ? CLOCK[1] : "At set times")}
      ${r.mode === 1 ? `<div class="times"><input type="time" data-k="b-start" value="${hhmm(r.start)}" aria-label="From"><span>to</span><input type="time" data-k="b-end" value="${hhmm(r.end)}" aria-label="Until"></div>
      <div class="days in">${LETTER.map((l, d) => `<button class="day ${r.days & (1 << d) ? "sel" : ""}" ${a("b-day", d)} aria-label="${DAY[d]}" aria-pressed="${!!(r.days & (1 << d))}">${l}</button>`).join("")}</div>` : ""}
      ${opt(2, CLOCK[2])}${w.clock ? opt(3, CLOCK[3]) : ""}</section>
      ${!w.clock && r.mode ? `<p class="hint">${r.mode === 1 ? "Unlocks by itself when the time is over." : "Unlocks by itself when light and sound are off."}</p>` : ""}
      <button class="primary bgo" ${a("b-rule-save")}>Save</button>`;
    }
    if (which === "night") {
      if (!m.night) return "";
      const n = nightOf(m, w), kept = same(n, m.night), named = x.colors.some(([, c]) => same(c, n.rgbw)), h = x.hue(n.rgbw);
      return `<section><div class="swatches">${x.colors.map(([name, c]) => `<button class="sw ${same(c, n.rgbw) ? "sel" : ""}" title="${name}" aria-label="${name}" aria-pressed="${same(c, n.rgbw)}" style="--c:${x.css(c)}" ${a("b-night-color", c.join(","))}></button>`).join("")}</div>
      <input class="hue ${named ? "" : "sel"}" type="range" min="0" max="359" value="${h}" style="--h:hsl(${h} 100% 55%)" data-k="b-hue" aria-label="Any color">
      ${x.level(n.b, "b-level")}</section>
      <button class="primary bgo" ${a("b-night-save")} ${kept ? "disabled" : ""}>${kept ? "Saved" : "Save"}</button>
      <button class="ghost bgo" ${a("b-night-cap")}>Use the light as it is now</button>`;
    }
    return "";
  }
  // A press: `a` its name, `v` its data-v, `f` its data-f.
  function press(a, v, f, m, w, x) {
    if (!/^b-/.test(a) || !m) return null;
    if (!/^b-night-/.test(a) && !m.local_controls) return {};
    if (a === "b-lock") {
      const on = v === "1" || v === 1;
      if (on === !!m.lock) return {};
      return { ask: { op: "lock", on }, guess: (s) => { s.lock = on; s.local_controls.manual_lock = on; if (!on) s.lock_by = 0; }, seen: (s) => !!s.lock === on };
    }
    if (a === "b-btn") {
      const b = of(m, v), field = f === "tell" ? "tell" : "act";
      if (!b.length) return {};
      const on = !b.every((one) => one[field]);
      return { ask: { op: "button", name: v, [field]: on }, guess: (s) => of(s, v).forEach((one) => { one[field] = on; }), seen: (s) => of(s, v).every((one) => one[field] === on) };
    }
    if (a === "b-mode") { const r = ruleOf(m, w); r.mode = Number(v); if (r.mode === 1 && r.start === r.end) { r.start = 19 * 60; r.end = 7 * 60; } if (r.mode === 1 && !r.days) r.days = 127; return {}; }
    if (a === "b-day") { ruleOf(m, w).days ^= 1 << Number(v); return {}; }
    if (a === "b-rule-save") {
      const r = ruleOf(m, w), c = m.local_controls;
      if (r.mode === 1 && (!r.days || r.start === r.end)) return { say: !r.days ? "Choose at least one day" : "Choose two different times" };
      const key = w.clock ? "clock" : "child_lock", saved = { ...r };
      return { ask: { op: "local_controls", clock_24h: c.clock_24h, clock: c.clock, child_lock: c.child_lock, [key]: saved },
        guess: (s) => { s.local_controls[key] = saved; }, seen: (s) => same(s.local_controls[key], saved),
        done: () => fresh(w), go: w.clock ? "clock" : "lock", say: "Saved" };
    }
    if (a === "b-night-color") { const c = colorOf(v); if (c.length === 4 && c.every(Number.isFinite)) w.night = { rgbw: c, b: nightOf(m, w).b }; return {}; }
    if (a === "b-night-save") {
      const n = nightOf(m, w), want = { rgbw: n.rgbw.slice(), b: n.b };
      return { ask: { op: "night", ...want }, guess: (s) => { s.night = want; }, seen: (s) => same(s.night, want), done: () => { delete w.night; }, say: "Saved" };
    }
    if (a === "b-night-cap") {
      if (!x.lit) return { say: "Turn the light on first, the way the button should have it" };
      return { ask: { op: "night" }, done: () => { delete w.night; }, say: "The night light button now turns on this light" };
    }
    return {};
  }
  // A box or slider changed: `k` its data-k, `value` what it holds. True when it was one of these screens'.
  function change(k, value, m, w, x) {
    if (!/^b-/.test(k) || !m) return false;
    if (k === "b-start" || k === "b-end") {
      if (!m.local_controls) return true;
      const [h, min] = String(value).split(":").map(Number);
      if (Number.isFinite(h) && Number.isFinite(min)) ruleOf(m, w)[k === "b-start" ? "start" : "end"] = h * 60 + min;
    } else if (k === "b-hue") w.night = { rgbw: x.fromHue(Number(value)), b: nightOf(m, w).b };
    else if (k === "b-level") w.night = { rgbw: nightOf(m, w).rgbw.slice(), b: Math.max(1, Math.min(100, Math.round(Number(value)) || 1)) };
    return true;
  }
  const fresh = (w) => { delete w.rule; delete w.clock; delete w.night; };
  return { CLOCK, TITLES, ROWS, words, summary, draw, press, change, fresh };
})();
/* PAGE-PART-END buttons.js */
/* PAGE-PART-BEGIN editor.js: the Hatch's own page's file, word for word (firmware repository, esphome/components/hatch_web/page/). Not edited here: tools/page_parts.mjs puts it in. */
/* ---------- The editor of a touch ring item or a schedule ---------- */
// ONE FILE FOR TWO PLACES, as buttons.js is. The Hatch's own page is built from this file (build_page.py), and the Home
// Assistant card carries it word for word between its PAGE-PART marks (the card's tools/page_parts.mjs puts it there;
// a test of the card fails when the two differ). What the editor shows, says and asks of the Hatch is written here
// and nowhere else; how it looks is page.css, shared the same way. Nothing of the page or of the card is used in
// here. What a place has of its own comes in as `x`.
//
//   m  the item in the editor, as open() makes it from what the Hatch gives for it: kind ("ring" | "sched"), i (its
//      place, null for a new one), rev (the lists it was read with, null to leave that to the place), name, h, m, days
//      (a bit a day, Sunday first), minutes, enabled, once, steps (each as the Hatch has a step, with its timing),
//      current (the step shown), childLock, wakeAlarm, snoozeMinutes, waitIfPlaying, fadeIn, fadeOut, soundIn, sunrise.
//      A step may carry `mine`: what the place keeps with it; the editor carries it along and never reads it.
//   x  the place: x.a (the attribute a press is named by), x.i (icons: note, mute, vol, sun, clock, play, bulboff),
//      x.colors (the named colors, [name, rgbw] each), x.css(rgbw), x.hue(rgbw), x.fromHue(0..359), x.rainbow (the
//      rainbow's rgbw), x.fx ({ effect: [name, its own colors as CSS or "", how a dot in the light's color shows it] }),
//      x.effects (the effects this Hatch has besides the rainbow), x.clock (this Hatch has a clock), x.sound(step)
//      (the name of the step's sound), x.ring ([place, name] of each touch ring item) and x.item(place) (that item as
//      the Hatch gives it): for "Copy from the touch ring". A place that plays something else with a step says so:
//      x.plays(step) (its name, "" for nothing) and x.more(step) (what it shows for it under the step's sound).
//      x.events: this Hatch sends an event to Home Assistant as each step begins, which a step can name (its lists say
//      step_events).
//
// draw(m, x) gives the editor's content. press(a, v, m, x) takes a press and change(k, value, m, x) a changed field;
// typed(k, value, m) takes what is being typed. press() answers null (not one of the editor's presses) or what
// follows from it: {} (only drawn again), { pick } (the place shows its sounds; sound(m, uri) takes the one chosen),
// { play: step } (the place plays this step on the Hatch now), { ask } (the request that stores it: Save), { say }
// (a line to show: why it is not stored), { close } (Cancel). change() answers null or { draw } (whether what is
// drawn changes with it).
const EDITOR = (() => {
  const STEPS = 3;   // the steps one item holds on the Hatch
  const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], LETTER = ["S", "M", "T", "W", "T", "F", "S"];
  const DURATIONS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180], FADES = [5, 10, 15, 20, 30, 45, 60], SOUND_INS = [1, 2, 3, 5, 10, 15, 20, 30];
  const HOLD = 0, TIMER = 1, TRACK = 2, TAP_SNOOZE = 2;   // a step's end and its tap, as the Hatch numbers them
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const mins = (n) => (n >= 60 ? `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ""}` : `${n} min`);
  const secs = (n) => (n % 60 ? `${n >= 60 ? `${Math.floor(n / 60)} min ` : ""}${n % 60} s` : mins(n / 60));
  const colorOf = (v) => String(v).replace(/[^\d,]/g, "").split(",").map(Number);
  // A name as the Hatch takes one: one line, 32 bytes at most (a letter is never cut in two).
  const nameOf = (v) => {
    const enc = new TextEncoder();
    let out = "";
    for (const ch of String(v || "").replace(/[\u0000-\u001f]+/g, " ").trim()) { if (enc.encode(out + ch).length > 32) break; out += ch; }
    return out;
  };
  // What a tap on the top does in a step, as the Hatch keeps it: with an alarm that snoozes, a tap snoozes wherever
  // it snoozed or did the usual; without one, it does the usual there (the Hatch's own rule for a schedule it stores).
  const snoozes = (m) => !!(m.wakeAlarm && m.snoozeMinutes);
  const tapOf = (s, m) => (s.timing.tap === 0 || s.timing.tap === TAP_SNOOZE ? (snoozes(m) ? TAP_SNOOZE : 0) : s.timing.tap);
  // A step's timing as the Hatch takes it. The name of its event for Home Assistant (timing.event) is left out where
  // it has none.
  const timingOf = (s, m) => {
    const { event, ...t } = s.timing;
    const name = nameOf(event);
    return { ...t, tap: tapOf(s, m), ...(name ? { event: name } : {}) };
  };
  const step0 = () => ({ on: true, rgbw: [255, 0, 0, 0], b: 30, rainbow: false, effect: "none", uri: "", vol: 30, clock: 0, loop: true,
    timing: { end: HOLD, seconds: 0, tap: 0, fade_seconds: 1 } });
  // A step's effect ("" for none), and the ones in the light's own color: a new color keeps those going.
  const fx = (l, x) => (l.effect && l.effect !== "none" && x.fx[l.effect] ? l.effect : l.rainbow ? "rainbow" : "");
  const setFx = (l, k) => { l.effect = k || "none"; l.rainbow = k === "rainbow"; };
  const ownFx = (k, x) => !!x.fx[k] && !x.fx[k][1] && k !== "rainbow";
  const plays = (s, x) => (x.plays ? x.plays(s) || "" : "");
  const text = (s, x) => `${s.on ? `${fx(s, x) ? x.fx[fx(s, x)][0] : "Light"} ${s.b}%` : "Light off"} · ${plays(s, x) ? `${esc(plays(s, x))} ${s.vol}%` : s.uri ? `${esc(x.sound(s))} ${s.vol}%` : "No sound"}${s.clock ? ` · Clock ${s.clock}%` : ""}`;

  // The item as the editor holds it, from what the Hatch gives for it (`from`; left out: a new one). o.rev: the lists
  // it was read with; o.day: the day a new schedule starts with.
  function open(kind, i, from, o = {}) {
    const f = from || step0(), plan = f.plan;
    const copy = (s, timing) => ({ ...step0(), on: !!s.on, rgbw: (s.rgbw || [255, 0, 0, 0]).slice(), b: s.b || 30, rainbow: s.effect === "rainbow" || (!!s.rainbow && (!s.effect || s.effect === "none")),
      effect: s.effect && s.effect !== "none" ? s.effect : s.rainbow ? "rainbow" : "none", uri: s.uri || "", vol: s.vol == null ? 30 : s.vol, clock: s.clock || 0, loop: s.loop !== false,
      timing: { ...step0().timing, ...timing }, ...(s.mine === undefined ? {} : { mine: s.mine }) });
    const m = { kind, i, rev: o.rev == null ? null : o.rev, name: (from && from.name) || "", h: from && from.h != null ? from.h : 19, m: from && from.m != null ? from.m : 0,
      days: from && from.days ? from.days : kind === "sched" ? 1 << (o.day || 0) : 0, minutes: (from && from.minutes) || 0, enabled: from ? from.enabled !== false : true,
      steps: [copy(f, plan && plan.timing), ...(plan ? (plan.extra || []).map((s) => copy(s, s.timing)) : [])],
      childLock: !!(plan && plan.child_lock), wakeAlarm: !!(plan && plan.wake_alarm), waitIfPlaying: !!(plan && plan.wait_if_playing), snoozeMinutes: plan && plan.wake_alarm ? plan.snooze_minutes : 9,
      fadeIn: (from && from.fade_in) || 0, fadeOut: (from && from.fade_out) || 0, soundIn: (from && from.sound_in) || 0, once: !!(from && from.once), sunrise: !!(from && from.sunrise),
      current: 0, get step() { return this.steps[this.current]; } };
    m.was = { once: m.once };
    // Only the last step can stay on until it is turned off.
    m.steps.slice(0, -1).forEach((s) => { if (s.timing.end === HOLD) Object.assign(s.timing, { end: TIMER, seconds: 300 }); });
    return m;
  }
  // The sound of the step shown ("" for none). A step without a sound cannot end with it.
  function sound(m, uri) {
    const s = m.step;
    s.uri = uri || "";
    if (!s.uri && s.timing.end === TRACK) Object.assign(s.timing, { end: TIMER, seconds: 300 });
  }
  // The request that stores the item, or the line that says why it is not stored.
  function body(m, x) {
    const name = nameOf(m.name);
    if (!name) return { say: "Give it a name" };
    if (m.steps.some((s) => !s.on && !s.uri && !plays(s, x))) return { say: "Choose a light or sound for every step" };
    if (m.kind === "sched" && !m.days) return { say: "Pick at least one day" };
    const steps = m.steps.map((s) => ({ on: s.on, rgbw: s.rgbw, b: s.b, rainbow: s.on && fx(s, x) === "rainbow", effect: s.on ? fx(s, x) || "none" : "none", uri: s.uri, vol: s.vol, clock: s.clock,
      loop: s.timing.end !== TRACK && s.loop, timing: timingOf(s, m) }));
    const [step, ...extra] = steps;
    const plan = { child_lock: m.childLock, timing: step.timing, extra, wake_alarm: m.wakeAlarm, wait_if_playing: m.waitIfPlaying, snooze_minutes: m.wakeAlarm ? m.snoozeMinutes : 0 };
    if (x.events) plan.step_events = true;
    // An item that is there is changed in the lists as they were when its editor opened.
    const place = m.i == null ? {} : { i: m.i, ...(m.rev == null ? {} : { rev: m.rev }) };
    if (m.kind === "ring") return { ask: { op: "ring_save", ...place, name, step, plan } };
    // A schedule that is made to run once is on: one that has run once was switched off by the Hatch.
    return { ask: { op: "sched_save", ...place, name, h: m.h, m: m.m, days: m.days, minutes: m.minutes, enabled: m.enabled || (m.once && !(m.was && m.was.once)), step, plan,
      fade_in: step.on ? m.fadeIn : 0, fade_out: step.on && m.minutes ? Math.min(m.fadeOut, m.minutes) : 0, sound_in: step.uri ? m.soundIn : 0, once: m.once,
      sunrise: !!(step.on && step.effect === "none" && m.fadeIn && m.sunrise) } };
  }

  function draw(m, x) {
    const s = m.step, ring = m.kind === "ring", hasSound = !!s.uri, len = m.minutes || 0, listed = !len || DURATIONS.includes(len), I = x.i, last = m.current === m.steps.length - 1;
    const a = (name, v) => `${x.a}="${name}"${v == null ? "" : ` data-v="${v}"`}`;
    const toggle = (name, on, label) => `<button class="sw-t ${on ? "on" : ""}" role="switch" aria-checked="${!!on}" aria-label="${label}" ${a(name)}><i></i></button>`;
    const slide = (icon, k, label, v) => `<div class="row last">${icon}<input type="range" min="1" max="100" value="${v}" style="--p:${((v - 1) / 99) * 100}%" data-k="${k}" aria-label="${label}"><span class="val">${v}%</span></div>`;
    const slow = (now, list) => `<option value="0" ${!now ? "selected" : ""}>At once</option>${list.map((n) => `<option value="${n}" ${now === n ? "selected" : ""}>${mins(n)}</option>`).join("")}`;
    const pick = (k, list, now) => `<select data-k="${k}">${list.map(([v, l]) => `<option value="${v}" ${String(now) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    // The light: off or a color, any color, how bright; then the effects.
    const cur = s.rgbw, f = s.on ? fx(s, x) : "", own = !f || ownFx(f, x), hue = x.hue(cur);
    const tile = (k) => `<button class="fxt ${f === k ? "sel" : ""}" aria-pressed="${f === k}" ${k === "rainbow" ? a("e-rainbow") : a("e-fx", k)}><i style="${x.fx[k][1] ? `background:${x.fx[k][1]}` : `--c:${x.css(cur)};background:${x.fx[k][2]}`}"></i><span>${x.fx[k][0]}</span></button>`;
    const color = `<div class="swatches"><button class="sw off ${s.on ? "" : "sel"}" ${a("e-off")} aria-label="Light off" title="Off">${I.bulboff}</button>
      ${x.colors.map(([nm, c]) => `<button class="sw ${s.on && own && same(c, cur) ? "sel" : ""}" title="${nm}" aria-label="${nm}" style="--c:${x.css(c)}" ${a("e-color", c.join(","))}></button>`).join("")}</div>
      ${!own ? "" : `<input class="hue ${s.on && !x.colors.some(([, c]) => same(c, cur)) ? "sel" : ""}" type="range" min="0" max="359" value="${hue}" style="--h:hsl(${hue} 100% 55%)" data-k="e-hue" aria-label="Any color">`}
      ${s.on ? slide(I.sun, "e-b", "Brightness", s.b) : ""}`;
    const effect = `<div class="fxs">${tile("rainbow")}${x.effects.map(tile).join("")}</div>`;
    // How the step ends: when it is turned off (the last step only), after a time from the list or one typed in
    // seconds, or with its sound.
    const t = s.timing, odd = t.end === TIMER && !s.other && !DURATIONS.includes(t.seconds / 60);
    const ends = [...(last ? [["hold", "When turned off"]] : []), ...DURATIONS.map((d) => [`t${d * 60}`, `After ${mins(d)}`]), ...(odd ? [[`t${t.seconds}`, `After ${secs(t.seconds)}`]] : []),
      ...(hasSound ? [["track", "When the sound finishes"]] : []), ["other", "Other…"]];
    const end = s.other ? "other" : t.end === HOLD ? "hold" : t.end === TRACK ? "track" : `t${t.seconds}`;
    const taps = [snoozes(m) ? [TAP_SNOOZE, "Snooze the alarm"] : [0, "Go to the next touch-ring item"], [1, "Go to the next step"], [3, "Ignore the tap"]];
    return `<section><label class="field">Name<input type="text" maxlength="32" data-k="e-name" value="${esc(m.name)}" placeholder="${ring ? "Bedtime" : "Time to rise"}"></label>
      ${ring ? "" : `<label class="field">Starts at<input type="time" data-k="e-time" value="${String(m.h).padStart(2, "0")}:${String(m.m).padStart(2, "0")}"></label>
      <div class="field">On<div class="days">${LETTER.map((l, d) => `<button class="day ${m.days & (1 << d) ? "sel" : ""}" ${a("e-day", d)} aria-label="${DAY[d]}" aria-pressed="${!!(m.days & (1 << d))}">${l}</button>`).join("")}</div></div>
      ${x.ring && x.ring.length ? `<label class="field">Copy from the touch ring<select data-k="e-copy"><option value="">Choose…</option>${x.ring.map(([i, name]) => `<option value="${i}">${esc(name)}</option>`).join("")}</select></label>` : ""}
      <label class="field">How long<select data-k="e-minutes"><option value="0" ${!len ? "selected" : ""}>Stays on until turned off</option>${DURATIONS.map((d) => `<option value="${d}" ${len === d ? "selected" : ""}>${mins(d)}</option>`).join("")}${listed ? "" : `<option value="${len}" selected>${mins(len)}</option>`}</select></label>
      <label class="field">If something is playing${pick("e-overlap", [[0, "Start this routine"], [1, "Skip this start"]], m.waitIfPlaying ? 1 : 0)}</label>
      <div class="line"><span class="two">Wake-up alarm</span>${toggle("e-alarm", m.wakeAlarm, "Wake-up alarm")}</div>
      ${m.wakeAlarm ? `<label class="field">Snooze in minutes (0 to disable)<input type="number" min="0" max="60" step="1" data-k="e-snooze" value="${m.snoozeMinutes}"></label>` : ""}
      <label class="field">Repeats${pick("e-once", [[0, "On the days above"], [1, "Only once, then off"]], m.once ? 1 : 0)}</label>
      ${m.steps[0].on ? `<label class="field">The light comes up over<select data-k="e-fadein">${slow(m.fadeIn, FADES)}</select></label>
      ${m.fadeIn && !fx(m.steps[0], x) ? `<div class="line"><span class="two">Sunrise colors</span>${toggle("e-sunrise", m.sunrise, "Sunrise colors")}</div>` : ""}
      ${len ? `<label class="field">The light goes down over the last<select data-k="e-fadeout">${slow(m.fadeOut, FADES.filter((n) => n <= len))}</select></label>` : ""}` : ""}
      ${m.steps[0].uri ? `<label class="field">The sound comes up over<select data-k="e-soundin">${slow(m.soundIn, SOUND_INS)}</select></label>` : ""}`}</section>
    <section><div class="line"><span class="two">Child Lock during this routine</span>${toggle("e-lock", m.childLock, "Child Lock during this routine")}</div>
      <div class="seg">${m.steps.map((_, i) => `<button class="${i === m.current ? "on" : ""}" ${a("e-step", i)} aria-pressed="${i === m.current}">Step ${i + 1}</button>`).join("")}</div>
      <div class="steph"><span class="sub">${text(s, x)}</span>${m.steps.length > 1 ? `<button class="small" ${a("e-remove-step")}>Remove step</button>` : ""}</div>
      <div class="lbl">Color</div>${color}<div class="lbl">Effect</div>${effect}
      ${x.clock ? `<div class="lbl">Clock</div><div class="lbl sub">Brightness</div><div class="seg mini"><button class="${s.clock ? "" : "on"}" ${a("e-clockauto", 1)} aria-pressed="${!s.clock}">Same as the light</button><button class="${s.clock ? "on" : ""}" ${a("e-clockauto", 0)} aria-pressed="${!!s.clock}">Its own</button></div>
      ${s.clock ? slide(I.clock, "e-clock", "Clock brightness", s.clock) : ""}` : ""}
      <div class="lbl">Sound</div><div class="pickline"><span class="cur">${hasSound ? I.note : I.mute}${hasSound ? esc(x.sound(s)) : "No sound"}</span><button class="small" ${a("e-pick")}>Change</button></div>
      ${hasSound || plays(s, x) ? `<div class="row">${I.vol}<input type="range" min="1" max="100" value="${s.vol}" style="--p:${((s.vol - 1) / 99) * 100}%" data-k="e-vol" aria-label="Volume"><span class="val">${s.vol}%</span></div>` : ""}
      <label class="field">End this step${pick("e-end", ends, end)}</label>
      ${s.other ? `<label class="field">Duration in seconds<input type="number" min="1" max="86400" step="1" data-k="e-seconds" value="${t.seconds || ""}"></label>` : ""}
      <label class="field">Light fade in seconds<input type="number" min="0" max="600" step="1" data-k="e-fade" value="${t.fade_seconds}"></label>
      <label class="field">When the top is tapped${pick("e-top", taps, tapOf(s, m))}</label>
      ${x.events ? `<label class="field">Home Assistant event name (optional)<input type="text" maxlength="32" data-k="e-evname" value="${esc(t.event || "")}" placeholder="lights_out"></label>` : ""}
      <button class="ghost" ${a("e-try")}>${I.play}Try this step on the Hatch</button>
      ${m.steps.length < STEPS ? `<button class="ghost" ${a("e-add-step")}>Add a step</button>` : ""}
      ${x.more ? x.more(s) : ""}</section>`;
  }

  function press(a, v, m, x) {
    if (!/^e-/.test(a || "") || !m) return null;
    const s = m.step;
    if (a === "e-step") m.current = Math.max(0, Math.min(m.steps.length - 1, Number(v) || 0));
    else if (a === "e-lock") m.childLock = !m.childLock;
    else if (a === "e-alarm") m.wakeAlarm = !m.wakeAlarm;
    else if (a === "e-sunrise") m.sunrise = !m.sunrise;
    else if (a === "e-add-step") {
      if (m.steps.length >= STEPS) return {};
      const end = m.steps[m.steps.length - 1];
      if (end.timing.end === HOLD) Object.assign(end.timing, { end: TIMER, seconds: 300 });
      m.steps.push(step0());
      m.current = m.steps.length - 1;
    }
    else if (a === "e-remove-step") {
      if (m.steps.length < 2) return {};
      m.steps.splice(m.current, 1);
      m.current = Math.min(m.current, m.steps.length - 1);
    }
    else if (a === "e-off") { s.on = false; setFx(s, ""); }
    else if (a === "e-color") { if (!s.on || !ownFx(fx(s, x), x)) setFx(s, ""); s.on = true; s.rgbw = colorOf(v); }
    else if (a === "e-rainbow") { if (s.on && fx(s, x) === "rainbow") setFx(s, ""); else { s.on = true; setFx(s, "rainbow"); s.rgbw = x.rainbow.slice(); } }
    else if (a === "e-fx") { if (!x.fx[v]) return {}; if (s.on && fx(s, x) === v) setFx(s, ""); else { s.on = true; setFx(s, v); } }
    else if (a === "e-clockauto") s.clock = String(v) === "1" ? 0 : s.clock || 30;
    else if (a === "e-day") m.days ^= 1 << Number(v);
    else if (a === "e-pick") return { pick: true };
    else if (a === "e-try") return { play: s };
    else if (a === "e-save") return body(m, x);
    else if (a === "e-cancel") return { close: true };
    else return null;
    return {};
  }
  // What is being typed, letter by letter: kept, and nothing is drawn again under the hands.
  function typed(k, value, m) {
    if (!m) return false;
    const n = Number(value) || 0;
    if (k === "e-name") m.name = String(value);
    else if (k === "e-seconds") m.step.timing.seconds = Math.max(0, Math.min(86400, Math.round(n)));
    else if (k === "e-fade") m.step.timing.fade_seconds = Math.max(0, Math.min(600, Math.round(n)));
    else if (k === "e-evname") m.step.timing.event = String(value);
    else if (k === "e-snooze") m.snoozeMinutes = Math.max(0, Math.min(60, Math.round(n)));
    else return false;
    return true;
  }
  function change(k, value, m, x) {
    if (!/^e-/.test(k || "") || !m) return null;
    const s = m.step, n = Number(value);
    if (typed(k, value, m)) return { draw: k === "e-snooze" };
    if (k === "e-b") s.b = n;
    else if (k === "e-hue") { if (!s.on || !ownFx(fx(s, x), x)) setFx(s, ""); s.on = true; s.rgbw = x.fromHue(n); }
    else if (k === "e-vol") s.vol = n;
    else if (k === "e-clock") s.clock = n;
    else if (k === "e-time") { const [h, mi] = String(value).split(":").map(Number); if (!isNaN(h) && !isNaN(mi)) { m.h = h; m.m = mi; } return { draw: false }; }
    // The light can go down only over a time the schedule has: drawn again when that comes or goes.
    else if (k === "e-minutes") { const had = !!m.minutes; m.minutes = n || 0; return { draw: had !== !!m.minutes }; }
    else if (k === "e-overlap") { m.waitIfPlaying = n === 1; return { draw: false }; }
    else if (k === "e-once") { m.once = n === 1; return { draw: false }; }
    // The sunrise switch is there only with a slow start.
    else if (k === "e-fadein") { const had = !!m.fadeIn; m.fadeIn = n || 0; return { draw: had !== !!m.fadeIn }; }
    else if (k === "e-fadeout") { m.fadeOut = n || 0; return { draw: false }; }
    else if (k === "e-soundin") { m.soundIn = n || 0; return { draw: false }; }
    else if (k === "e-top") { s.timing.tap = n || 0; return { draw: false }; }
    else if (k === "e-end") {
      const was = !!s.other;
      s.other = value === "other";
      if (s.other) Object.assign(s.timing, { end: TIMER, seconds: s.timing.end === TIMER && s.timing.seconds ? s.timing.seconds : 300 });
      else if (value === "hold") Object.assign(s.timing, { end: HOLD, seconds: 0 });
      else if (value === "track") Object.assign(s.timing, { end: TRACK, seconds: 0 });
      else Object.assign(s.timing, { end: TIMER, seconds: Math.max(1, Number(String(value).slice(1)) || 300) });
      return { draw: was || s.other };
    }
    else if (k === "e-copy") {
      const from = value === "" || !x.item ? null : x.item(Number(value));
      if (!from) return { draw: false };
      const c = open("ring", null, from);
      m.steps = c.steps; m.current = 0;
      if (!m.name) m.name = c.name;
    }
    else return null;
    return { draw: true };
  }
  return { STEPS, step0, open, sound, body, text, draw, press, typed, change };
})();
/* PAGE-PART-END editor.js */

const HatchModel = { BUTTONS, EDITOR, esc, clone, DAYS, FX_MORE, fxOf, recName, recTarget, recTempName, staleRecordings, REC_FETCH_MAX_MS, REC_TEMP_KEEP_MS, REC_PIECE, crcHex, b64, pieceSize, sendPieces, WAV, recAsIs, wavName, wavSize, wavMinutes, wavTooLong, mixMono, wavFile, takeChunk, joinChunks, recClock, recTitle, cutName, daysMask,
  fadeIn, fadeOut, sunriseOf, zoneNow, ymdAdd, ymdDow, nextRun, skipping, onceDone, nextSched,
  appConfigId, capsOf, HATCH_ACTIONS, slugOf, hatchActionPrefixes, actionPrefixFor, HATCH_STEPS, STOCK_DIR, stepFromHatch, stepToHatch, timingToHatch, itemFromHatch, planToHatch, ringSave, schedSave, schedFromHatch,
  listsFromHatch, readHatchItems, readHatchStock, unb64, stockFinder, STOCK, stockRead, stockInRingOrder, stockFile, stockStep, stockItem, stockSchedule, stockWhen, hatchError, musicOf, withMusic, musicFor, musicMatch, musicConfig, MUSIC_PIECES, REV_OPS, withRev, hatchReply, slowLight, NOISE, watchIds, LIST_SUFFIXES, changed, TRAVEL_MAX_MS, travelling, travelFromHistory, quietGaps, renderTiles, renderDevCard };
/* HATCH-MODEL-END */
const WITH_SOUND = "With the sound";   // the name of the effect in the Light Effect select of the Hatch
const dayName = (date) => { const [Y, M, D] = date.split("-").map(Number); return new Date(Y, M - 1, D).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); };

// Fallback for earlier firmware without device history: a short list of what was last done to this Hatch and by whom,
// read from Home Assistant's own logbook, for this Hatch's sound, light, favourite and toddler lock, the last 24
// hours; nothing is stored. Who did it is in each line: a person (named from person.* and its user_id), an
// automation, or nobody, which is the Hatch itself (a button, its own schedule, a restart).
const LOG_HOURS = 24, LOG_SHOW = 8;
const STOCK_TITLE = Object.fromEntries(Object.entries(STOCK_FILE).map(([name, file]) => [file, name]));   // the built-in sounds by file
const soundTitle = (uri) => {
  const u = String(uri || ""); if (!u || u === "unknown" || u === "unavailable") return "";
  if (u.startsWith("sendspin") || u.startsWith("media-source")) return "Music";
  if (u.startsWith("hatch-tone")) return "the alarm tone";
  const f = decodeURIComponent(u.split("?")[0].split("/").pop() || ""); return f ? (CATALOG[f] ? CATALOG[f][0] : STOCK_TITLE[f] || prettyName(f)) : "";
};
function recentTitle(stem) {
  const matches = (file) => file.replace(/\.[a-z0-9]+$/i, "") === stem;
  const file = Object.keys(CATALOG).find(matches) || Object.keys(STOCK_TITLE).find(matches);
  return file ? soundTitle(file) : stem;
}
class HatchApp extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tab = "play"; this._set = ""; this._lib = "sound"; this._rev = 0; this._sig = "";
    this._ring = null; this._scheds = null; this._edit = null; this._menu = null;
    this._toast = ""; this._busy = false; this._working = "";
    this._library = null; this._libRaw = null; this._stars = new Set(); this._nowUri = null; this._showTimer = false;
    this._ok = {}; this._vol = null; this._lastVol = 0; this._showArch = false;
    this._pick = null; this._pickPlay = { step: null, kind: 0, q: "" };
    this._day = DAYS[new Date().getDay()][0];
    const root = this.shadowRoot;
    root.addEventListener("click", (e) => this._click(e));
    // A playlist picture that does not load (Music Assistant's own pictures are not reachable from everywhere) gives
    // way to the icon under it, and is not asked for again.
    root.addEventListener("error", (e) => {
      const t = e.target;
      if (!t || t.tagName !== "IMG") return;
      if (t.classList?.contains("pic")) { t.remove(); return; }
      if (!t.dataset.mus) return;
      (this._badImg || (this._badImg = new Set())).add(t.getAttribute("src")); t.remove();
    }, true);
    root.addEventListener("change", (e) => this._change(e));
    root.addEventListener("input", (e) => this._input(e));
    const release = () => { clearTimeout(this._busyT); this._busyT = setTimeout(() => { this._busy = false; this._update(); }, 900); };
    root.addEventListener("pointerdown", (e) => { if (e.target.matches("input[type=range]")) { this._busy = true; clearTimeout(this._busyT); } });
    root.addEventListener("pointerup", release);
    root.addEventListener("pointercancel", release);
    // A line under the bar once the page has moved under it.
    root.addEventListener("scroll", (e) => { const sc = e.target; if (!sc.classList || !sc.classList.contains("scroll") || !this._pageEl || !this._pageEl.contains(sc)) return;
      const lift = sc.scrollTop > 6; if (lift !== this._lift) { this._lift = lift; const b = root.querySelector(".bar"); if (b) b.classList.toggle("lift", lift); } }, true);
  }
  // Card options (all optional; README has the table):
  //   device, ha_header, home_path, logo, ha_base    the first Hatch, the toolbar, the way back, the mark, uploads
  //   catalog_url, art_base, stream_base             where titles, pictures and streamed tracks come from
  //   relay { name: label }                          other Home Assistants' Hatches, through the relay integration
  //   place, themes { name: { "--bg": ... } }        this server's own place name; colors while a place is shown
  //   place_var, place_event                         a window variable naming the place to list, and the window
  //                                                  event that says it changed (a host page that picks a place)
  //   sort_last                                      Hatches whose name starts with this word go last in their group
  //   action_prefix                                  the firmware's action prefix (its ESPHome name), where the app
  //                                                  cannot find it: a name, or { "<entity prefix>": "<name>" }
  setConfig(config) {
    this._config = config || {};
    const own = this._config.art_base, art = () => { ART_BASE = own == null ? (CAT_BASE ? `${CAT_BASE}art/` : "") : artBase(own); };
    art();
    const urls = this._config.catalog_url ? [String(this._config.catalog_url)] : [HERE && `${HERE}catalog.json?v=${VERSION}`, `${CDN}catalog.json`].filter(Boolean);
    loadCatalog(urls).then((got) => { art(); if (got) { this._rev++; this._update(); } });
    const last = String(this._config.sort_last || "").trim().replace(/[^\w' -]/g, "");
    this._sortLast = last ? new RegExp(`^${last}\\b`, "i") : null;
    if (this.isConnected) this._listenPlace();
  }
  getCardSize() { return 12; }
  // The Home Assistant this app is on is `_home`; `_hass` is the one the open Hatch belongs to (see FarSite).
  get _hass() { const f = this._site && this._far && this._far[this._site]; return f && f.view ? f.view : this._home; }
  set _hass(h) { this._home = h; }
  _hassOf(site) { const f = site && this._far && this._far[site]; return f && f.view ? f.view : site ? null : this._home; }
  // Runs fn as if the Hatches of `site` were the open ones (for the list, which shows Hatches of every place).
  _as(site, fn) { const was = this._site; this._site = site; try { return fn(); } finally { this._site = was; } }
  // Which place's Hatches to list: undefined for every Hatch, each relay place's under its name; null for this
  // server's own; a relay place's name for that one. A page the card sits in may pick: card option `place_var` names
  // the window variable it keeps the pick in, `place_event` the window event it sends when the pick changes.
  _place() { const k = this._config.place_var, v = k ? window[k] : undefined; return v === undefined ? undefined : v || null; }
  _inPlace(d) { const pl = this._place(); return pl === undefined || (d.site || null) === pl; }
  _farSites() {
    if (!this._far) {
      this._far = {};
      const places = (this._config && this._config.relay) || {};
      for (const [name, label] of Object.entries(places)) this._far[name] = new FarSite(this, name, label);
    }
    return Object.values(this._far);
  }
  _farTick() {
    if (!this._home || !this._home.user || !this._home.user.is_admin) return;
    for (const f of this._farSites()) {
      const every = this._site === f.name ? 2000 : 15000;
      if (Date.now() - f.at > every) f.poll().then(() => {
        if (this._dev === null && this._wantDev) { const hit = this._devices().find((d) => d.p === this._wantDev && this._inPlace(d)); if (hit) { this._wantDev = null; this._open(hit.p); return; } }
        this._rev++; this._update();
      });
    }
  }
  set hass(hass) {
    this._hass = hass;
    this._colors();
    if (this._dev === undefined) this._pickDevice();
    chrome.keep(this, hass);
    // Home Assistant hands over a new object for every state that changes anywhere in the house. Nothing is worked
    // out for it unless a state this screen is drawn from was replaced (_watchChanged).
    if (this._stage && !this._watchChanged()) return;
    this._update();
  }
  // The entities the screen now shown is drawn from (watchIds): for an open Hatch everything of its own that is not
  // noise, its scripts, its two automations, and Music Assistant's player for it; for the list
  // of Hatches a few of each. None in an editor, so that nothing redraws under the hands. The list is made again
  // when the registry or what is shown changes (and with _scan, every five seconds at most), not for every state.
  _watchList() {
    const h = this._hass, p = this._dev, w = this._watch;
    if (this._edit || !h || !h.states) return [];
    const scan = this._scan(h, this._site);
    if (w && w.scan === scan && w.dev === p && w.site === this._site && w.rev === this._rev) return w.ids;
    let ids;
    if (p) {
      const d = this._devices().find((x) => x.p === p), ma = this._maEntity(p);
      const autos = [`${p}_touch_ring`].map((id) => this._autoEntity(id));
      ids = watchIds(scan.byPrefix[p] || [], (d && d.device_id && scan.byDevice[d.device_id]) || [], autos, ma ? [ma.entity_id] : []);
    } else {
      const here = this._devices().filter((d) => !d.site);
      ids = watchIds(...here.map((d) => LIST_SUFFIXES.map(([domain, suffix]) => `${domain}.${d.p}_${suffix}`)), Object.values(this._travelIds || {}), here.map((d) => (this._maEntity(d.p) || {}).entity_id));
    }
    this._watch = { scan, dev: p, site: this._site, rev: this._rev, ids };
    return ids;
  }
  // Whether one of those states was replaced since the screen was last drawn from them (or the registry, or the
  // list of actions, changed). Each "yes" moves _stateRev on, which is what _update() goes by.
  _watchChanged() {
    const h = this._hass;
    if (!h || !h.states) return false;
    const ids = this._watchList(), seen = this._seen || (this._seen = new Map()), acts = h.services && h.services.esphome;
    if (h.devices === this._seenDevs && h.entities === this._seenEnts && acts === this._seenActs && !changed(ids, h.states, seen)) return false;
    seen.clear(); for (const id of ids) seen.set(id, h.states[id]);
    this._seenDevs = h.devices; this._seenEnts = h.entities; this._seenActs = acts;
    this._stateRev = (this._stateRev || 0) + 1;
    return true;
  }
  _listenPlace() {
    const pe = String((this._config && this._config.place_event) || "");
    if (pe && !this._placeFn) { this._placeFn = () => this._onPlace(); window.addEventListener(pe, this._placeFn); }
  }
  _onPlace() {
    const d = this._dev && this._devices().find((x) => x.p === this._dev);
    if (d && !this._inPlace(d)) this._open(null);
    else if (!this._dev) { const here = this._devices().filter((x) => this._inPlace(x)); if (here.length === 1) this._open(here[0].p); }
    this._rev++; this._update();
  }
  connectedCallback() {
    this._listenPlace();
    this._dayQuery = window.matchMedia?.("(prefers-color-scheme: light)");
    this._dayChanged = () => this._colors();
    this._dayQuery?.addEventListener?.("change", this._dayChanged);
    this._colors();
    chrome.on(this, { keepHeader: !!(this._config && this._config.ha_header) });
    if (!this._mq && window.matchMedia) { this._mq = window.matchMedia("(max-width: 870px)"); this._mqFn = () => { if (this._hass) this._update(); }; }
    if (this._mq) this._mq.addEventListener("change", this._mqFn);
    clearInterval(this._tickT); this._tickT = setInterval(() => this._tick(), 1000);
    if (this._hass) this._update();   // the bar's button depends on Home Assistant's toolbar being hidden, known only here
  }
  disconnectedCallback() {
    this._preview?.stop();
    this._dropRecording();
    this._dayQuery?.removeEventListener?.("change", this._dayChanged);
    chrome.off(this);
    clearInterval(this._tickT);
    if (this._mq) this._mq.removeEventListener("change", this._mqFn);
  }

  /* ---------- the bar ---------- */
  // As the only card of a panel view the app is the whole page; Home Assistant's own toolbar is hidden (app-kit's `chrome`)
  // unless the card has `ha_header: true`. The bar's button is then the way back: to the page that hosts the card,
  // if one does (app-kit's `hosted`), else to card option `home_path`; with more than one Hatch,
  // from a Hatch back to the list of them. With nowhere to go back to it is Home Assistant's menu, where the sidebar
  // is not kept open. `logo` (an image address) is the mark
  // beside the name.
  _bar(devs, d) {
    const lit = chrome.active(this);
    const e = this._dev ? this._edit : null, deep = e || (this._dev && this._pick);
    // In an editor the bar says what is being edited, and its button leaves it (as Cancel does).
    const set = deep ? null : this._setOpen();
    const title = set ? set[1] : this._dev && this._pick ? (this._pick.music ? "Choose a playlist" : "Choose a sound") : e ? (e.kind === "ring" ? (e.index == null ? "New touch ring item" : "Edit touch ring item") : e.id ? "Edit schedule" : "New schedule") : this._dev && d ? d.name : "Hatch";
    const nav = this._dev && this._pick ? { icon: "mdi:chevron-left", act: "pickback", label: "Back", back: true } : e ? { icon: "mdi:chevron-left", act: "e-cancel", label: "Cancel", back: true }
      : set ? { icon: "mdi:chevron-left", act: "setback", label: set[2] ? "Buttons" : "Settings", back: true }
      : this._dev && devs.length > 1 ? { icon: "mdi:chevron-left", act: "devices", label: "All Hatches", back: true }
      : lit && (hosted(this) || this._config.home_path) ? { icon: "mdi:chevron-left", act: "ha-home", label: "Back", back: true }
        : lit && sidebarHidden(this._hass) ? { icon: "mdi:menu", act: "ha-menu", label: "Menu" } : null;
    const pw = this._dev && d && !deep && d.online ? this._power(d.p) : null;
    const pwr = this._pwr(pw);
    // A Hatch's screens have the top row of the Hatch's own page: the lamp, its name with what is on under it, the
    // battery, and the timer and "off" while something is on. (Before it, the way back to the list or to Home Assistant.)
    if (this._dev && d && this._caps().items) {
      if (deep) return `<button class="nav" data-act="${nav.act}" aria-label="Back">${I.back}</button><h1>${esc(title)}</h1>`;
      const l = this._st("light", "night_light"), m = this._st("media_player", "speaker"), on = l.state === "on", active = on || m.state === "playing" || m.state === "paused";
      const timer = this._is("script", "sleep_timer");
      return `${set ? `<button class="nav" data-act="setback" aria-label="Back">${I.back}</button>`
        : `${nav ? `<button class="nav" data-act="${nav.act}" aria-label="${esc(nav.label)}">${nav.back ? I.back : I.list}</button>` : ""}<button class="lampb" data-act="nowgo" aria-label="Light and sound">${on ? `<span class="lamp lit" style="${fxCss(this._effectNow(), l.attributes.rgbw_color)}"></span>` : `<span class="mark">${I.moon}</span>`}</button>`}
        <button class="tt now" data-act="nowgo"><h1>${esc(title)}</h1><small class="st">${esc(this._nowText(d))}</small></button>
        ${pwr}${d.online ? "" : d.away ? `<span class="pill away">Travel mode</span>` : `<span class="dot bad" title="Not reachable"></span>`}
        ${active && d.online ? `<button class="iconbtn ${this._showTimer || timer ? "on" : ""}" data-act="timerui" aria-label="Turn off after a while" aria-expanded="${!!this._showTimer}">${I.timer}</button><button class="iconbtn pow" data-act="alloff" aria-label="Turn off" title="Turn off">${I.power}</button>` : ""}`;
    }
    const end = !this._dev || !d || deep ? "" : d.online ? `${pwr}<span class="dot" title="Online" role="img" aria-label="Online"></span>` : d.away ? `<span class="pill away">Travel mode</span>` : `<span class="pill bad">Offline</span>`;
    return bar({ nav, mark: this._config.logo ? { image: this._config.logo } : { icon: "mdi:weather-night", color: "#c8b6ff" }, title, end, cls: this._lift ? "lift" : "" });
  }

  /* ---------- devices and entities ---------- */
  // Every Hatch: this Home Assistant's first, then each other place's (see FarSite), each group by name, with the
  // ones card option `sort_last` names after the rest.
  // The list is worked out once for each state of Home Assistant (and of each other place), however often it is asked for.
  _devices() {
    const far = this._farSites().filter((f) => f.view), h = this._home || {}, c = this._devCache;
    const key = [h.states, h.entities, h.devices, this._travelRev || 0].concat(far.map((f) => f.view));
    if (c && c.key.length === key.length && c.key.every((v, i) => v === key[i])) return c.list;
    const near = this._devicesOf(this._home, null), nearP = new Set(near.map((d) => d.p));
    const list = near.concat(...far.map((f) => this._devicesOf(f.view, f.name).filter((d) => !nearP.has(d.p))));
    this._devCache = { key, list };
    return list;
  }
  // The Hatches of one Home Assistant with each one's entity ids, which takes a pass over every state and the whole
  // registry: done again when the registry changes or five seconds have passed, not for every state that changes.
  // `lookups` keeps what was looked up in it (_devEntityOf, _maEntity).
  _scan(h, site) {
    const all = this._scans || (this._scans = {}), k = site || "", c = all[k];
    if (c && c.ents === h.entities && c.devs === h.devices && Date.now() - c.at < 5000) return c;
    const ids = Object.keys(h.states), found = [], byPrefix = {}, byDevice = {};
    for (const id of ids) { const m = id.match(/^select\.(.+)_stock_sound$/); if (m && h.states[`light.${m[1]}_night_light`]) { found.push(m[1]); byPrefix[m[1]] = []; } }
    for (const id of ids) { const name = id.slice(id.indexOf(".") + 1); for (const p of found) if (name.startsWith(`${p}_`)) byPrefix[p].push(id); }
    for (const e of Object.values(h.entities || {})) if (e.device_id) (byDevice[e.device_id] || (byDevice[e.device_id] = [])).push(e.entity_id);
    return (all[k] = { ents: h.entities, devs: h.devices, at: Date.now(), found, byPrefix, byDevice, lookups: new Map() });
  }
  _devicesOf(h, site) {
    const out = [];
    if (!h || !h.states) return out;
    for (const p of this._scan(h, site).found) {
      const id = `select.${p}_stock_sound`, st = h.states[id];
      if (!st) continue;
      const ent = h.entities && h.entities[id];
      const dev = ent && h.devices && h.devices[ent.device_id];
      const name = (dev && (dev.name_by_user || dev.name)) || (st.attributes.friendly_name || p).replace(/ Stock Sound$/, "");
      const online = st.state !== "unavailable", away = this._travelAway(h, site, p, ent && ent.device_id) && !online;
      out.push({ p, name, reg: dev && dev.name, site, device_id: ent && ent.device_id, sw: dev && dev.sw_version, online, away });
    }
    const late = (d) => (this._sortLast && this._sortLast.test(d.name) ? 1 : 0);
    return out.sort((a, b) => late(a) - late(b) || a.name.localeCompare(b.name));
  }
  // Travel mode takes a Hatch off the network on purpose, and Home Assistant then only says "unavailable". When its
  // Travel Mode switch was last seen on is kept here (0: it was off): seen while this app was open, else asked of
  // Home Assistant's history (once a Hatch and visit), else what this browser last saw. A Hatch counts as
  // travelling only for so long after that (travelling()); then it is offline like any other that is silent.
  _travelAway(h, site, p, deviceId) {
    const key = `${site || ""}:${p}`, t = this._travel || (this._travel = {}), ids = this._travelIds || (this._travelIds = {}), now = Date.now();
    if (!ids[key]) {
      const reg = deviceId && (this._scan(h, site).byDevice[deviceId] || []).find((x) => /^switch\..*_travel_mode$/.test(x));
      ids[key] = reg || (h.states[`switch.${p}_travel_mode`] ? `switch.${p}_travel_mode` : "");
    }
    const id = ids[key], st = id && h.states[id];
    if (!st) return false;
    const store = `hatch-app-travel-${key}`, keep = (at) => { t[key] = at; try { at ? localStorage.setItem(store, String(at)) : localStorage.removeItem(store); } catch (e) { /* ok */ } };
    // Seen on: the time is noted again once a minute, not for every state that changes.
    if (st.state === "on") { if (!(now - (t[key] || 0) < 60000)) keep(now); return true; }
    if (st.state === "off") { if (t[key] !== 0) keep(0); return false; }
    if (t[key] === undefined) {
      let kept = null; try { kept = localStorage.getItem(store); } catch (e) { /* storage blocked */ }
      // "1" was kept by a version that did not note the time: counted from now.
      if (kept === "1") keep(now); else t[key] = Number(kept) > 0 ? Number(kept) : 0;
      if (h.callWS) Promise.resolve().then(() => h.callWS({ type: "history/history_during_period", start_time: new Date(now - TRAVEL_MAX_MS).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true }))
        .then((r) => {
          const at = travelFromHistory(r && r[id], Date.now());
          if (at != null && at !== t[key]) { keep(at); this._travelRev = (this._travelRev || 0) + 1; this._rev++; this._update(); }
        }).catch(() => { /* this place gives no history: what the browser kept stands */ });
    }
    return travelling(t[key], now);
  }
  _pickDevice() {
    const devs = this._devices();
    let want = this._config.device;
    try { want = want || localStorage.getItem("hatch-app-device"); } catch (e) { /* storage blocked */ }
    const hit = devs.find((d) => d.p === want && this._inPlace(d));
    this._dev = hit ? hit.p : devs.length === 1 && !this._farSites().length ? devs[0].p : null;
    if (!hit && want) this._wantDev = want;   // perhaps a Hatch of another place, not heard of yet
    this._site = hit ? hit.site : null;
    if (this._dev) { this._lib = this._libFor(this._dev); this._loadData(); }
  }
  // Play opens on what there is to adjust: the sound while one plays or is paused, else the light while it is on.
  _libFor(p) {
    const s = (this._hass && this._hass.states) || {}, m = s[`media_player.${p}_speaker`], l = s[`light.${p}_night_light`];
    return m && (m.state === "playing" || m.state === "paused") ? "sound" : l && l.state === "on" ? "light" : "sound";
  }
  _open(p) {
    this._site = p ? (this._devices().find((d) => d.p === p) || {}).site || null : null;
    this._dropRecording();
    this._dev = p; this._activity = null; this._bw = {}; this._ring = null; this._scheds = null; this._edit = null; this._menu = null; this._tab = "play"; this._set = ""; if (p) this._lib = this._libFor(p); this._ctl = null;
    this._library = null; this._libRaw = null; this._stars = new Set(); this._pick = null; this._nowUri = null; this._showTimer = false;
    this._wantScan = null; this._seenFav = new Set(); this._starsRev = (this._starsRev || 0) + 1;
    this._ok = {}; this._vol = null; this._lastVol = 0; this._showArch = false;
    this._unmoved = false; this._music = null; this._playlists = null; this._musicSig = null; this._moveNotes = null; this._unread = false; this._musicKnown = true;
    if (p && this._hass) this._day = DAYS[this._now().dow][0];
    try { p ? localStorage.setItem("hatch-app-device", p) : localStorage.removeItem("hatch-app-device"); } catch (e) { /* ok */ }
    if (p) this._loadData();
  }
  _info() { return this._devices().find((d) => d.p === this._dev) || { name: this._dev }; }
  // Now and today on the clock of the open Hatch's Home Assistant: the one its automations and the Hatch run on.
  _now() { return zoneNow((this._hass.config || {}).time_zone); }
  _skips(x) { return skipping(x, this._now().ymd); }
  _id(domain, suffix) { return `${domain}.${this._dev}_${suffix}`; }
  _st(domain, suffix) { return this._hass.states[this._id(domain, suffix)]; }
  _is(domain, suffix, v = "on") { const s = this._st(domain, suffix); return !!s && s.state === v; }
  // Every action asked of Home Assistant goes through _svc. It rejects when Home Assistant or the Hatch refuses.
  // entity: an entity id or a list of them. quiet: without Home Assistant's own notice of a refusal (the caller
  // says what happened in its own words).
  _svc(domain, service, data, entity, quiet) {
    return this._hass.callService(domain, service, data || {}, entity ? { entity_id: entity } : undefined, ...(quiet ? [false] : []));
  }
  // The same, with a refusal shown as a message instead of thrown.
  _call(domain, service, data, entity) { return this._svc(domain, service, data, entity).catch((err) => this._say(err && err.message ? err.message : "That didn't work")); }
  // An action of the open Hatch's own firmware.
  _esp(action, data, quiet) { return this._svc("esphome", `${this._act()}_${action}`, data, null, quiet); }
  _say(msg) {
    this._toast = msg; this._rev++; this._update();
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { this._toast = ""; this._rev++; this._update(); }, 4000);
  }
  // An automation's entity by the id of its config; the list is made once for each state of Home Assistant.
  _autoIds() {
    const st = this._hass.states;
    if (this._autoFor !== st) {
      this._autoFor = st; this._autoMap = new Map();
      for (const k in st) if (k.startsWith("automation.")) { const a = st[k].attributes.id; if (a != null) this._autoMap.set(String(a), k); }
    }
    return this._autoMap;
  }
  _autoEntity(id) { return this._autoIds().get(String(id)); }

  /* ---------- data kept in Home Assistant ---------- */
  // The helper scripts this app keeps in Home Assistant, and with one of them the stars and the list of the card's
  // sounds. Returns which scripts are as this version writes them; one that is missing or from an older version is
  // rewritten the next time it is needed (not here: rewriting a script stops it, and a sleep timer may be counting).
  async _loadHelpers(p) {
    const api = (path) => this._hass.callApi("GET", path), ok = {};
    await Promise.all(["sound", "sleep_timer"].map(async (k) => {
      if (!this._hass.states[`script.${p}_${k}`]) return;
      const c = await api(`config/script/config/${p}_${k}`).catch(() => null);
      ok[k] = !!c && String(c.description || "").includes(SCRIPT_REV);
    }));
    let lib = null;
    if (this._hass.states[`script.${p}_library`]) {
      const c = await api(`config/script/config/${p}_library`).catch(() => null);
      lib = c && c.variables && c.variables.hatch_library;
    }
    if (p !== this._dev) return ok;
    this._stars = new Set((lib && lib.stars) || []); this._starsRev = (this._starsRev || 0) + 1;
    if (lib && lib.scanned) { this._setLibrary(lib.files || []); this._libraryRead = lib.scanned; this._readRecordings(); }
    else this._wantScan = p;   // never read: the app reads it by itself (_autoScan), nobody has to press a button
    return ok;
  }

  /* ---------- the touch ring and the schedules, which the Hatch keeps ---------- */
  // (The rules are in the block above: listsFromHatch, ringSave, schedSave, musicConfig.) The lists shown are what
  // the Hatch gave when it was last read: when it is opened, after every change made here, and when the Hatch says
  // they changed (_tick). Home Assistant keeps nothing of them but the playlists (_saveMusic).
  _hatchLib() { return { stockFile: STOCK_FILE, title: (uri) => soundTitle(uri) }; }
  _admin() { return !!(this._hass.user && this._hass.user.is_admin); }
  // One of the two actions, with its reply.
  _hatchCall(action, data, p = this._dev) {
    return this._hass.callWS({ type: "call_service", domain: "esphome", service: `${this._act(p)}_${action}`, service_data: data || {}, return_response: true }).then((r) => r && r.response);
  }
  // One request of the Hatch's page. Rejects with the Hatch's own words when it refuses. A request that changes
  // the lists carries the revision this app last read of that Hatch (`_based`, from the lists shown or from the
  // answer to the change before it); the Hatch answers 409 when its lists are no longer those: the error then has
  // `conflict`, and nothing is sent again until the lists were read again.
  async _hatchDo(ask, p = this._dev) {
    const based = this._based || (this._based = {});
    const r = hatchReply(await this._hatchCall("hatch_request", { body: JSON.stringify(withRev(ask, based[p])) }, p));
    const conflict = r.conflict && REV_OPS.has(ask.op);   // (other requests answer 409 for reasons of their own)
    if (REV_OPS.has(ask.op) && (r.ok || conflict)) based[p] = r.ok ? r.rev : null;
    // `refused`: the Hatch answered, and said no (as against no answer at all).
    if (!r.ok) throw Object.assign(new Error(r.error), { conflict, refused: r.answered && !conflict });
    return r;
  }
  _basedOn(p, rev) { (this._based || (this._based = {}))[p] = Number.isFinite(rev) ? rev : null; }
  async _hatchLists(p = this._dev) { return listsFromHatch(await readHatchItems((offset) => this._hatchCall("hatch_items", { offset }, p)), this._hatchLib(), this._now()); }
  // Settings, Buttons. this._ctl: null (not asked), { p, busy }, { p, none } (a firmware without the request, or no
  // answer), or { p, c, sw }: the Hatch's answer to {"op":"controls"} and what Home Assistant had for the lock then
  // (_lockSeen: when that changes, the Hatch is asked again: _ctlDue).
  _ctlNow() { return this._ctl && this._ctl.p === this._dev && this._ctl.c ? this._ctl.c : null; }
  // The lock by hand (the switch) and the lock as it is ("Buttons Locked", firmware 2026.12.66 on), as Home Assistant has them.
  _lockSeen() { const e = this._devEntity("binary_sensor", "buttons_locked"), b = e && this._hass.states[e]; return `${(this._st("switch", "toddler_lock") || {}).state}|${b ? b.state : ""}`; }
  _locked() { const c = this._ctlNow(), e = this._devEntity("binary_sensor", "buttons_locked"), b = e && this._hass.states[e]; return c ? !!c.lock : b && b.state !== "unavailable" ? b.state === "on" : this._is("switch", "toddler_lock"); }
  async _ctlLoad(p = this._dev) {
    const was = this._ctl && this._ctl.p === p ? this._ctl : null;
    if (!p || !this._caps(p).items || (was && was.busy)) return;
    const sw = p === this._dev ? this._lockSeen() : "";
    this._ctl = { ...(was || { p }), busy: true };
    this._clockMinute = Math.floor(Date.now() / 60000);
    let next;
    try {
      const r = await this._hatchCall("hatch_request", { body: JSON.stringify({ op: "controls" }) }, p);
      let c = null;
      try { c = r && r.status === 200 ? JSON.parse(r.body) : null; } catch (e) { c = null; }
      next = c && c.local_controls && c.local_controls.child_lock ? { p, c, sw, night: !!c.night } : { p, none: true, sw };
    } catch (err) { next = was && was.c ? { p, c: was.c, sw, night: was.night } : { p, none: true, sw }; }
    if (p !== this._dev) return;   // another Hatch was opened meanwhile
    this._ctl = next; this._rev++; this._update();
  }
  // Called while one of the Buttons screens is drawn: reads what is not read yet, and again when the lock changed.
  _ctlDue() {
    const k = this._ctl && this._ctl.p === this._dev ? this._ctl : null;
    if (k && (k.busy || k.sw === this._lockSeen())) return;
    Promise.resolve().then(() => this._ctlLoad());
  }
  // ----- Every screen under Settings, Buttons is drawn by BUTTONS:
  // the Hatch's own page's file (PAGE-PART buttons.js above). Here is only what this app has of its own for them.
  // What the Hatch says, for those screens: its answer to {"op":"controls"}. A firmware before 2026.12.68 does not
  // tell what the night light button turns on: that is read from its sensor then. A firmware without the request at
  // all (before 2026.12.66) has only that.
  _bModel() {
    const c = this._ctlNow(), saved = this._caps().nightSet ? this._nightSaved() : null;
    if (c) { if (!this._ctl.night && saved) c.night = saved; return c; }
    return saved ? { night: saved } : null;
  }
  // What is being chosen on them and is not saved yet (forgotten when another Hatch is opened or another screen shown).
  _bWork() { return this._bw || (this._bw = {}); }
  _bPlace() {
    return { a: "data-act", lit: this._is("light", "night_light"), colors: COLORS, css: cssColor, hue: rgbwToHue, fromHue: hueToRgbw,
      level: (v, k) => `<div class="row last">${I.sun}<input type="range" min="1" max="100" step="1" value="${v}" data-k="${k}" data-label="lbn" aria-label="Brightness"><span id="lbn" class="val">${v}%</span></div>` };
  }
  _bScreen(which) {
    this._ctlDue();
    const m = this._bModel();
    if (which === "lock" && !(m && m.local_controls)) {
      // A firmware before 2026.12.66: the one switch it has, and the night light button's light where it can be set.
      return `      <section>
        ${this._switch("Child Lock", this._id("switch", "toddler_lock"), this._is("switch", "toddler_lock"))}
      </section>
      ${m && m.night ? `<section class="navs"><button class="navrow plain" data-act="set" data-v="night"><span class="two">${BUTTONS.TITLES.night[0]}<small>${m.night.b}%</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button></section>` : ""}`;
    }
    return BUTTONS.draw(which, m, this._bWork(), this._bPlace());
  }
  // A request of those screens. The Hatch's own page asks {"op":"night"}; a firmware before 2026.12.68 has no such
  // request with values through Home Assistant, and is asked by its two actions instead.
  async _bSend(ask) {
    if (ask.op === "night" && !(this._ctlNow() && this._ctl.night)) {
      if (ask.rgbw) await this._esp("night_light_set", { red: ask.rgbw[0], green: ask.rgbw[1], blue: ask.rgbw[2], white: ask.rgbw[3], brightness: ask.b });
      else await this._esp("night_light_capture", {});
      return;
    }
    await this._hatchDo(ask);
  }
  // What follows from a press on one of them (buttons.js, press()): the change is shown at once, the Hatch is asked,
  // and then read again.
  async _bDo(r) {
    if (!r.ask) { if (r.say) this._say(r.say); this._rev++; this._update(); return; }
    const c = this._ctlNow();
    if (c && r.guess) r.guess(c);
    this._rev++; this._update();
    let yes = true;
    try { await this._bSend(r.ask); } catch (err) { yes = false; this._say(err && err.message ? err.message : "The Hatch said no"); }
    if (yes) {
      if (r.done) r.done();
      if (r.go != null && BUTTONS.TITLES[this._set]) this._set = r.go;
      if (r.say) this._say(r.say);
    }
    await this._ctlLoad();
    this._rev++; this._update();
  }
  // The favorites the Hatch's own app left on the card, offered for the touch ring (Settings, Sound).
  // this._stock: null (not asked), { p, busy }, { p, none }, { p, error }, or { p, items: [stockItem() + added],
  // scheds: [stockSchedule() + added] }: the favorites in the old ring's order, then the schedules the app had.
  async _stockLoad(p = this._dev) {
    if (this._stock && this._stock.busy) return;
    this._stock = { p, busy: true }; this._rev++; this._update();
    let next;
    try {
      if (!this._library) await this._scanLibrary(true);   // each sound is found by its file's name on the card
      const bytes = await readHatchStock((offset) => this._hatchCall("hatch_stock", { offset }, p));
      if (!bytes) next = { p, none: true };
      else {
        const find = stockFinder(this._library, STOCK_FILE), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const named = (step) => (step.uri ? soundTitle(step.uri) : step.rainbow ? "Rainbow" : (() => { const c = COLORS.find(([, v]) => same(v, step.rgbw)); return c ? `${c[0]} light` : "Light"; })()).slice(0, 24);
        const read = stockRead(bytes), items = stockInRingOrder(read).map((x) => stockItem(x, find, named)).filter(Boolean);
        const scheds = read.schedules.map((x) => stockSchedule(x, read, find, named)).filter(Boolean);
        next = items.length || scheds.length ? { p, items, scheds } : { p, none: true };
      }
    } catch (err) { next = { p, error: err && err.message ? err.message : "They could not be read" }; }
    if (p !== this._dev) return;   // another Hatch was opened meanwhile
    this._stock = next; this._rev++; this._update();
  }
  // One of them (or, with -1, every one not added yet) onto the end of the touch ring. The Hatch says why not (a full ring).
  async _stockAdd(i) {
    const k = this._stock, list = !k || !k.items || k.p !== this._dev ? [] : i < 0 ? k.items.filter((x) => !x.added) : [k.items[i]].filter(Boolean);
    let added = 0;
    for (const it of list) {
      if (it.added) continue;
      try { await this._hatchDo({ op: "ring_save", name: it.name, step: it.step, plan: it.plan }); it.added = true; added++; }
      catch (err) { this._say(err && err.message ? err.message : "The Hatch said no"); break; }
    }
    if (added) await this._reread().catch(() => this._notRead());
    this._rev++; this._update();
  }
  // One of the app's schedules into the schedules here. The Hatch says why not (no room left).
  async _stockAddSched(i) {
    const k = this._stock, it = k && k.scheds && k.p === this._dev ? k.scheds[i] : null;
    if (!it || it.added) return;
    try {
      await this._hatchDo({ op: "sched_save", name: it.name, h: it.h, m: it.m, days: it.days, minutes: it.minutes, enabled: true, step: it.step, plan: it.plan });
      it.added = true;
      await this._reread().catch(() => this._notRead());
    } catch (err) { this._say(err && err.message ? err.message : "The Hatch said no"); }
    this._rev++; this._update();
  }
  _stockLines() {
    const k = this._stock && this._stock.p === this._dev ? this._stock : null;
    const state = !k ? "Not read yet" : k.busy ? "Reading…" : k.none ? "None on this Hatch" : k.error ? esc(k.error)
      : `${k.items.length} found${k.scheds.length ? `, ${k.scheds.length} schedule${k.scheds.length === 1 ? "" : "s"}` : ""}`;
    const about = (it) => [it.step.uri ? esc(soundTitle(it.step.uri)) : "", it.step.on ? (it.step.rainbow ? "rainbow" : `light ${it.step.b}%`) : "", it.plan.extra.length ? `${it.plan.extra.length + 1} steps` : "",
      it.more ? `${it.more} more left out` : "", it.missing.length ? `not on the card: ${esc(it.missing.join(", "))}` : ""].filter(Boolean).join(" · ");
    const rows = !k || !k.items ? "" : k.items.map((it, i) => `<div class="line"><span class="two">${esc(it.name)}<small>${about(it)}</small></span><button class="small ${it.added ? "" : "on"}" data-act="stock-add" data-v="${i}" ${it.added ? "disabled" : ""}>${it.added ? "Added" : "Add"}</button></div>`).join("")
      + (k.items.filter((x) => !x.added).length > 1 ? '<button class="ghost wide" data-act="stock-add" data-v="-1">Add all to the touch ring</button>' : "");
    const scheds = !k || !k.scheds ? "" : k.scheds.map((it, i) => `<div class="line"><span class="two">${esc(it.name)}<small>${stockWhen(it)}${it.missing.length ? ` · not on the card: ${esc(it.missing.join(", "))}` : ""}</small></span><button class="small ${it.added ? "" : "on"}" data-act="stock-sched" data-v="${i}" ${it.added ? "disabled" : ""}>${it.added ? "Added" : "Add schedule"}</button></div>`).join("");
    return `<div class="line"><span class="two">Hatch app favorites<small>${state}</small></span><button class="small" data-act="stock-read" ${k && k.busy ? "disabled" : ""}>Read</button></div>${rows}${scheds}`;
  }
  // Stores a schedule and returns the entry it is in (for a new one: the entry that was not there before).
  async _putSched(x, entry, p = this._dev) {
    const before = entry == null ? new Set((await this._hatchLists(p)).scheds.map((y) => y.entry)) : null;
    await this._hatchDo(schedSave(x, entry, this._hatchLib()), p);
    if (entry != null) return entry;
    const made = (await this._hatchLists(p)).scheds.find((y) => !before.has(y.entry));
    return made ? made.entry : null;
  }
  // Opens a Hatch: its lists, the playlists Home Assistant keeps beside them, the helpers. A Hatch whose firmware
  // does not keep its lists (capsOf: items) is not read and nothing is written for it: it gets the screen that
  // says to update it (_outdated).
  async _loadData() {
    const p = this._dev, admin = this._admin();
    if (!this._caps(p).items || this._loading === p) return;
    this._loading = p;
    try {
      let lists = null, music = { ring: {}, sched: {}, lost: [] };
      this._musicKnown = true;
      // LEGACY-MOVE (remove after 2.2): these four lines, and `moved === undefined &&` in the one after them.
      const moved = await this._legacyMove(p);
      if (p !== this._dev) return;
      this._unmoved = moved === null;
      if (moved) music = moved;
      if (moved === undefined && admin && this._autoEntity(`${p}_touch_ring`)) {
        const cfg = await this._hass.callApi("GET", `config/automation/config/${p}_touch_ring`).catch(() => null), kept = cfg && cfg.variables && cfg.variables.hatch_meta;
        if (kept && kept.hatch === 1 && kept.music) music = { ring: kept.music.ring || {}, sched: kept.music.sched || {}, lost: kept.music.lost || [], left: kept.music.left || [] };
        // The automation is there and could not be read: what it keeps is not known, and it is left alone until it is (_saveMusic).
        if (!cfg) this._musicKnown = false;
      }
      try { lists = await this._hatchLists(p); } catch (err) { lists = null; }
      const ok = await this._loadHelpers(p);
      if (p !== this._dev) return;
      this._music = music; this._ok = ok;
      if (lists) this._setLists(lists);
      else { this._ring = { items: [], room: 0, schedRoom: false }; this._scheds = []; this._unread = true; this._readAt = Date.now(); }
      this._rev++; this._update();
      if (lists) this._saveMusic().catch(() => {});
      this._dropSpotifyPulse().then((gone) => { if (gone) { this._rev++; this._update(); } }).catch(() => {});
    } finally { if (this._loading === p) this._loading = null; }
  }
  // The lists as read, with each step's playlist from what Home Assistant keeps: laid on the lists by the items'
  // names every time (musicMatch), so that a list changed elsewhere keeps its playlists with their items.
  _setLists(lists) {
    const m = this._music = musicMatch(this._music, lists);
    const items = lists.ring.map((it) => withMusic(it, m.ring[it.i])), scheds = lists.scheds.map((x) => withMusic(x, m.sched[x.entry]));
    this._ring = { items, room: lists.room, schedRoom: lists.schedRoom, rev: lists.rev, stepEvents: lists.stepEvents };
    this._scheds = scheds; this._unread = false; this._readAt = Date.now();
    this._basedOn(this._dev, lists.rev);
  }
  // The lists could not be read after a change the Hatch took: what is shown may not be what it has. Nothing is
  // changed from this view; the read is tried again every few seconds (_watchHatch).
  _notRead() { this._unread = true; this._readAt = Date.now(); this._rev++; this._update(); }
  // Changes made elsewhere (another phone, the Hatch's page): every half minute the Hatch is asked for its lists'
  // revision alone (a read from offset -1, which costs the Hatch nothing), and they are read again when it moved.
  // Only while a Hatch is open and the app is on the screen. A Hatch that did not answer when it was opened is
  // tried again every few seconds.
  _watchHatch() {
    const p = this._dev, r = this._ring;
    if (!p || !r || (typeof document !== "undefined" && document.visibilityState && document.visibilityState !== "visible")) return;
    if (this._saving || this._working || this._reading || Date.now() - (this._readAt || 0) < (this._unread ? 5000 : 30000)) return;
    if (!this._info().online) { this._readAt = Date.now(); return; }
    this._reading = true; this._readAt = Date.now();
    const done = () => { this._reading = false; this._readAt = Date.now(); };
    (this._unread ? Promise.resolve(null) : this._hatchCall("hatch_items", { offset: -1 }, p))
      .then((probe) => (p === this._dev && this._ring === r && !this._edit && (!probe || probe.status !== 200 || probe.rev !== r.rev) ? this._reread() : null)).then(done, done);
  }
  // After a change: the lists read again, and the playlists carried to where their items now are. `ring`: the
  // items in the order they should now have (left out: as before). `edited`: { entry, x } for a schedule that was
  // stored (entry null: a new one, whichever entry it got), or { gone: entry } for one that was deleted here.
  // The playlists are laid out for the expected lists before the read, so that a read that fails loses none; a
  // view that was never read (_unread) carries nothing: what Home Assistant keeps stands as it is.
  async _reread(ring, edited) {
    const p = this._dev, carry = this._unread ? null : this._carry(ring, edited), entries = new Set((this._scheds || []).map((y) => y.entry));
    if (carry) this._music = carry((j) => j, null);
    const lists = await this._hatchLists(p);
    if (p !== this._dev) return;
    if (carry) { const fresh = lists.scheds.find((y) => !entries.has(y.entry)); this._music = carry((j) => (lists.ring[j] ? lists.ring[j].i : null), fresh ? fresh.entry : null); }
    this._setLists(lists);
    await this._saveMusic().catch(() => this._say("Couldn't save the playlist"));
    this._rev++; this._update();
  }
  // The playlists the items on the screen carry, as what is kept: place(j) is the place of the j-th ring item (null
  // when not known), `made` the entry a new schedule got. A playlist whose place is not known goes by its name alone.
  _carry(ring, edited) {
    const items = ring || this._ring.items, scheds = this._scheds, lost = ((this._music && this._music.lost) || []).slice(), left = ((this._music && this._music.left) || []).slice(), ed = edited || {};
    return (place, made) => {
      const out = { ring: {}, sched: {}, lost: lost.slice(), left }, put = (kind, at, m) => { if (!m) return; if (at == null) out.lost.push({ kind, name: m.name, steps: m.steps }); else out[kind][at] = m; };
      items.forEach((it, j) => put("ring", place(j), musicOf(it)));
      for (const z of scheds) if (z.entry !== ed.gone) put("sched", z.entry, musicOf(ed.x && ed.entry === z.entry ? ed.x : z));
      if (ed.x && ed.entry == null) put("sched", made, musicOf(ed.x));
      return out;
    };
  }
  // The playlists' automation (musicConfig), written when it is not what the lists ask for and taken away when
  // nothing is kept in it. Never from a view that was not read from the Hatch (_unread), and never while what the
  // automation keeps is not known (it was there and could not be read): it is read first, and what it keeps goes
  // under what the items on the screen carry. (LEGACY-MOVE: not while _unmoved, when that id is still 1.x's
  // automation with the ring in it.)
  async _saveMusic() {
    const p = this._dev, id = `${p}_touch_ring`, path = `config/automation/config/${id}`;
    if (!this._ring || this._unread || this._unmoved || !this._admin()) return;
    const lists = { ring: this._ring.items, scheds: this._scheds }, has = !!this._autoEntity(id), ma = this._maEntity();
    let music = { ...musicFor(lists), lost: ((this._music && this._music.lost) || []).slice(), left: ((this._music && this._music.left) || []).slice() };
    if (this._musicKnown === false && has) {
      const now = await this._hass.callApi("GET", path).catch(() => null), kept = now && now.variables && now.variables.hatch_meta;
      if (!now || p !== this._dev) return;
      if (kept && kept.hatch === 1 && kept.music) {
        const k = musicMatch({ ring: kept.music.ring || {}, sched: kept.music.sched || {}, lost: kept.music.lost || [], left: kept.music.left || [] }, lists);
        music = { ring: { ...k.ring, ...music.ring }, sched: { ...k.sched, ...music.sched }, lost: k.lost.concat(music.lost.filter((l) => !k.lost.some((x) => x.kind === l.kind && x.name === l.name))), left: k.left };
        this._music = music; this._ring.items.forEach((it) => withMusic(it, music.ring[it.i])); this._scheds.forEach((x) => withMusic(x, music.sched[x.entry]));
      }
    }
    this._musicKnown = true;
    this._music = music;
    if (!(Object.keys(music.ring).length + Object.keys(music.sched).length + music.lost.length + music.left.length)) {
      if (has) { await this._hass.callApi("DELETE", path); this._musicSig = null; }
      return;
    }
    if (!ma) return;   // Music Assistant's player is not there now: what is kept stays as it is
    const cfg = musicConfig({ device: this._info().name, music, lists, ma: ma.entity_id, light: this._id("light", "night_light"), speaker: this._id("media_player", "speaker"),
      favorite: this._id("sensor", "current_favorite"), step: this._devEntity("sensor", "routine_step") || this._id("sensor", "routine_step"),
      decision: this._devEntity("sensor", "schedule_decision") || this._id("sensor", "schedule_decision"), touch: this._id("binary_sensor", "touch"), bottom: this._id("binary_sensor", "bottom_button"),
      items: `esphome.${this._act(p)}_hatch_items` });
    const sig = JSON.stringify(cfg);
    if (has && this._musicSig == null) {
      const now = await this._hass.callApi("GET", path).catch(() => null);
      if (now && ["alias", "description", "variables", "triggers", "actions"].every((k) => JSON.stringify(now[k]) === JSON.stringify(cfg[k]))) this._musicSig = sig;
    }
    if (has && this._musicSig === sig) return;
    await this._hass.callApi("POST", path, cfg);
    this._musicSig = sig;
  }
  // Wakes that automation for what the app itself just started on the Hatch (the Hatch may not say that anything
  // changed: the same item again).
  _kickMusic() {
    const ent = this._autoEntity(`${this._dev}_touch_ring`);
    if (ent && !this._unmoved && this._hass.states[ent].state === "on") this._svc("automation", "trigger", { skip_condition: true }, ent, true).catch(() => {});
  }
  // Copies another Hatch's ring and schedules onto this one, in place: each of this Hatch's items and schedules is
  // replaced by one of the other's, what is left over is taken away, and what the other has more is added.
  async _copyToHatch(src) {
    const p = this._dev, lib = this._hatchLib();
    if (!this._caps(src).items) throw new Error("that Hatch's firmware needs updating");
    const cfg = await this._hass.callApi("GET", `config/automation/config/${src}_touch_ring`).catch(() => null), meta = cfg && cfg.variables && cfg.variables.hatch_meta;
    const l = await this._hatchLists(src), m = (meta && meta.hatch === 1 && meta.music) || {};
    const ring = l.ring.map((it) => withMusic(it, (m.ring || {})[it.i])), scheds = l.scheds.map((x) => withMusic(x, (m.sched || {})[x.entry]));
    const mine = this._ring.items.slice(), had = this._scheds.slice().sort((a, b) => a.entry - b.entry), music = { ring: {}, sched: {} };
    for (let j = 0; j < ring.length; j++) await this._hatchDo(ringSave(ring[j], j < mine.length ? mine[j].i : null, lib));
    for (let j = mine.length - 1; j >= ring.length; j--) await this._hatchDo({ op: "ring_delete", i: mine[j].i });
    for (let j = 0; j < scheds.length; j++) {
      const at = await this._putSched({ ...scheds[j], on: scheds[j].on !== false }, j < had.length ? had[j].entry : null);
      const m = musicOf(scheds[j]); if (m && at != null) music.sched[at] = m;
    }
    for (let j = had.length - 1; j >= scheds.length; j--) await this._hatchDo({ op: "sched_delete", i: had[j].entry });
    const lists = await this._hatchLists(p);
    lists.ring.forEach((it, j) => { const m = ring[j] && musicOf(ring[j]); if (m && m.name === it.name) music.ring[it.i] = m; });
    this._music = music; this._setLists(lists);
    await this._saveMusic().catch(() => {});
    return scheds.length;
  }
  _offActions() {
    const ma = this._caps().music ? this._maEntity().entity_id : null;
    return [
      // A playlist that Music Assistant is sending stops with the Hatch, or it would carry on unheard.
      ...(ma ? [{ if: [{ condition: "state", entity_id: ma, state: "playing" }], then: [{ action: "media_player.media_stop", target: { entity_id: ma }, continue_on_error: true }] }] : []),
      { action: "light.turn_off", target: { entity_id: this._id("light", "night_light") }, data: { transition: FADE_OFF } },
      { action: `script.${this._dev}_sound`, data: { op: "stop" }, continue_on_error: true },
      { action: "select.select_option", target: { entity_id: this._id("select", "stock_sound") }, data: { option: "None" } },
    ];
  }
  // The two helper scripts, as Home Assistant script configs.
  _scriptDefs() {
    const name = this._info().name;
    const sel = this._id("select", "stock_sound"), mp = this._id("media_player", "speaker"), T = { entity_id: mp };
    const is = (t) => [{ condition: "template", value_template: `{{ ${t} }}` }];
    const setVol = (v) => ({ action: "media_player.volume_set", target: T, data: { volume_level: v } });
    const ramp = (v) => ({ repeat: { count: VOL_STEPS, sequence: [setVol(v), { delay: { milliseconds: Math.round(VOL_FADE_MS / VOL_STEPS) } }] } });
    // Never quite to zero: the speaker treats volume 0 as "muted".
    const down = ramp(`{{ [from * (${VOL_STEPS} - repeat.index) / ${VOL_STEPS}, ${VOL_FLOOR}] | max }}`);
    const up = ramp(`{{ ([vol * repeat.index / ${VOL_STEPS}, ${VOL_FLOOR}] | max) if vol > 0 else 0 }}`);
    const started = [{ delay: { milliseconds: 250 } }, { wait_template: `{{ is_state('${mp}', 'playing') }}`, timeout: { seconds: 4 }, continue_on_timeout: true }];
    const selectNone = { action: "select.select_option", target: { entity_id: sel }, data: { option: "None" } };
    const playUri = [
      { if: is(`not is_state('${sel}', 'None')`), then: [selectNone] },
      { if: is("loop | default(true)"), then: [{ action: "media_player.repeat_set", target: T, data: { repeat: "one" } }] },
      { action: "media_player.play_media", target: T, data: { media_content_id: "{{ uri }}", media_content_type: "music" } },
    ];
    return {
      // Every sound change: the old sound fades out, the new one fades in, and the volume ends at `volume`.
      sound: {
        alias: `${name}: sound`, icon: "mdi:volume-high", mode: "restart",
        description: `Changes what the Hatch plays with a short fade out and in, as the original firmware did (${SCRIPT_REV}). Managed by the Hatch app.`,
        fields: { op: { description: "stock, uri, stop, pause, resume, volume or duck", example: "stock" }, sound: { description: "One of the twelve listed sounds (op stock)" },
          uri: { description: "Address of a sound file (op uri)" }, volume: { description: "Volume to end at, 0-100. Left out: the volume it had." }, loop: { description: "Repeat a sound file" } },
        sequence: [
          // "playing" here means audible: ramping a muted sound would unmute it for the length of the fade.
          { variables: { from: `{{ state_attr('${mp}', 'volume_level') | float(0.3) }}`, playing: `{{ is_state('${mp}', 'playing') and not (state_attr('${mp}', 'is_volume_muted') or false) }}` } },
          { variables: { vol: "{{ from if volume is not defined or volume is none or volume == '' else (volume | float(30)) / 100 }}" } },
          { choose: [
            { conditions: is("op == 'volume'"), sequence: [ramp(`{{ from + (vol - from) * repeat.index / ${VOL_STEPS} }}`)] },
            { conditions: is("op == 'duck'"), sequence: [{ if: is("playing"), then: [down] }] },
            { conditions: is("op in ['stop', 'pause']"), sequence: [
              { if: is("playing"), then: [down] },
              { choose: [{ conditions: is("op == 'pause'"), sequence: [{ action: "media_player.media_pause", target: T }] }],
                default: [selectNone, { action: "media_player.media_stop", target: T }] },
              { if: is("playing"), then: [{ delay: { milliseconds: 300 } }, setVol("{{ vol }}")] },
            ] },
            { conditions: is("op == 'resume'"), sequence: [setVol(VOL_FLOOR), { action: "media_player.media_play", target: T }, ...started, up] },
          ], default: [
            { if: is("playing"), then: [down], else: [setVol(VOL_FLOOR)] },
            { choose: [{ conditions: is("(uri | default('')) != ''"), sequence: playUri }],
              default: [{ action: "select.select_option", target: { entity_id: sel }, data: { option: "{{ sound }}" } }] },
            ...started, up,
          ] },
        ],
      },
      sleep_timer: {
        alias: `${name}: sleep timer`, icon: "mdi:timer-outline", mode: "restart",
        description: `Turns the Hatch off after a delay (${SCRIPT_REV}). Managed by the Hatch app.`,
        fields: { minutes: { description: "Minutes until off", example: 30 } },
        sequence: [{ delay: { minutes: "{{ minutes | int(30) }}" } }, ...this._offActions()],
      },
    };
  }
  // Writes the named helper scripts if they are missing or from an older version of this app.
  async _ensure(...which) {
    let made = false;
    for (const k of which) {
      const id = `${this._dev}_${k}`;
      if (this._ok[k] && this._hass.states[`script.${id}`]) continue;
      await this._hass.callApi("POST", `config/script/config/${id}`, this._scriptDefs()[k]);
      this._ok[k] = true; made = true;
    }
    if (made) await sleep(1500);
  }
  // A sleep timer that is counting is called off when something is started or everything is turned off.
  _stopTimer() {
    const id = `script.${this._dev}_sleep_timer`, st = this._hass.states[id];
    return st && st.state === "on" ? this._svc("script", "turn_off", {}, id).catch(() => {}) : Promise.resolve();
  }
  // The night light's own "Rainbow" switch.
  _rainbowSw() { return this._devEntity("switch", "rainbow"); }
  _rainbowOn() { const sw = this._rainbowSw(); return !!sw && (this._hass.states[sw] || {}).state === "on"; }
  // The night light's "Light Effect" select (the candle, the ocean and breathing), or null.
  _effectSel() { return this._devEntity("select", "light_effect"); }
  // What the light plays now: "", "rainbow" or one of FX_MORE.
  _effectNow() {
    const es = this._effectSel(), v = es ? String((this._hass.states[es] || {}).state || "").toLowerCase() : "";
    const k = v === "with the sound" ? "sound" : v;
    return FX_MORE.includes(k) ? k : this._rainbowOn() ? "rainbow" : "";
  }
  // The Hatch turns the light on for it if it is off, at the brightness it last had.
  async _startEffect(k) {
    const es = this._effectSel();
    if (!es || !FX_MORE.includes(k)) return;
    try { await this._svc("select", "select_option", { option: FX[k][0] }, es); }
    catch (err) { this._say(`Couldn't start that: ${err.message || err}`); }
  }
  // A color for the light as it is now. Breathing goes on in the new color (the Hatch ends an effect when the
  // color changes, so it is asked for again); the rainbow and the others end.
  async _setColor(data) {
    const keep = OWN_FX.find((k) => k === this._effectNow());
    await this._stopRainbow();
    await this._call("light", "turn_on", data, this._id("light", "night_light"));
    if (keep) await this._startEffect(keep);
  }
  // Ends the rainbow, and any other effect of the light.
  _stopRainbow() {
    const sw = this._rainbowSw(), jobs = [], es = this._effectSel();
    if (es && FX_MORE.includes(String((this._hass.states[es] || {}).state || "").toLowerCase())) jobs.push(this._svc("select", "select_option", { option: "None" }, es).catch(() => {}));
    if (sw && (this._hass.states[sw] || {}).state === "on") jobs.push(this._svc("switch", "turn_off", {}, sw).catch(() => {}));
    return Promise.all(jobs);
  }
  // setLight: also give the light the rainbow's first color (red), which is what it shows when the rainbow ends.
  // The color goes first: a color that arrives after the switch would end the rainbow again.
  async _startRainbow(setLight = true) {
    try {
      const sw = this._rainbowSw();
      if (!sw) throw new Error("this Hatch has no rainbow");
      if (setLight) {
        const l = this._st("light", "night_light");
        const b = l.state === "on" && l.attributes.brightness ? Math.round(l.attributes.brightness / 2.55) : 30;
        await this._call("light", "turn_on", { rgbw_color: RAINBOW[0], brightness_pct: Math.max(1, b), transition: FADE }, this._id("light", "night_light"));
      }
      await this._svc("switch", "turn_on", {}, sw);
    } catch (err) { this._say(`Couldn't start the rainbow: ${err.message || err}`); }
  }
  // Plays a sound file straight away, without a fade: the fallback when the sound script is missing.
  async _playUri(uri) {
    const mp = this._id("media_player", "speaker");
    if (this._st("select", "stock_sound").state !== "None") await this._call("select", "select_option", { option: "None" }, this._id("select", "stock_sound"));
    if (this._is("switch", "loop_sound")) await this._call("media_player", "repeat_set", { repeat: "one" }, mp);
    await this._call("media_player", "play_media", { media_content_id: uri, media_content_type: "music" }, mp);
    this._nowUri = uri; this._nowAt = Date.now();
  }
  // The volume to show and to hand to the sound script. During a fade the speaker reports the level it is passing
  // through, so until the fade ends this is the level it is heading to.
  _volNow() {
    const m = this._st("media_player", "speaker"), v = Math.round(((m && m.attributes.volume_level) || 0) * 100);
    if (this._vol != null && (this._is("script", "sound") || Date.now() < (this._volHold || 0))) return this._vol;
    this._vol = v;
    if (v > 0 && v !== this._lastVol) { this._lastVol = v; try { localStorage.setItem(`hatch-app-vol-${this._dev}`, String(v)); } catch (e) { /* ok */ } }
    return v;
  }
  _setVol(n) { this._vol = n; this._volHold = Date.now() + 1500; }
  _remember(key) { try { localStorage.setItem(`hatch-app-last-${this._dev}`, key); } catch (e) { /* ok */ } }
  // What the play button starts when nothing is playing: the last sound played from here, else the touch ring's current one.
  _lastKey() {
    let k = ""; try { k = localStorage.getItem(`hatch-app-last-${this._dev}`) || ""; } catch (e) { /* ok */ }
    if (k && this._entry(k)) return k;
    const cur = Number((this._st("sensor", "current_favorite") || {}).state), r = this._ring, it = r && (r.items.find((z) => z.i === cur) || r.items[0]);
    const s = it && it.steps[0];
    return s && s.sound && s.sound !== "None" ? s.sound_uri || `stock:${s.sound}` : "";
  }
  // Every sound change from the app goes through the sound script: op is stock, uri, stop, pause, resume, volume or duck.
  async _sound(op, d = {}) {
    const mp = this._id("media_player", "speaker"), sel = this._id("select", "stock_sound");
    const volume = d.volume != null ? d.volume : this._volNow();
    if (op === "uri") { this._nowUri = d.uri; this._nowAt = Date.now(); this._remember(d.uri); }
    else if (op === "stock") {
      // A Hatch whose list has this app's names is given the file: its list then says the name by itself.
      const file = listNamesFiles(this._st("select", "stock_sound")) && STOCK_FILE[d.sound];
      if (file) { d = { ...d, uri: STOCK_DIR + file }; this._nowUri = `stock:${d.sound}`; this._nowAt = Date.now(); } else this._nowUri = null;
      this._remember(`stock:${d.sound}`);
    }
    else if (op === "stop") this._nowUri = null;
    this._setVol(volume);
    try {
      await this._ensure("sound");
      await this._svc("script", "turn_on", { variables: { op, sound: d.sound || "", uri: d.uri || "", volume,
        loop: d.loop != null ? d.loop : this._is("switch", "loop_sound") } }, `script.${this._dev}_sound`);
    } catch (err) {
      // A preview needs the chosen level even when the sound script cannot be installed.
      if (d.preview) return this._hatchDo({ op: "sound", uri: d.preview, vol: volume }).catch(() => this._say("Couldn't play that"));
      // No script (it could not be written): switch directly. No fade, but it works.
      if (op === "uri") return this._playUri(d.uri).catch(() => this._say("Couldn't play that"));
      if (op === "pause" || op === "resume") return this._call("media_player", op === "pause" ? "media_pause" : "media_play", {}, mp);
      if (op === "stock" || op === "stop") return this._call("select", "select_option", { option: op === "stop" ? "None" : d.sound }, sel);
    }
  }
  // A step put on the Hatch as it is, to try it from an editor: the light with its effect, the clock's level, the sound.
  async _applyStep(s) {
    const light = this._id("light", "night_light");
    await this._stopRainbow();
    if (s.light_on) await this._call("light", "turn_on", { rgbw_color: s.rgbw, brightness_pct: Math.max(1, s.brightness), transition: FADE }, light);
    else await this._call("light", "turn_off", { transition: FADE }, light);
    if (this._caps().clock) await this._esp("clock_hold", { brightness: s.clock ? s.clock / 100 : 0 }).catch(() => {});
    if (s.sound_uri) await this._sound("uri", { uri: s.sound_uri, volume: s.volume, loop: true });
    else if (s.sound === "None") await this._sound("stop");
    else await this._sound("stock", { sound: s.sound, volume: s.volume });
    if (s.light_on && s.rainbow) await this._startRainbow(false);
    else if (fxOf(s)) await this._startEffect(fxOf(s));
  }
  // A step's playlist, started as the playlists' automation starts it (musicConfig).
  async _startMusic(s) {
    const ma = this._caps().music ? this._maEntity() : null;
    if (!ma || !s.music || !s.music.uri) return;
    await this._svc("media_player", "shuffle_set", { shuffle: !!s.shuffle }, ma.entity_id, true).catch(() => {});
    await this._svc("media_player", "repeat_set", { repeat: "all" }, ma.entity_id, true).catch(() => {});
    await this._svc("music_assistant", "play_media", { media_id: s.music.uri, media_type: s.music.type || "playlist", enqueue: "replace" }, ma.entity_id, true)
      .catch((err) => this._say(`Couldn't start the playlist: ${err.message || err}`));
  }
  _setLibrary(files) {
    this._libRaw = files; this._libRev = CAT_REV;
    this._library = files.filter(([d, n]) => LIB_DIRS[d] && !LIB_SKIP.test(n)).map(([d, n]) => {
      const dir = LIB_DIRS[d], uri = `hatch-library://${dir[0]}/${n}`, c = d === REC_D ? null : CATALOG[n];
      if (d === REC_D) return { key: uri, uri, name: n.replace(/\.[a-z0-9]+$/i, ""), sec: 0, kind: REC_KIND, who: "", art: null, rec: true };
      return { key: uri, uri, name: c ? c[0] : prettyName(n), sec: c ? c[1] : 0, kind: c ? c[2] : dir[1] == null ? guessKind(n) : dir[1], who: c ? c[3] : "", art: c && !NO_ART.has(n) ? n : null };
    }).sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" }));
  }
  async _saveLibrary() {
    await this._hass.callApi("POST", `config/script/config/${this._dev}_library`, {
      alias: `${this._info().name}: sound list`, icon: "mdi:music-box-multiple", mode: "single",
      description: "The sound files found on this Hatch's SD card, and the starred ones. Data only; managed by the Hatch app.",
      variables: { hatch_library: { scanned: this._libraryRead || null, files: this._libRaw || [], stars: [...this._stars] } },
      sequence: [{ stop: "This script only holds data" }],
    });
  }
  // The recordings on the open Hatch's card, read again each time it is opened and after one is added: they come
  // and go on the Hatch's own page too. `_recOk`: this Hatch's firmware has the folder. Gives the names when read.
  async _readRecordings() {
    const p = this._dev;
    if (!p || !this._caps(p).library || this._recReading) return;
    this._recReading = true;
    try {
      const names = [];
      for (let offset = 0, guard = 0; guard < 20; guard++) {
        const r = (await this._hass.callWS({ type: "call_service", domain: "esphome", service: `${this._act(p)}_library_page`,
          service_data: { directory: REC_DIR, offset, limit: 12 }, return_response: true })).response;
        if (p !== this._dev) return;
        if (r.error) { this._recOk = null; return; }
        for (const e of r.entries) if (!e.is_directory && e.size_bytes !== 0) names.push(e.name);
        if (!r.has_more) break;
        offset = r.next_offset;
      }
      this._recOk = p;
      this._sweepRecordings();
      // Only into a list that has been read: an empty one is still to be read whole (_autoScan), these with it.
      const old = (this._libRaw || []).filter(([d]) => d === REC_D).map(([, n]) => n);
      if (this._library && JSON.stringify(old.sort()) !== JSON.stringify(names.slice().sort())) {
        this._setLibrary(this._libRaw.filter(([d]) => d !== REC_D).concat(names.map((n) => [REC_D, n])));
        this._saveLibrary().catch(() => {});
      }
      this._rev++; this._update();
      return names;
    } catch (err) { /* asked again the next time the Hatch is opened */ } finally { this._recReading = false; }
  }
  // Where the open Hatch can fetch a file from this Home Assistant: plain http only (the Hatch has no certificates).
  _recBase() {
    if (this._site) return "";
    const own = (this._config && this._config.ha_base) || (this._hass.config && this._hass.config.internal_url) || (location.protocol === "http:" ? location.origin : "");
    return /^http:\/\//.test(own || "") ? own.replace(/\/+$/, "") : "";
  }
  // In pieces through the Hatch's own actions wherever its firmware has them (any address, and another place
  // through the relay); else by the fetch, which needs an address the Hatch can reach this Home Assistant at.
  _canManageRecordings() {
    return this._recOk === this._dev && !!this._hass.user?.is_admin && this._caps().items;
  }
  _canAddRecording() {
    const u = this._hass.user, c = this._caps();
    return this._recOk === this._dev && !!(u && u.is_admin) && (c.pieces || (c.fetch && !!this._hass.fetchWithAuth && !!this._recBase()));
  }
  _chooseRecording() {
    if (this._recUp) return;
    if (!this._recInput) {
      const el = this._recInput = document.createElement("input");
      el.type = "file"; el.accept = "audio/*,video/*,.mp3,.wav,.m4a"; el.hidden = true;
      el.addEventListener("change", () => { const f = el.files[0]; el.value = ""; if (f) this._addRecording(f); });
      document.body.appendChild(el);
    }
    this._recInput.click();
  }
  // A file from this phone onto the open Hatch's card. A page served over https cannot send to the Hatch itself, so
  // it goes through Home Assistant: in pieces, by the Hatch's own actions (sendPieces), which works wherever Home
  // Assistant reaches the Hatch. Only to a firmware without those actions the older way: into Home Assistant's
  // media folder under a name of its own, an address for it that Home Assistant signs for a
  // quarter of an hour, the Hatch fetches that (its library_fetch, into /Recordings), and the copy in the media
  // folder is taken away again whatever happened. It ends in one of four ways, each of which calls the Hatch's
  // fetch off if it had begun: done, refused, Cancel, or longer than REC_FETCH_MAX_MS.
  // A file that is not an MP3 or WAV file (a phone's voice memo) is first made into a WAV file here (_toWav).
  // `force`: a recording made here at another rate than the WAV file's is converted although it is a WAV file.
  async _addRecording(file, force = false) {
    const p = this._dev, h = this._hass, base = this._recBase();
    const act = this._act(p), esp = (action, data) => h.callWS({ type: "call_service", domain: "esphome", service: `${act}_${action}`, service_data: data || {}, return_response: true }).then((r) => r.response);
    const convert = force || !recAsIs(file.name, new Uint8Array(await file.slice(0, 12).arrayBuffer().catch(() => new ArrayBuffer(0)))), name = recName(convert ? wavName(file.name) : file.name);
    if (!convert && file.size > REC_HA_MAX) return this._say("Larger than 10 MB: add it on the Hatch's page");
    if (convert && file.size > REC_SOURCE_MAX) return this._say(`Too long: keep it under ${wavMinutes(REC_HA_MAX)} minutes`);
    const target = recTarget(name, new Set((this._libRaw || []).filter(([d]) => d === REC_D).map(([, n]) => n.toLowerCase()))), ext = name.slice(name.lastIndexOf(".") + 1);
    const up = this._recUp = { name: target.slice(0, target.lastIndexOf(".")), pct: null, cancel: false, converting: convert };
    const show = (pct) => { if (this._recUp === up) { up.pct = pct; this._rev++; this._update(); } };
    const stop = () => { if (up.cancel) throw new Error("cancelled"); };
    this._rev++; this._update();
    // Whether the fetch the Hatch reports is this recording's (it has one fetch, and says which file it is for).
    const mine = (st) => !!st && (!st.path || String(st.path).endsWith(`/${target}`));
    let kept = null, fetching = false;
    try {
      if (convert) { file = await this._toWav(file, REC_HA_MAX); stop(); up.converting = false; this._rev++; this._update(); }
      if (this._caps(p).pieces) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        stop();
        // (An answer that never comes is a piece that did not go in.)
        const call = (ask) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error("no answer")), REC_CALL_MS); ask.then((r) => { clearTimeout(t); ok(r); }, (e) => { clearTimeout(t); no(e); }); });
        let done = null;
        try {
          done = await sendPieces({ name: target, bytes, stop, wait: sleep, progress: (sent) => show(Math.min(99, Math.floor((100 * sent) / bytes.length))),
            call: (action, data) => call(action === "recording_begin" ? esp("recording_begin", data) : action === "recording_piece" ? esp("recording_piece", data) : esp("recording_finish", data)) });
        } catch (err) {
          // Called off unless the Hatch has ended it itself. (The Hatch gives one up by itself after two minutes.)
          if (err && err.id && !err.over) this._svc("esphome", `${act}_recording_cancel`, { transfer: err.id }, null, true).catch(() => {});
          throw err;
        }
        const names = await this._readRecordings();
        if (done.unsure && !(names || []).includes(String(done.path || "").split("/").pop())) throw new Error("The Hatch stopped answering");
        this._recUp = null;
        this._rev++; this._update();
        return this._say("Recording added");
      }
      const form = new FormData();
      form.append("media_content_id", "media-source://media_source/local/.");
      form.append("file", new File([file], recTempName(Date.now(), ext), { type: ext === "wav" ? "audio/wav" : "audio/mpeg" }));
      const sent = await h.fetchWithAuth("/api/media_source/local_source/upload", { method: "POST", body: form });
      if (!sent.ok) throw new Error(sent.status === 413 ? "Larger than Home Assistant takes" : sent.status === 401 || sent.status === 403 ? "Only an administrator can add a recording" : `Home Assistant said ${sent.status}`);
      kept = (await sent.json()).media_content_id;
      stop();
      const signed = await h.callWS({ type: "media_source/resolve_media", media_content_id: kept, expires: 900 });
      const started = await esp("library_fetch", { url: base + signed.url, path: `${REC_DIR}/${target}`, replace: false });
      if (!started.started) throw new Error(started.error || "The Hatch said no");
      fetching = true;
      for (let quiet = 0, began = Date.now(); ;) {
        await sleep(1000);
        stop();
        if (Date.now() - began > REC_FETCH_MAX_MS) throw new Error("the Hatch took too long");
        const st = await esp("library_fetch_status").catch(() => null);
        if (!st) { if (++quiet > 20) throw new Error("The Hatch stopped answering"); continue; }
        quiet = 0;
        // The Hatch reports the one fetch it has: someone else's is not this recording's, and not this app's to call off.
        if (!mine(st)) { fetching = false; throw new Error("the Hatch is fetching something else"); }
        if (st.state === "done") break;
        if (st.state !== "running") throw new Error(st.error || "The Hatch did not fetch it");
        show(st.total ? Math.min(99, Math.floor((100 * st.received) / st.total)) : 0);
      }
      fetching = false;
      this._recUp = null;
      await this._readRecordings();
      this._say("Recording added");
    } catch (err) {
      this._recUp = null;
      this._say(up.cancel ? "Cancelled" : err && err.plain ? err.message : `Not added: ${(err && err.message) || err}`);
    } finally {
      // Called off only while the Hatch still says the fetch it has is this one.
      if (fetching && this._caps(p).fetchCancel && mine(await esp("library_fetch_status").catch(() => null))) this._svc("esphome", `${act}_library_fetch_cancel`, {}, null, true).catch(() => {});
      if (kept) h.callWS({ type: "media_source/local_source/remove", media_content_id: kept }).catch(() => {});
    }
  }
  // A recording made here: only where the browser lets a page have the microphone (a page served securely), and
  // where a file could be added. Elsewhere nothing of it is shown.
  _canRecord() {
    const nav = window.navigator;
    return !!(window.isSecureContext && nav && nav.mediaDevices && nav.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext)) && this._canAddRecording();
  }
  // The microphone's samples as they come, through a sound context: no codec is involved. A context at the WAV
  // file's rate gives them at that rate; where the browser will not run one, at its own (converted when it is
  // added). It stops by itself at the longest recording Home Assistant's limit leaves room for.
  async _startRecording() {
    if (this._recUp || this._rec || !this._canRecord()) return;
    const Live = window.AudioContext || window.webkitAudioContext, minutes = wavMinutes(REC_HA_MAX);
    const quit = (r) => { clearInterval(r.timer); for (const n of [r.src, r.tap, r.quiet]) try { n && n.disconnect(); } catch (e) { /* not connected */ } if (r.stream) r.stream.getTracks().forEach((t) => t.stop()); if (r.ctx && r.ctx.close) Promise.resolve(r.ctx.close()).catch(() => {}); };
    const wire = (r, ctx) => {
      r.ctx = ctx; r.rate = ctx.sampleRate; r.most = minutes * 60 * r.rate;
      r.src = ctx.createMediaStreamSource(r.stream); r.tap = ctx.createScriptProcessor(4096, 1, 1); r.quiet = ctx.createGain(); r.quiet.gain.value = 0;
      r.tap.onaudioprocess = (e) => { if (this._rec !== r) return; r.have = takeChunk(r.chunks, r.have, e.inputBuffer.getChannelData(0), r.most); if (r.have >= r.most) this._stopRecording(); };
      // (The pieces only come while the sound goes somewhere: to the speaker, at no volume.)
      r.src.connect(r.tap); r.tap.connect(r.quiet); r.quiet.connect(ctx.destination);
    };
    const r = this._rec = { chunks: [], have: 0, sec: null, quit, dev: this._dev };
    const fail = (text) => { if (this._rec === r) this._rec = null; quit(r); this._rev++; this._update(); this._say(text); };
    // (The context is made at the tap itself: a phone lets a page start sound only then.)
    let ctx = null;
    try { ctx = new Live({ sampleRate: WAV.rate }); } catch (e) { ctx = new Live(); }
    r.ctx = ctx;
    try { r.stream = await window.navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { return fail(e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "Microphone not allowed" : "Couldn't record"); }
    try {
      try { wire(r, ctx); } catch (e) { quit({ ctx }); wire(r, new Live()); }   // a browser that will not take the microphone at that rate
      if (r.ctx.resume) await r.ctx.resume();
    } catch (e) { return fail("Couldn't record"); }
    r.sec = 0;
    r.timer = setInterval(() => { const sec = Math.floor(r.have / r.rate); if (this._rec === r && r.sec !== sec) { r.sec = sec; this._rev++; this._update(); } }, 250);
    this._rev++; this._update();
  }
  // A recording under way is given up and the microphone let go: the app is closed, or another Hatch is opened.
  _dropRecording() { const r = this._rec; this._rec = null; if (r) r.quit(r); }
  // Stop: the microphone is let go, a name is asked for, and what was recorded is added like a file.
  async _stopRecording() {
    const r = this._rec;
    if (!r || r.sec == null) return;
    this._rec = null; r.quit(r); this._rev++; this._update();
    if (!r.have) return this._say("Couldn't record");
    const title = ((await ask(this, { title: "Name this recording", input: { value: recTitle(new Date()), maxlength: 48 }, ok: "Add" })) || "").trim();
    if (!title || this._dev !== r.dev) return;
    await this._addRecording(new File([wavFile(joinChunks(r.chunks), r.rate)], `${title}.wav`, { type: "audio/wav" }), r.rate !== WAV.rate);
  }
  // A file the Hatch cannot play, as a WAV file it can (the rules and the bytes: WAV, above). The browser decodes
  // it; decoding in a context that runs at the WAV file's rate gives the samples at that rate already, and a browser
  // that will not make one decodes at its own rate and the sound is then rendered at the file's. Throws what to say
  // when it cannot be done.
  async _toWav(file, maxBytes) {
    const plain = (text) => Object.assign(new Error(text), { plain: true });
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext, Live = window.AudioContext || window.webkitAudioContext;
    let sound = null;
    try {
      let ctx = null, live = false;
      try { ctx = new Off(1, 1, WAV.rate); } catch (e) { ctx = new Live(); live = true; }
      const bytes = await file.arrayBuffer();
      // (Older Safari answers through the two functions and returns nothing; the others return a promise as well.)
      try { sound = await new Promise((ok, no) => { const d = ctx.decodeAudioData(bytes, ok, no); if (d && d.then) d.then(ok, no); }); }
      finally { if (live && ctx.close) Promise.resolve(ctx.close()).catch(() => {}); }
    } catch (e) { sound = null; }
    if (!sound || !sound.length) throw plain("Couldn't read this recording");
    if (wavTooLong(sound.duration, maxBytes)) throw plain(`Too long: keep it under ${wavMinutes(maxBytes)} minutes`);
    try {
      if (sound.sampleRate !== WAV.rate) {
        const off = new Off(1, Math.ceil(sound.duration * WAV.rate), WAV.rate), src = off.createBufferSource();
        src.buffer = sound; src.connect(off.destination); src.start(0);
        sound = await new Promise((ok, no) => { off.oncomplete = (e) => ok(e.renderedBuffer); const r = off.startRendering(); if (r && r.then) r.then(ok, no); });
      }
      const channels = [];
      for (let c = 0; c < sound.numberOfChannels; c++) channels.push(sound.getChannelData(c));
      return new Blob([wavFile(mixMono(channels))], { type: "audio/wav" });
    } catch (e) { throw plain("Couldn't read this recording"); }
  }
  // Copies of recordings left in Home Assistant's media folder by a page that was closed in the middle of adding
  // one: taken away once they are old enough that nothing can still be fetching them (staleRecordings). Looked for
  // once each time the app is loaded, by an administrator, on this Home Assistant only.
  async _sweepRecordings() {
    const h = this._hass, u = h.user;
    if (this._recSwept || this._site || !(u && u.is_admin) || !h.callWS) return;
    this._recSwept = true;
    try {
      const dir = await h.callWS({ type: "media_source/browse_media", media_content_id: "media-source://media_source/local/." });
      for (const id of staleRecordings(dir && dir.children, Date.now())) await h.callWS({ type: "media_source/local_source/remove", media_content_id: id }).catch(() => {});
    } catch (e) { /* no media folder to look in */ }
  }
  _entry(key) { this._entries(); return this._entryMap.get(key); }
  _toggleStar(key) {
    if (this._stars.has(key)) this._stars.delete(key); else this._stars.add(key);
    this._starsRev = (this._starsRev || 0) + 1;
    this._saveLibrary().catch(() => this._say("Couldn't save the star"));
  }
  _playKey(key) {
    const x = this._entry(key);
    if (!x) return;
    if (x.stock) this._sound("stock", { sound: x.stock }); else this._sound("uri", { uri: x.uri });
  }
  // A Hatch whose sound list has never been read gets it read without being asked: nobody should have to press a
  // button for a new Hatch to show its sounds. That is done as soon as it can be reached and is not playing, tried
  // again every second until then (_tick). The button stays as the way to try again if it fails.
  _autoScan() {
    const p = this._wantScan;
    if (!p || p !== this._dev || this._scanning || this._library || !this._ring) return;
    const sp = this._hass.states[`media_player.${p}_speaker`];
    if (!this._caps(p).library) { this._wantScan = null; return; }                    // a firmware without the listing: the button stays
    if (!sp || sp.state === "unavailable" || sp.state === "playing") return;             // later: tried again each second
    this._wantScan = null; this._scanLibrary(true);
  }
  // quiet: started by the app itself. No running count, no message at the end, and a failure is not announced (the
  // notice with its button comes back instead).
  async _scanLibrary(quiet = false) {
    const p = this._dev, files = [];
    if (this._scanning) return;
    this._scanning = p; this._rev++; this._update();
    const page = (directory, offset) => this._hass.callWS({ type: "call_service", domain: "esphome", service: `${this._act(p)}_library_page`,
      service_data: { directory, offset, limit: 12 }, return_response: true }).then((r) => r.response);
    try {
      for (let d = 0; d < LIB_DIRS.length; d++) {
        let offset = 0;
        for (let guard = 0; guard < 150; guard++) {
          if (!quiet) { this._working = `Reading the Hatch's sound list… ${files.length} so far`; this._rev++; this._update(); }
          const r = await page(LIB_DIRS[d][0], offset);
          if (p !== this._dev) { this._scanning = null; this._working = ""; return; }   // another Hatch was opened meanwhile
          if (r.error) break;
          for (const e of r.entries) if (!e.is_directory && e.size_bytes !== 0 && !LIB_SKIP.test(e.name)) files.push([d, e.name]);
          if (!r.has_more) break;
          offset = r.next_offset;
        }
      }
      this._scanning = null;
      if (!files.length) throw new Error("the card gave no list");
      this._libraryRead = new Date().toISOString(); this._setLibrary(files); this._recOk = null; this._readRecordings();
      this._working = ""; this._rev++; this._update();
      // Kept in Home Assistant for every phone. Someone who is not an administrator cannot save it: they still have
      // the list for now, and it is saved the next time an administrator opens this Hatch.
      await this._saveLibrary().catch((err) => { if (!quiet) throw err; });
      if (!quiet) this._say(`${files.length} sounds found on this Hatch`);
    } catch (err) { this._scanning = null; this._working = ""; if (quiet) { this._rev++; this._update(); } else this._say(`Couldn't read the sound list: ${err.message || err}`); }
  }
  // Music Assistant's own entity for a Hatch (its integration names it after the device), while it is the one playing:
  // Spotify and anything else started from Music Assistant. The Hatch's speaker entity reports no track title.
  _maPlayer(p = this._dev) { const m = this._maEntity(p); return m && m.state === "playing" ? m : null; }
  // That entity, playing or not. Which one it is is looked up once (see _scan).
  _maEntity(p = this._dev) {
    const h = this._hass, scan = this._scan(h, this._site), key = `ma|${p}`;
    if (!scan.lookups.has(key)) {
      // By name: the Hatch's own (the one given it in Home Assistant, or its first) against the player's (its entity's,
      // or its device's). The shown names first; a Hatch renamed on one side only is still found by the other names.
      const d = this._devices().find((x) => x.p === p), name = d && d.name, mine = d ? [d.name, d.reg].filter(Boolean) : [];
      const players = Object.values(h.states).filter((x) => x.entity_id.startsWith("media_player.") && x.attributes.mass_player_type);
      const names = (x) => { const e = h.entities && h.entities[x.entity_id], dev = e && h.devices && h.devices[e.device_id]; return [x.attributes.friendly_name, dev && dev.name_by_user, dev && dev.name].filter(Boolean); };
      const hit = (name && players.find((x) => x.attributes.friendly_name === name)) || players.find((x) => names(x).some((n) => mine.includes(n)));
      scan.lookups.set(key, hit ? hit.entity_id : null);
    }
    const id = scan.lookups.get(key);
    return (id && h.states[id]) || null;
  }
  // A playlist in a step (Spotify, or anything else in Music Assistant's library): needs Music Assistant's own player
  // for this Hatch and its actions in Home Assistant. The Hatch cannot start one itself, so Home Assistant does.
  _musicOf(p) { const m = (this._hass.services || {}).music_assistant; return !!(m && m.play_media && m.get_library && this._maEntity(p)); }
  // What a Hatch can do, in one place: what its firmware offers (capsOf: items, snooze, more, startNext, nightSet,
  // nightLight, clock, seek, library, fetch, fetchCancel, pieces) and `music`, whether a step of its can carry a playlist.
  // Made anew when Home Assistant's list of actions changes.
  _caps(p = this._dev) {
    const e = (this._hass.services || {}).esphome, c = this._capsCache || (this._capsCache = {});
    if (c.for !== e) { c.for = e; c.by = {}; }
    const a = this._act(p), k = `${p}|${a}`;
    if (!c.by[k]) { const caps = capsOf(e, a); Object.defineProperty(caps, "music", { get: () => this._musicOf(p) }); c.by[k] = caps; }
    return c.by[k];
  }
  // The prefix of a Hatch's actions (actionPrefixFor), worked out again for its Home Assistant when the list of
  // actions or the registry changes. _actOf: null when none was found; _act: the entity prefix then.
  _actOf(p = this._dev) {
    const d = this._devices().find((x) => x.p === p), site = (d && d.site) || "", h = (d && this._hassOf(d.site)) || this._hass;
    if (!h) return null;
    const e = h.services && h.services.esphome, all = this._actCache || (this._actCache = {}), c = all[site];
    if (!c || c.e !== e || c.devs !== h.devices || c.ents !== h.entities) {
      const hatches = this._devices().filter((x) => (x.site || "") === site).map((x) => ({ p: x.p, name: x.reg }));
      all[site] = { e, devs: h.devices, ents: h.entities, map: actionPrefixFor(e, hatches, this._config && this._config.action_prefix) };
    }
    const got = all[site].map[p];
    return got === undefined ? (d ? null : p) : got;
  }
  _act(p = this._dev) { return this._actOf(p) || p; }
  // The playlists in Music Assistant's library, read through its Home Assistant action (kept for five minutes).
  async _loadMusic(force) {
    if (!this._caps().music || this._musicBusy || (this._playlists && !force && Date.now() - (this._musicAt || 0) < 300000)) return;
    this._musicBusy = true;
    try {
      const reg = await this._hass.callWS({ type: "config/entity_registry/get", entity_id: this._maEntity().entity_id });
      const res = await this._hass.callWS({ type: "call_service", domain: "music_assistant", service: "get_library", return_response: true,
        service_data: { config_entry_id: reg.config_entry_id, media_type: "playlist", limit: 500 } });
      this._playlists = ((res && res.response && res.response.items) || []).filter((x) => x && x.uri && x.name)
        .map((x) => ({ uri: String(x.uri), name: String(x.name), image: /^https?:/.test(String(x.image || "")) ? String(x.image) : "" }));
      this._musicErr = "";
    } catch (err) { this._musicErr = (err && err.message) || "no answer"; if (!this._playlists) this._playlists = []; }
    this._musicAt = Date.now(); this._musicBusy = false; this._rev++; this._update();
  }
  // A playlist's picture, with a note icon under it for when there is none or it does not load.
  _mthumb(m, cls) {
    const ok = m && m.image && !(this._badImg && this._badImg.has(m.image));
    return `<span class="${cls} ico mus"><ha-icon icon="mdi:playlist-music"></ha-icon>${ok ? `<img loading="lazy" decoding="async" alt="" data-mus="1" src="${esc(m.image)}">` : ""}</span>`;
  }
  _musicList(pk) {
    const st = this._eCard(this._edit.steps[pk.step]), cur = st.music ? st.music.uri : "", q = pk.q.trim().toLowerCase();
    if (!this._playlists) return `<p class="hint"><span class="spin"></span> Reading your playlists…</p>`;
    const list = this._playlists.filter((x) => !q || x.name.toLowerCase().includes(q));
    if (!this._playlists.length) return `<p class="hint">${this._musicErr ? `Music Assistant didn't answer (${esc(this._musicErr)}).` : "No playlists."}</p>
      <button class="ghost" data-act="musicrefresh"><ha-icon icon="mdi:refresh"></ha-icon>Read the list again</button>`;
    if (!list.length) return `<p class="hint">Nothing matches that search.</p>`;
    return `<p class="count">${list.length} ${list.length === 1 ? "playlist" : "playlists"}</p>` + list.map((x) => `<div class="prow ${x.uri === cur ? "sel" : ""}">
        <button class="pmain" data-act="pickmusic" data-v="${esc(x.uri)}">${this._mthumb(x, "pth")}<span class="ptxt"><span class="pt">${esc(x.name)}</span></span></button></div>`).join("")
      + (q ? "" : `<button class="ghost" data-act="musicrefresh"><ha-icon icon="mdi:refresh"></ha-icon>Read the list again</button>`);
  }
  _musicScreen() {
    const pk = this._pick, st = this._eCard(this._edit.steps[pk.step]), n = this._playlists ? this._playlists.length : 0;
    return `<button class="nonebtn ${st.music ? "" : "sel"}" data-act="picknomusic"><ha-icon icon="mdi:music-off"></ha-icon>No playlist</button>
      ${n > 8 ? `<input class="search" type="text" data-k="pickq" value="${esc(pk.q)}" placeholder="Search ${n} playlists" aria-label="Search playlists">` : ""}
      <div id="picklist">${this._musicList(pk)}</div>`;
  }
  // The light following Spotify was an automation of the app's own until 1.10; it is the light effect "With the
  // sound" now. What an earlier version wrote is taken away when the Hatch is opened: only the app's own (told by
  // its description or name), and not in the middle of a song, when it still has the light to put back.
  async _dropSpotifyPulse() {
    const id = `${this._dev}_spotify_pulse`, ma = this._maEntity();
    if (!this._autoEntity(id) || (ma && ma.state === "playing")) return false;
    const c = await this._hass.callApi("GET", `config/automation/config/${id}`).catch(() => null);
    if (!c || !(/pulse v\d/.test(String(c.description || "")) || /: pulse with Spotify$/.test(String(c.alias || "")))) return false;
    await this._hass.callApi("DELETE", `config/automation/config/${id}`);
    return true;
  }
  _soundNow(p = this._dev, orPaused = false) {
    const m = this._hass.states[`media_player.${p}_speaker`], s = this._hass.states[`select.${p}_stock_sound`], mine = p === this._dev;
    const st = m ? m.state : "";
    if (st !== "playing" && !(orPaused && st === "paused")) {
      // The name is kept through a pause, and through the gap between one sound fading out and the next starting.
      if (mine && st !== "paused" && !this._is("script", "sound") && Date.now() - (this._nowAt || 0) > 6000) this._nowUri = null;
      return "";
    }
    const ma = st === "playing" && this._maPlayer(p);
    if (ma) return [ma.attributes.media_title, ma.attributes.media_artist].filter(Boolean).join(" · ") || "Music Assistant";
    // The Hatch says which file it is playing (firmware with the "now playing" sensor), whoever started it.
    const told = this._fwName(p);
    if (told) return told;
    if (mine && this._nowUri) { const f = this._entry(this._nowUri); if (f) return f.name; }
    if (mine && this._ring) {
      // A touch ring item with a card sound plays without changing the sound selector, so the selector can be
      // stale. Whichever changed last (the selected favourite or the selector) says what is playing.
      const fav = this._st("sensor", "current_favorite") || {}, cur = Number(fav.state), it = this._ring.items.find((z) => z.i === cur);
      if (it && it.steps[0].sound_uri &&
          (!s || s.state === "None" || new Date(fav.last_changed) > new Date(s.last_changed))) return this._sname(it.steps[0]);
    }
    if (s && s.state !== "None") return stockShown(s);
    // Music Assistant (Spotify and the like) says what it is playing.
    if (m.attributes.media_title) return [m.attributes.media_title, m.attributes.media_artist].filter(Boolean).join(" · ");
    return "Sound on";
  }
  // The library entry of what this Hatch is playing, when that can be told: something this page started, or the
  // card sound of the touch ring item that is selected. Same reasoning as _soundNow.
  _soundEntry() {
    const s = this._st("select", "stock_sound");
    if (this._nowUri) return this._entry(this._nowUri) || null;
    if (this._ring) {
      const fav = this._st("sensor", "current_favorite") || {}, cur = Number(fav.state), it = this._ring.items.find((z) => z.i === cur);
      if (it && it.steps[0].sound_uri &&
          (!s || s.state === "None" || new Date(fav.last_changed) > new Date(s.last_changed))) {
        const e = this._entry(it.steps[0].sound_uri);
        return e ? { ...e, since: Date.parse(fav.last_changed) || 0 } : null;
      }
    }
    return null;
  }
  // What the Hatch itself reports about its playback: the file's URI, where
  // it is, and the file's own length. null where the firmware has no such sensors.
  _fw(p = this._dev) {
    const id = this._devEntityOf(p, "sensor", "media_position"), ps = id && this._hass.states[id];
    if (!ps || ps.state === "unavailable") return null;
    const val = (suffix) => { const e = this._devEntityOf(p, "sensor", suffix), x = e && this._hass.states[e]; return x ? x.state : ""; };
    const uri = val("now_playing");
    return { pos: Number(ps.state), at: Date.parse(ps.last_updated) || 0, dur: Number(val("media_duration")) || 0,
      uri: uri && uri !== "unknown" && uri !== "unavailable" ? uri : "" };
  }
  // Its name: the library's title, the built-in sound's name, or for a file the library does not know, the file name.
  _fwName(p = this._dev) {
    const f = this._fw(p);
    if (!f || !f.uri) return "";
    const e = this._entry(f.uri);
    if (e) return e.name;
    let file = f.uri.split(/[?#]/)[0].split("/").pop() || "";
    try { file = decodeURIComponent(file); } catch (x) { /* keep it as it is */ }
    const stock = Object.keys(STOCK_FILE).find((k) => STOCK_FILE[k] === file);
    if (stock) return STOCK_LABEL[stock] || stock;
    return (CATALOG[file] && CATALOG[file][0]) || prettyName(file);
  }
  // How far along the current sound is: { key, pos, dur, seek } in seconds, or null for anything without a length
  // (noise, loops of nature sounds) or when nothing says where it is. `seek` says how it can be moved, if it can.
  //  - Music Assistant (Spotify) reports position and length itself, and can be moved.
  //  - The Hatch reports the position of what it plays from its card or the web, and can move it. The length is the
  //    library's; for a file the library does not know, the file's own when it runs two minutes or more.
  //  - A Hatch on older firmware: the position is timed from when the sound started. That follows a pause only
  //    while this page is open, and cannot be moved.
  _progress() {
    const m = this._st("media_player", "speaker"), st = m ? m.state : "", now = Date.now();
    if (st !== "playing" && st !== "paused") { this._est = null; return null; }
    const held = (res) => {
      // Just dragged: show where it was dropped until the player reports from there.
      const h = this._seekHold;
      if (res && h && h.key === res.key && now - h.at < 2500) res.pos = Math.min(res.dur, h.pos + (st === "playing" ? (now - h.at) / 1000 : 0));
      return res;
    };
    const ma = this._maPlayer(this._dev);
    if (ma && st === "playing") {
      const a = ma.attributes, dur = Number(a.media_duration) || 0;
      if (!dur || a.media_position == null) return null;
      const at = Date.parse(a.media_position_updated_at || "") || now, key = `ma:${a.media_content_id || ""}:${a.media_title || ""}`;
      // Not everything Music Assistant plays can be moved from here, though its entity always says it can. A phone
      // playing over AirPlay keeps the position to itself (Music Assistant: "the active source does not support
      // this action"); Spotify Connect and Music Assistant's own queue can be moved. Anything else that refuses
      // once (remembered in _noSeek, where the slider is handled) gets the plain bar too.
      const fixed = /^airplay_receiver:/.test(String(a.media_content_id || a.app_id || "")) || this._noSeek === key;
      return held({ key, dur, pos: Math.min(dur, Math.max(0, Number(a.media_position) + (now - at) / 1000)),
        seek: !fixed && (Number(a.supported_features) & 2) ? ma.entity_id : null });
    }
    const fw = this._fw();
    if (fw) {
      this._est = null;
      if (isNaN(fw.pos)) return null;   // something the Hatch's own player is not playing
      const e = fw.uri ? this._entry(fw.uri) : null, dur = e ? e.sec : (fw.dur >= 120 ? fw.dur : 0);
      if (!dur) return null;
      // The Hatch sends the position when it jumps and every ten seconds; in between it runs on, from the later of
      // that report and the speaker starting to play again (a resume sends no new value).
      const ref = Math.max(fw.at, st === "playing" ? Date.parse(m.last_changed) || 0 : 0);
      const can = this._caps().seek;
      return held({ key: `fw:${fw.uri}`, dur, pos: Math.min(dur, Math.max(0, fw.pos + (st === "playing" ? (now - ref) / 1000 : 0))), seek: can ? "hatch" : null });
    }
    const e = this._soundEntry();
    if (!e || !e.sec) { this._est = null; return null; }
    const dur = e.sec, loop = m.attributes.repeat === "one", fit = (x) => (loop ? x % dur : Math.min(x, dur));
    let est = this._est;
    if (!est || est.key !== e.key) {
      if (st === "paused") return null;   // opened during a pause: nothing says how far it got
      const since = Math.max(Date.parse(m.last_changed) || 0, e.since || 0, this._nowUri === e.key ? this._nowAt || 0 : 0);
      est = this._est = { key: e.key, base: 0, since, paused: false };
    }
    if (st === "paused" && !est.paused) { est.base += Math.max(0, ((Date.parse(m.last_changed) || now) - est.since) / 1000); est.paused = true; }
    else if (st === "playing" && est.paused) { est.since = Date.parse(m.last_changed) || now; est.paused = false; }
    return { key: e.key, dur, pos: fit(est.base + (est.paused ? 0 : Math.max(0, (now - est.since) / 1000))), seek: null };
  }
  _progKeyOf(pr) { return pr ? `${pr.key}|${pr.dur}|${pr.seek ? 1 : 0}` : ""; }
  // Once a second: move the bar without redrawing the page. A redraw happens only when the bar appears, goes away
  // or changes to another sound.
  _tick() {
    if (this._home) this._farTick();
    if (this._home && !this._dev) this._findNew();
    if (this._hass && this._dev && this._wantScan) this._autoScan();
    // A Hatch opened before Home Assistant had its actions (a restart): read once they are there.
    if (this._hass && this._dev && !this._ring && this._caps().items) this._loadData();
    if (!this._hass || !this._dev || !this._ring || this._busy || this._edit || this._pick) return;
    if (this._tab === "more" && this._set === "clock" && !this._clockSaving) {
      const minute = Math.floor(Date.now() / 60000);
      if (this._clockMinute !== minute) { this._clockMinute = minute; this._ctlLoad(); }
    }
    this._watchHatch();
    const pr = this._progress(), key = this._progKeyOf(pr);
    if (key !== (this._progKey || "")) {
      const active = this.shadowRoot.activeElement;
      if (active && active.tagName === "INPUT" && active.type === "text") return;
      this._progKey = key; this._sig = ""; this._update();
      return;
    }
    if (!pr) return;
    for (const el of this.shadowRoot.querySelectorAll(".prog")) {
      const bar = el.querySelector("i"), rng = el.querySelector("input"), pos = el.querySelector(".pos");
      if (bar) bar.style.width = `${(100 * pr.pos / pr.dur).toFixed(2)}%`;
      if (rng) { rng.value = String(Math.round(pr.pos)); this._fill(rng); }
      if (pos) pos.textContent = fmtClock(pr.pos);
    }
  }
  // Whether this Hatch's brightness is on the original firmware's scale (its "Brightness Scale" sensor reads "stock").
  _stockScale() { const e = this._devEntity("sensor", "brightness_scale"); return !!e && (this._hass.states[e] || {}).state === "stock"; }
  // An entity of this Hatch found through the registry (newer firmware entities are named after the device's current
  // name, not after the prefix the older ones share).
  _devEntity(domain, suffix) { return this._devEntityOf(this._dev, domain, suffix); }
  _devEntityOf(p, domain, suffix) {
    const d = this._devices().find((x) => x.p === p);
    if (!d || !d.device_id) return null;
    const scan = this._scan(this._hassOf(d.site) || this._hass, d.site), key = `${p}|${domain}|${suffix}`;
    if (!scan.lookups.has(key)) {
      const end = `_${suffix}`;
      scan.lookups.set(key, (scan.byDevice[d.device_id] || []).find((id) => id.startsWith(`${domain}.`) && id.endsWith(end)) || null);
    }
    return scan.lookups.get(key);
  }
  // The schedule the Hatch would start next (see nextSched): of those that are switched on.
  _nextSched() { return nextSched(this._scheds, this._now(), (x) => this._schedOn(x)); }
  async _loadLog() {
    if (this._logBusy || !this._dev || !this._hass || !this._hass.callWS) return;
    const dev = this._dev; this._logBusy = true;
    const ma = this._maEntity();   // Music Assistant's player for this Hatch: its music shows as its own lines
    const ids = [this._id("media_player", "speaker"), this._id("light", "night_light"), this._id("sensor", "now_playing"), this._id("sensor", "current_favorite"), this._id("switch", "toddler_lock"), this._id("binary_sensor", "wireless_voltage_present"), this._id("binary_sensor", "external_power_present")].concat(ma ? [ma.entity_id] : []);
    try {
      // Twelve hours more than are shown, so the first line shown can be told apart from a value logged again as it was.
      const end = new Date(), ev = await this._hass.callWS({ type: "logbook/get_events", start_time: new Date(end - (LOG_HOURS + 12) * 3600e3).toISOString(), end_time: end.toISOString(), entity_ids: ids });
      if (dev === this._dev) this._log = { at: Date.now(), dev, ev: Array.isArray(ev) ? ev : [], from: (end - LOG_HOURS * 3600e3) / 1000 };
    } catch (e) { if (dev === this._dev) this._log = { at: Date.now(), dev, ev: [], failed: true }; }
    this._logBusy = false; this._rev++; this._update();
  }
  _logWho(e) {
    if (e.context_user_id) {
      const p = Object.values(this._hass.states).find((s) => s.entity_id.startsWith("person.") && s.attributes.user_id === e.context_user_id);
      const n = p ? p.attributes.friendly_name || p.entity_id.slice(7) : "Someone in Home Assistant";
      return n.charAt(0).toUpperCase() + n.slice(1);
    }
    const by = e.context_entity_id;
    if (by && by.startsWith("automation.")) {
      const n = ((this._hass.states[by] || {}).attributes || {}).friendly_name || e.context_name || "an automation", pre = `${this._info().name}: `;
      return n.startsWith(pre) ? `Schedule “${n.slice(pre.length)}”` : n;
    }
    if (by && by.startsWith("script.")) return "A routine";
    return "On the Hatch";
  }
  _quietGaps(ev) { return quietGaps(ev); }
  _logRows() {
    const L = this._log; if (!L || L.dev !== this._dev) return null;
    const sp = this._id("media_player", "speaker"), np = this._id("sensor", "now_playing"), fav = this._id("sensor", "current_favorite"), lock = this._id("switch", "toddler_lock");
    const pbase = this._id("binary_sensor", "wireless_voltage_present"), pcable = this._id("binary_sensor", "external_power_present");
    const maEnt = this._maEntity(), ma = maEnt ? maEnt.entity_id : null;
    const favName = (n) => { const it = this._ring && this._ring.items.find((z) => z.i === n); if (it) return `“${it.name}”`; const x = (this._scheds || []).find((y) => y.slot === n); return x ? `“${x.name}”` : `favourite ${n + 1}`; };
    const rows = [];
    for (const e of this._quietGaps(L.ev).filter((x) => !L.from || x.when >= L.from)) {
      const t = e.when * 1000, who = this._logWho(e), svc = e.context_service, st = e.state;
      let text = null, icon = "mdi:information-outline", kind = "";
      if (e.message) { if (/^started again/.test(e.message)) { text = "Restarted"; icon = "mdi:restart"; kind = "restart"; rows.push({ t, text, icon, kind, who: /ota|update/i.test(e.message) ? "After an update" : /from api/i.test(e.message) ? "Restart button" : /power/i.test(e.message) ? "After a power cut" : "By itself" }); } continue; }
      else if (e.entity_id === sp) {
        kind = "sound"; icon = "mdi:volume-high";
        if (svc === "volume_set") text = "Volume changed";
        else if (svc === "repeat_set" || svc === "repeat") text = null;
        else if (st === "playing") text = "Sound started";
        else if (st === "paused") { text = "Sound paused"; icon = "mdi:pause"; }
        else if (st === "idle" || st === "off") { text = "Sound stopped"; icon = "mdi:volume-off"; }
        else if (st === "unavailable") { text = "Off the network"; icon = "mdi:wifi-off"; }
      }
      else if (e.entity_id === np) { const n = soundTitle(st); if (n) rows.push({ t, np: n }); continue; }
      else if (ma && e.entity_id === ma) {
        // Music Assistant (Spotify too): who asked is not passed on to Home Assistant, so the line names Music Assistant.
        kind = "ma"; icon = "mdi:music";
        if (st === "playing") text = "Music started"; else if (st === "paused") text = "Music paused"; else if (st === "idle" || st === "off") text = "Music stopped";
        if (text) rows.push({ t, text, icon, kind, who: who === "On the Hatch" ? "Music Assistant" : `${who}, through Music Assistant` });
        continue;
      }
      else if (e.entity_id === fav) { const n = Math.round(Number(st)); if (Number.isFinite(n) && n >= 0) { text = `Started ${favName(n)}`; icon = "mdi:star-outline"; } }
      else if (e.entity_id === pbase || e.entity_id === pcable) {
        // Power: onto or off the charging base, a cable in or out.
        kind = "power";
        if (st === "on") { text = e.entity_id === pbase ? "Put on its base" : "Plugged in"; icon = e.entity_id === pbase ? "mdi:battery-charging-wireless" : "mdi:power-plug"; }
        else if (st === "off") { text = e.entity_id === pbase ? "Taken off its base" : "Unplugged"; icon = e.entity_id === pbase ? "mdi:battery-arrow-down-outline" : "mdi:power-plug-off-outline"; }
        if (text) rows.push({ t, text, icon, kind, who: "Power", ent: e.entity_id });
        continue;
      }
      else if (e.entity_id === lock) { if (st === "on" || st === "off") { text = `Toddler lock ${st}`; icon = st === "on" ? "mdi:lock" : "mdi:lock-open-variant-outline"; } }
      else { if (st === "on" || st === "off") { text = `Light ${st}`; icon = st === "on" ? "mdi:lightbulb-on-outline" : "mdi:lightbulb-off-outline"; } }
      if (text) rows.push({ t, text, icon, who, kind });
    }
    rows.sort((a, b) => a.t - b.t);
    // Power that drops out for a moment and is back (a nudge on the base) is not a line.
    for (let i = rows.length - 1; i > 0; i--) { const a = rows[i - 1], b = rows[i]; if (a.kind === "power" && b.kind === "power" && a.ent === b.ent && b.t - a.t < 15000) { rows.splice(i - 1, 2); i--; } }
    // What started, by name: the sound's title comes in its own line a moment after the player says "playing".
    const out = [];
    for (const r of rows) {
      if (r.np) { const s = [...out].reverse().find((x) => x.kind === "sound" && x.text === "Sound started" && r.t - x.t < 8000 && !x.name); if (s) s.name = r.np; continue; }
      const prev = out[out.length - 1];
      if (prev && prev.text === r.text && prev.who === r.who && r.t - prev.t < 5000) continue;   // the same thing twice
      out.push(r);
    }
    for (const r of out) if (r.name) r.text = `Started ${r.name}`;
    // A restart: the unit going off the network and its own entities coming back as they were are not actions.
    const near = (a, b, ms) => Math.abs(a.t - b.t) <= ms, hatch = "On the Hatch";
    const offs = out.filter((r) => r.text === "Off the network"), restarts = out.filter((r) => r.kind === "restart");
    let keep = out.filter((r) => {
      if (r.text === "Off the network") return !restarts.some((x) => x.t >= r.t && x.t - r.t < 300000);
      // (A quick restart can come back before Home Assistant has seen it go: its "started again" line comes after.)
      return !(r.who === hatch && r.kind !== "restart" && (offs.some((o) => r.t >= o.t && r.t - o.t < 120000) || restarts.some((x) => x.t >= r.t && x.t - r.t < 120000)));
    });
    // The Hatch's own "sound started/stopped" that Music Assistant's music caused is that same music: one line.
    // (While the music is on, from its start to its stop, and a few seconds either side.) A "stopped" with no start
    // before it (the player going idle at a restart) is no line.
    let lastMa = null;
    keep = keep.filter((r) => { if (r.kind !== "ma") return true; const keepIt = !(r.text === "Music stopped" && (!lastMa || lastMa.text === "Music stopped")); lastMa = r; return keepIt; });
    const spans = [];
    for (const r of keep) if (r.kind === "ma") { if (r.text === "Music started") spans.push([r.t, Infinity]); else if (spans.length && spans[spans.length - 1][1] === Infinity) spans[spans.length - 1][1] = r.t; }
    keep = keep.filter((r) => !(r.kind === "sound" && r.who === hatch && spans.some(([a, b]) => r.t >= a - 10000 && r.t <= b + 10000)));
    // One tap is one line: a favourite started takes the sound and light that came with it; sound and light off
    // together are "Turned off".
    const favs = keep.filter((r) => r.icon === "mdi:star-outline");
    keep = keep.filter((r) => !((r.kind === "sound" && /^(Started|Sound started)/.test(r.text) || r.text === "Light on") && favs.some((f) => f.who === r.who && near(f, r, 10000))));
    const merged = [];
    for (const r of keep) {
      const prev = merged[merged.length - 1];
      if (prev && prev.who === r.who && near(prev, r, 6000) && [prev.text, r.text].includes("Sound stopped") && [prev.text, r.text].includes("Light off")) {
        prev.text = "Turned off"; prev.icon = "mdi:power"; continue;
      }
      merged.push(r);
    }
    return merged.reverse();
  }
  _logAgo(t) {
    const d = Date.now() - t, tz = (this._hass.config && this._hass.config.time_zone) || undefined;
    if (d < 60000) return "now";
    if (d < 3600e3) return `${Math.round(d / 60000)} min ago`;
    const day = (x) => new Date(x).toLocaleDateString("en-US", { timeZone: tz }), time = new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: tz });
    return day(t) === day(Date.now()) ? time : `${new Date(t).toLocaleDateString([], { weekday: "short", timeZone: tz })} ${time}`;
  }
  async _readRecent() {
    const p = this._dev, was = this._activity;
    if (!p || (was && was.p === p && was.busy)) return;
    const pending = this._activity = { p, busy: true, data: was && was.p === p ? was.data : null };
    try {
      const recent = [];
      let offset = 0;
      while (this._activity === pending && p === this._dev) {
        const r = await this._hatchCall("hatch_request", { body: JSON.stringify({ op: "recent", offset }) }, p);
        const page = r && r.status === 200 ? JSON.parse(r.body) : null;
        if (!page || !Array.isArray(page.recent)) throw new Error();
        recent.push(...page.recent);
        if (page.next === -1) { pending.data = { recent, up: page.up }; break; }
        if (page.next !== recent.length || page.next <= offset || page.next >= 32) throw new Error();
        offset = page.next;
      }
    } catch (e) {
      if (this._activity === pending) this._say("Can't reach the Hatch");
    } finally {
      if (this._activity === pending) { pending.busy = false; this._rev++; this._update(); }
    }
  }
  _recentScreen() {
    const c = this._ctlNow();
    if (!c || !c.recent) return `<section class="log">${this._recentLog()}</section>`;
    const current = this._activity && this._activity.p === this._dev ? this._activity : null;
    if (!current) Promise.resolve().then(() => this._readRecent());
    return recentSection(current && current.data, recentTitle, "data-act");
  }
  async _clockRequest(value) {
    const p = this._dev, z = value === "@here" ? browserZone() : ZONES.find((entry) => entry[0] === value);
    const ask = value === "@auto" ? { op: "zone_auto" } : value === "@time" ? { op: "set_time", epoch: Math.floor(Date.now() / 1000) }
      : z ? { op: "zone", ...zoneBody(z) } : null;
    if (!ask || !p || this._clockSaving) return;
    this._clockSaving = true;
    try {
      await this._hatchDo(ask, p);
      if (p === this._dev) this._say(z ? "Timezone set" : value === "@auto" ? "Timezone automatic" : "Clock set from this phone");
    } catch (e) {
      if (p === this._dev) this._say(e.message || "Can't reach the Hatch");
    } finally {
      this._clockSaving = false;
      if (p === this._dev) await this._ctlLoad(p);
    }
  }
  _recentLog() {
    if (!this._log || this._log.dev !== this._dev || Date.now() - this._log.at > 60000) setTimeout(() => this._loadLog(), 0);
    const rows = this._logRows();
    if (rows == null) return `<p class="hint flat">Reading…</p>`;
    if (!rows.length) return `<p class="hint flat">${this._log.failed ? "Couldn't read Home Assistant's logbook." : `Nothing in the last ${LOG_HOURS} hours.`}</p>`;
    const show = this._logAll ? rows.slice(0, 60) : rows.slice(0, LOG_SHOW);
    return show.map((r) => `<div class="frow"><ha-icon icon="${r.icon}"></ha-icon><span><b>${esc(r.text)}</b><small>${esc(r.who)}</small></span><time>${esc(this._logAgo(r.t))}</time></div>`).join("")
      + (rows.length > LOG_SHOW ? `<button class="ghost" data-act="logall">${this._logAll ? "Show fewer" : `Show all ${Math.min(rows.length, 60)}`}</button>` : "");
  }
  // The minutes a snooze would give the wake-up alarm that is on now, as the Hatch reports it; 0 when there is none.
  _snoozeNow() { const s = this._st("sensor", "alarm_snooze"); return s && this._caps().snooze ? Math.max(0, Math.round(Number(s.state)) || 0) : 0; }
  // What the night-light button turns on, as the Hatch reports it: { rgbw, b (per cent) }; null if it does not say.
  _nightSaved() {
    const e = this._devEntity("sensor", "night_light_button_light"), v = e ? String((this._hass.states[e] || {}).state || "").split(",").map(Number) : [];
    return v.length === 5 && v.every(Number.isFinite) ? { rgbw: v.slice(0, 4), b: v[4] } : null;
  }
  _clockHeld() { const id = this._devEntity("binary_sensor", "clock_held"); return !!id && (this._hass.states[id] || {}).state === "on"; }
  // The clock set by hand: it stops following the light, and takes this level until it is given back to the light.
  async _setClock(n) {
    const fid = this._devEntity("switch", "clock_follows_light");
    if (fid && (this._hass.states[fid] || {}).state === "on") await this._call("switch", "turn_off", {}, fid);
    await this._call("light", "turn_on", { brightness_pct: Math.max(1, n) }, this._id("light", "clock_display"));
  }
  // The clock's brightness, "Same as the light" or "Its own": back to following the light (and off whatever level was
  // held by what is playing), or kept by hand at the level it has now. `want`: true the light's, false its own (nothing
  // is sent when it is that already); left out, the other one.
  async _clockAuto(want) {
    const fid = this._devEntity("switch", "clock_follows_light"), follow = !!fid && (this._hass.states[fid] || {}).state === "on";
    const auto = follow && !this._clockHeld();
    if (want !== undefined && want === auto) return;
    if (auto) return this._call("switch", "turn_off", {}, fid);
    if (this._caps().clock) await this._esp("clock_hold", { brightness: 0 }).catch(() => {});
    if (fid && !follow) await this._call("switch", "turn_on", {}, fid);
  }
  _schedOn(x) { return x.on !== false; }
  // The Hatch plays its item, steps and length and all; Home Assistant only adds a step's playlist.
  async _playRing(i) {
    const it = this._ring.items[i], st0 = it.steps[0];
    try {
      await this._stopTimer();
      await this._esp("favorite_play", { index: it.i });
      this._nowUri = st0.sound_uri || null; this._nowAt = Date.now();
      if (st0.sound && st0.sound !== "None") { this._remember(st0.sound_uri || `stock:${st0.sound}`); this._setVol(st0.volume); }
      if (it.steps.some((s) => s.music)) this._kickMusic();
    } catch (err) { this._say(`Couldn't play: ${err.message || err}`); }
  }
  // The Hatch is told itself: turned off only through its light and sound, a routine it runs would go on to its
  // next step.
  async _allOff() {
    await this._stopTimer();
    const ma = this._maPlayer();
    if (ma) this._svc("media_player", "media_stop", {}, ma.entity_id).catch(() => {});   // an AirPlay stream cannot be stopped from here
    try { await this._hatchDo({ op: "off" }); this._nowUri = null; return; } catch (err) { /* the way below */ }
    this._call("light", "turn_off", { transition: FADE }, this._id("light", "night_light"));
    this._sound("stop");
  }
  // The Hatch's lists are not the ones on the screen any more (409): they are read again. An editor that is open
  // keeps what was put into it and is tied again to the item it was opened on, found by its name: at its old place
  // if that is still it, else wherever an item of that name is, else it becomes a new one.
  async _conflict(err) {
    await this._reread().catch(() => this._notRead());
    const e = this._edit, from = e && e.from;
    if (from && !this._unread) {
      if (e.kind === "ring") {
        const items = this._ring.items, at = items[e.index] && items[e.index].name === from.name ? e.index : items.findIndex((it) => it.name === from.name);
        e.index = at >= 0 ? at : null;
      } else {
        const y = this._scheds.find((s) => s.id === e.id && s.name === from.name) || this._scheds.find((s) => s.name === from.name);
        e.id = y ? y.id : null;
      }
      if ((e.kind === "ring" ? e.index : e.id) == null) delete e.from;
    }
    this._say(err.message || "This changed on the Hatch; look again");
  }
  // One change to the lists from a list screen, and the lists read again after it (`after`: what _reread takes).
  // False when the Hatch did not take it. A change it took stays a success when the read after it fails.
  async _alter(ask, after = [], what = "save") {
    try { await this._hatchDo(ask); }
    catch (err) { if (err.conflict) await this._conflict(err); else this._say(`Couldn't ${what}: ${err.message || err}`); return false; }
    try { await this._reread(...after); } catch (err) { this._notRead(); }
    return true;
  }
  // Save. The request is the editor's (EDITOR.body); the place it is stored at is this app's to say: the item the
  // editor is tied to, as the lists on the screen have it now. A schedule's "on" and "only once" that the editor did
  // not change are sent as the Hatch last said them.
  async _saveEdit() {
    const e = this._edit;
    if (!e || this._saving) return;   // a second tap while the first is being saved
    const ring = e.kind === "ring" ? this._ring.items.slice() : null, kept = e.kind === "sched" && e.id ? this._scheds.find((y) => y.id === e.id) : null;
    if (kept) { if (e.once === e.was.once) e.once = e.was.once = !!kept.once; e.enabled = kept.on !== false; }
    e.i = ring ? (e.index != null && ring[e.index] ? ring[e.index].i : null) : kept ? kept.entry : null;
    const r = EDITOR.body(e, this._ePlace());
    if (r.say) return this._say(r.say);
    if (this._unread) return this._say("Not answering");
    this._saving = true;
    try {
      let after;
      try {
        if (ring && e.index != null && !ring[e.index]) throw Object.assign(new Error("That one is not there any more"), { conflict: true });
        await this._hatchDo(r.ask);
        // The item as this app keeps it, with the playlists its steps have: what the read after this carries.
        const item = itemFromHatch({ ...r.ask.step, name: r.ask.name, plan: r.ask.plan }, this._hatchLib());
        e.steps.forEach((s, k) => { const mine = s.mine || {}; if (mine.music && item.steps[k]) { item.steps[k].music = mine.music; if (mine.shuffle) item.steps[k].shuffle = true; } });
        if (ring) { if (e.index == null) ring.push(item); else ring[e.index] = item; after = [ring]; }
        else after = [null, { entry: e.i, x: item }];
      } catch (err) {
        if (err.conflict) await this._conflict(err); else this._say(`Couldn't save: ${err.message || err}`);
        return;
      }
      // The Hatch has it: the editor closes whatever becomes of the read, so that nothing is stored a second time.
      this._edit = null;
      try { await this._reread(...after); } catch (err) { this._notRead(); }
      this._say("Saved");
    } finally { this._saving = false; }
  }
  async _startTimer(minutes) {
    try {
      await this._ensure("sound", "sleep_timer");
      await this._svc("script", "turn_on", { variables: { minutes } }, `script.${this._dev}_sleep_timer`);
      try { localStorage.setItem(`hatch-app-timer-${this._dev}`, String(Date.now() + minutes * 60000)); } catch (e) { /* ok */ }
      this._say(`Turning off in ${minutes} min`);
    } catch (err) { this._say(`Couldn't start the timer: ${err.message || err}`); }
  }
  /* ---------- events ---------- */
  async _click(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || !this._hass || this._working) return;
    // A tick in the hand, in the phone apps.
    haptic(el.dataset.act === "tab" || el.dataset.act === "nowgo" ? "selection" : "light");
    const a = el.dataset.act, v = el.dataset.v, i = el.dataset.i == null ? null : Number(el.dataset.i);
    const light = this._dev && this._id("light", "night_light"), e = this._edit, r = this._ring;
    const keepMenu = a === "menu";
    if (a === "open") this._open(v);
    else if (a === "adopt") this._adopt(v);
    else if (a === "devices") this._open(null);
    else if (a === "tab") { this._tab = v; this._set = ""; this._edit = null; this._pick = null; this._showTimer = false; }
    else if (a === "nowgo") {
      // The card at the top: to the Play screen, on the side that matches what was tapped. Off: Play as it was left.
      const snd = this._soundNow(this._dev, true), lit = this._st("light", "night_light").state === "on";
      if ((lit || snd) && (ev.target.closest(".lamp") || !snd)) this._lib = "light"; else if (snd) this._lib = "sound";
      if (this._tab !== "play") { this._tab = "play"; this._set = ""; this._edit = null; this._pick = null; this._showTimer = false; }
    }
    else if (a === "lib") this._lib = v;
    else if (a === "set") {
      this._set = v; BUTTONS.fresh(this._bWork());
      if (v === "recent") this._activity = null;
      if (v === "clock") this._ctlLoad();
    }
    else if (a === "recent") await this._readRecent();
    else if (a === "zonehere" || a === "timehere") await this._clockRequest(a === "zonehere" ? "@here" : "@time");
    else if (a === "setback") { this._set = (this._setOpen() || [])[2] || ""; BUTTONS.fresh(this._bWork()); }
    else if (/^b-/.test(a)) { const r = BUTTONS.press(a, v, el.dataset.f, this._bModel(), this._bWork(), this._bPlace()); if (r) await this._bDo(r); }
    else if (a === "day") this._day = v;
    else if (a === "menu") this._menu = this._menu === v ? null : v;
    else if (a === "color") this._setColor({ rgbw_color: JSON.parse(v), transition: FADE });
    else if (a === "lightoff") this._stopRainbow().then(() => this._call("light", "turn_off", { transition: FADE }, light));
    // An effect that is on is tapped off again: the light stays on in its color.
    else if (a === "rainbow") { if (this._effectNow() === "rainbow") this._stopRainbow(); else this._startRainbow(); }
    else if (a === "fx") { if (this._effectNow() === v) this._stopRainbow(); else this._startEffect(v); }
    else if (a === "clockauto") this._clockAuto(v == null ? undefined : v === "1");
    else if (a === "scan") this._scanLibrary();
    else if (a === "recname" || a === "recdel") {
      const rec = this._entry(v), device = this._dev;
      if (!rec?.rec || !this._canManageRecordings()) return;
      const path = v.slice("hatch-library://".length);
      let request;
      if (a === "recname") {
        const name = (await ask(this, { title: "Rename", input: { value: rec.name, maxlength: 48 }, ok: "Save" }) || "").trim();
        if (name && name !== rec.name) request = { op: "rec_rename", path, name };
      } else if (await ask(this, { title: `Delete "${rec.name}"?`, ok: "Delete", danger: true })) {
        request = { op: "rec_delete", path };
      }
      if (request && device === this._dev) {
        try {
          await this._hatchDo(request, device);
          if (device === this._dev) {
            await this._readRecordings();
            if (a === "recdel") this._say("Deleted");
          }
        } catch (err) { this._say(err.message || "The Hatch said no"); }
      }
    }
    else if (a === "stock-go") { this._tab = "more"; this._set = "sound"; this._stockLoad(); }
    else if (a === "stock-read") this._stockLoad();
    else if (a === "stock-add") this._stockAdd(Number(v));
    else if (a === "stock-sched") this._stockAddSched(Number(v));
    else if (a === "addrec") this._chooseRecording();
    else if (a === "rec") this._startRecording();
    else if (a === "recstop") this._stopRecording();
    else if (a === "reccancel") { if (this._recUp) this._recUp.cancel = true; }
    else if (a === "kind") { const pk = this._pick || this._pickPlay; pk.kind = /^\d+$/.test(v) ? Number(v) : v; pk.q = ""; if (pk.kind === REC_KIND) this._readRecordings(); }
    else if (a === "pickback") this._pick = null;
    else if (a === "picknone") { EDITOR.sound(e, ""); this._pick = null; }
    else if (a === "pick") {
      const x = this._entry(v);
      if (x && this._pick) { EDITOR.sound(e, x.stock && STOCK_FILE[x.stock] ? STOCK_DIR + STOCK_FILE[x.stock] : x.uri || ""); delete this._eMine(e.step).said; this._pick = null; }
      else if (x) this._playKey(v);
    }
    else if (a === "preview-to" && this._preview) this._preview.select(v);
    else if (a === "preview" && this._preview) {
      const x = this._entry(v);
      if (v === this._playingKey() && this._preview.onSpeaker(v)) {
        this._preview.speakerKey = null;
        this._sound("stop");
      } else if (x) {
        const uri = x.stock && STOCK_FILE[x.stock] ? STOCK_DIR + STOCK_FILE[x.stock] : x.uri;
        this._preview.play(v, uri, x.stream, (volume) => x.stock ?
          this._sound("stock", { sound: x.stock, volume, preview: uri }) : this._sound("uri", { uri, volume, preview: uri }));
      }
    }
    else if (a === "star") this._toggleStar(v);
    else if (a === "e-pickmusic") { const sc = this._pageEl && this._pageEl.querySelector(".scroll"); this._restoreY = sc ? sc.scrollTop : null; this._pick = { step: e.current, music: true, q: "" }; this._loadMusic(); }
    else if (a === "pickmusic") {
      const x = (this._playlists || []).find((y) => y.uri === v);
      if (x && this._pick) { this._eMine(e.steps[this._pick.step]).music = { uri: x.uri, name: x.name, type: "playlist", ...(x.image ? { image: x.image } : {}) }; this._pick = null; }
    }
    else if (a === "picknomusic") { const mine = this._eMine(e.steps[this._pick.step]); delete mine.music; delete mine.shuffle; this._pick = null; }
    else if (a === "musicrefresh") { this._playlists = null; this._loadMusic(true); }
    else if (a === "e-shuffle") { const mine = this._eMine(e.step); if (mine.shuffle) delete mine.shuffle; else mine.shuffle = true; }
    else if (a === "alloff") this._allOff();
    else if (a === "toggle") this._call(v.split(".")[0], "toggle", {}, v);
    else if (a === "alarms") {
      // The wake-up alarms: shown at once, asked of the Hatch, put back if it says no.
      const c = this._ctlNow(); if (!c || !c.local_controls) return;
      const on = !c.local_controls.alarms_enabled; c.local_controls.alarms_enabled = on; this._rev++; this._update();
      try { await this._hatchDo({ op: "alarms", on }); } catch (err) { c.local_controls.alarms_enabled = !on; this._rev++; this._update(); this._say(err && err.message ? err.message : "The Hatch said no"); }
    }
    else if (a === "fwcheck") { const id = this._devEntity("update", "firmware"); if (id) { this._call("homeassistant", "update_entity", {}, id); this._say("Checking…"); } }
    else if (a === "timer") { this._startTimer(Number(v)); this._showTimer = false; }
    else if (a === "moretime") {
      this._showTimer = false;
      this._esp("more_time", { minutes: Number(v) || 15 }, true)
        .then(() => this._say(`${Number(v) || 15} more minutes`), () => this._say("Nothing to give more time to: what is on has no end"));
    }
    else if (a === "startnext") {
      this._esp("schedule_start_next", {}, true)
        .then(() => this._say("Started. It ends when it would have ended anyway."), () => this._say("Nothing is scheduled in the next six hours"));
    }
    else if (a === "timerui") this._showTimer = !this._showTimer;
    else if (a === "pause" || a === "resume") this._sound(a);
    else if (a === "playlast") this._playKey(this._lastKey());
    else if (a === "mute") {
      const m = this._st("media_player", "speaker"), mp = this._id("media_player", "speaker");
      if (!m.attributes.is_volume_muted) this._call("media_player", "volume_mute", { is_volume_muted: true }, mp);
      else if ((m.attributes.volume_level || 0) >= 0.005) this._call("media_player", "volume_mute", { is_volume_muted: false }, mp);
      else {
        // Volume 0 counts as muted, and unmuting would leave it silent: go back to the last volume that was heard.
        let back = this._lastVol; try { back = back || Number(localStorage.getItem(`hatch-app-vol-${this._dev}`)); } catch (e) { /* ok */ }
        this._setVol(back || 15); this._call("media_player", "volume_set", { volume_level: (back || 15) / 100 }, mp);
      }
    }
    else if (a === "archui") this._showArch = !this._showArch;
    else if (a === "timeroff") { this._call("script", "turn_off", {}, `script.${this._dev}_sleep_timer`); this._say("Timer cancelled"); }
    else if (a === "sendtext") {
      const t = this.shadowRoot.querySelector("#msg");
      if (t && t.value.trim()) { this._esp("send_text", { message: t.value.trim() }).catch(() => this._say("Couldn't send")); t.value = ""; }
    }
    else if (a === "rename") {
      const d = this._info(), name = ((await ask(this, { title: "Name for this Hatch", input: { value: d.name, maxlength: 40 }, ok: "Save" })) || "").trim();
      if (name && d.device_id) this._hass.callWS({ type: "config/device_registry/update", device_id: d.device_id, name_by_user: name })
        .then(() => this._say("Renamed")).catch(() => this._say("Couldn't rename"));
    }
    else if (a === "reload") this._loadData();
    /* touch ring */
    else if (a === "playring") this._playRing(i);
    else if (a === "addring") {
      if (this._unread) this._say("Not answering");
      else if (!r.room) this._say("No room for another one");
      else this._openEdit("ring", null);
    }
    else if (a === "editring") this._openEdit("ring", this._eFrom("ring", r.items[i]), { index: i, from: { name: r.items[i].name } });
    else if (a === "moveup" || a === "movedown") {
      const j = a === "moveup" ? i - 1 : i + 1;
      if (j >= 0 && j < r.items.length) {
        const ring = r.items.slice(); [ring[i], ring[j]] = [ring[j], ring[i]];
        await this._alter({ op: "ring_move", i: r.items[i].i, to: r.items[j].i }, [ring]);
      }
    }
    else if (a === "delring") {
      if (await ask(this, { title: `Remove "${r.items[i].name}" from the touch ring?`, ok: "Remove", danger: true })) {
        const ring = r.items.slice(); ring.splice(i, 1);
        await this._alter({ op: "ring_delete", i: r.items[i].i }, [ring]);
      }
    }
    else if (a === "ringtosched") { this._openEdit("sched", { ...this._eFrom("ring", r.items[i]), h: 19, m: 0, days: 127 }); this._tab = "sched"; }
    /* schedules */
    else if (a === "addsched" && (this._unread || !r.schedRoom)) this._say(this._unread ? "Not answering" : "No room for another one");
    else if (a === "addsched") this._openEdit("sched", null);
    else if (a === "editsched") { const s = this._scheds.find((y) => y.id === v); this._openEdit("sched", this._eFrom("sched", s), { id: s.id, from: { name: s.name, once: !!s.once } }); }
    else if (a === "dupsched" && !r.schedRoom) this._say("No room for another one");
    else if (a === "dupsched") { const s = this._scheds.find((x) => x.id === v); this._openEdit("sched", { ...this._eFrom("sched", s), name: `${s.name} copy`, enabled: true }); }
    else if (a === "playsched") {
      const x = this._scheds.find((s) => s.id === v);
      await this._stopTimer();
      await this._hatchDo({ op: "play_sched", i: x.entry }).then(() => { if (x.steps.some((s) => s.music)) this._kickMusic(); }, (err) => this._say(`Couldn't play: ${err.message || err}`));
    }
    else if (a === "togglesched") {
      const x = this._scheds.find((y) => y.id === v);
      if (x) await this._alter({ op: "sched_on", i: x.entry, on: x.on === false });
    }
    else if (a === "logall") this._logAll = !this._logAll;
    else if (a === "forgetkept") {
      const m = this._music || {};
      this._music = { ...m, lost: (m.lost || []).filter((l) => l.kind !== v), left: (m.left || []).filter((l) => l.kind !== v) };
      await this._saveMusic().catch(() => this._say("Couldn't save the playlist"));
    }
    else if (a === "skipsched") {
      const x = this._scheds.find((y) => y.id === v), skip = x && !this._skips(x);
      this._menu = null;
      if (x && await this._alter({ op: "sched_skip", i: x.entry, times: skip ? 1 : 0 })) {
        const y = this._scheds.find((z) => z.entry === x.entry);
        this._say(skip && y && y.skip_date ? `${x.name} won't run on ${dayName(y.skip_date)}` : `${x.name} runs as usual`);
      }
    }
    else if (a === "ha-home") goHome(this, this._config.home_path);
    else if (a === "ha-menu") openMenu(this);
    else if (a === "ha-edit") chrome.edit(this);
    else if (a === "copyfrom") {
      const src = this._devices().find((x) => x.p === this._copySrc);
      if (src && await ask(this, { title: `Copy from ${src.name}?`, text: `${this._info().name} gets its touch ring, schedules and settings. What ${this._info().name} has now is replaced.`, ok: "Copy", danger: true })) {
        try { const n = await this._copyFrom(src.p); this._copySrc = null; this._tab = "play"; this._set = ""; this._say(`Copied, with ${n} schedule${n === 1 ? "" : "s"}`); }
        catch (err) { this._say(`Couldn't copy: ${err.message || err}`); }
      }
    }
    else if (a === "restart") {
      const ent = this._devEntity("button", "restart");
      if (!ent) this._say("This Hatch's firmware has no restart button");
      else if (await ask(this, { title: "Restart this Hatch?", text: this._stockScale() ? "Light and sound stop for about fifteen seconds, then the light and a sound from its card come back by themselves." : "Light and sound stop, and it is back in about ten seconds.", ok: "Restart", danger: true })) this._call("button", "press", {}, ent);
    }
    else if (a === "fwolder") {
      const id = this._devEntity("update", "firmware"), device = this._dev;
      const offer = () => {
        const u = this._hass.states[id], attr = u && u.attributes;
        if (u && u.state === "off" && attr && !attr.in_progress && attr.installed_version && attr.latest_version !== attr.installed_version) return attr.latest_version;
      };
      const version = offer();
      if (version && await ask(this, { title: "Install this older version?", text: version, ok: "Install" })) {
        if (device !== this._dev || version !== offer()) return this._say("The offered version changed");
        try { await this._hatchDo({ op: "update_install", older: true, version }, device); }
        catch (err) { this._say(err.message || "Installation failed"); }
      }
    }
    else if (a === "fwupdate") {
      const up = this._devEntity("update", "firmware"), to = up && (this._hass.states[up].attributes || {}).latest_version;
      if (up && await ask(this, { title: `Update to ${to}?`, text: "The Hatch restarts when it is done.", ok: "Update" })) this._call("update", "install", {}, up);
    }
    else if (a === "delsched") {
      const s = this._scheds.find((x) => x.id === v);
      if (await ask(this, { title: `Delete "${s.name}"?`, ok: "Delete", danger: true }))
        if (await this._alter({ op: "sched_delete", i: s.entry }, [null, { gone: s.entry }], "delete")) this._edit = null;
    }
    /* editor */
    else if (a === "snooze") {
      const n = this._snoozeNow();
      this._esp("routine_snooze", {}, true)
        .then(() => this._say(`Snoozed ${n} min`), () => this._say("No alarm to snooze"));
    }
    else if (e && /^e-/.test(a)) {
      // The editor's presses: the Hatch's own page's file says what follows from one (PAGE-PART editor.js).
      const r = EDITOR.press(a, v, e, this._ePlace());
      if (r && r.pick) { const sc = this._pageEl && this._pageEl.querySelector(".scroll"); this._restoreY = sc ? sc.scrollTop : null; this._pick = { step: e.current, kind: 0, q: "" }; }
      else if (r && r.play) {
        const st = this._eCard(r.play);
        await this._stopTimer();
        this._applyStep(st).then(() => this._startMusic(st));
        this._say("Playing this on the Hatch");
      }
      else if (r && r.close) { this._edit = null; this._pick = null; }
      else if (r && (r.ask || r.say)) await this._saveEdit();
    }
    if (!keepMenu) this._menu = null;
    this._rev++; this._update();
  }
  // How far along its track a slider is, for the filled part.
  // A row that should show all of its chips: its letters go down half a pixel at a time until it does (to 11 px). The
  // size is kept and drawn with the row, so a redraw changes nothing.
  _fitRows() {
    for (const row of this._pageEl.querySelectorAll(".kinds.fit")) {
      let f = this._kf || 13.5;
      while (row.scrollWidth > row.clientWidth + 1 && f > 11) { f -= 0.5; row.style.setProperty("--kf", `${f}px`); }
      this._kf = f;
    }
  }
  _fill(r) { const min = Number(r.min) || 0, max = Number(r.max) || 100; r.style.setProperty("--p", `${max > min ? Math.max(0, Math.min(100, 100 * (Number(r.value) - min) / (max - min))) : 0}%`); }
  _input(ev) {
    const el = ev.target;
    if (el.type === "range" && !el.classList.contains("hue")) this._fill(el);
    else if (el.type === "range") el.style.setProperty("--h", `hsl(${Number(el.value)} 100% 55%)`);
    if (el.type === "range" && el.dataset.label) {
      const lab = this.shadowRoot.querySelector(`#${el.dataset.label}`);
      if (lab) lab.textContent = `${el.value}%`;
    }
    if (el.dataset.k === "seek") { const pos = el.parentNode.querySelector(".pos"); if (pos) pos.textContent = fmtClock(Number(el.value)); }
    if (this._edit && /^e-/.test(el.dataset.k || "")) {
      EDITOR.typed(el.dataset.k, el.value, this._edit);
      if (el.type === "range") { const val = el.parentNode.querySelector(".val"); if (val) val.textContent = `${el.value}%`; }
    }
    if (el.dataset.k === "preview-vol") this._preview.slide(el);
    if (el.dataset.k === "pickq") {
      const pk = this._pick || this._pickPlay, box = this.shadowRoot.querySelector("#picklist");
      pk.q = el.value;
      if (box) box.innerHTML = pk.music ? this._musicList(pk) : this._pickList(pk, this._pick ? "choose" : "play");
    }
  }
  _change(ev) {
    const el = ev.target, k = el.dataset.k, e = this._edit;
    if (e && /^e-/.test(k || "")) {
      // The editor's fields (PAGE-PART editor.js). A text box, a time or a list shows its own new value: drawing here
      // would swallow the tap that made it lose the keyboard.
      const r = EDITOR.change(k, el.value, e, this._ePlace());
      if (r && (r.draw || el.type === "range")) { this._rev++; this._update(); }
      return;
    }
    if (!k || k === "pickq") return;
    if (k === "zone") return this._clockRequest(el.value);
    const n = Number(el.value);
    if (k === "preview-vol") {
      if (this._preview?.onSpeaker(this._playingKey())) {
        this._setVol(n);
        this._call("media_player", "volume_set", { volume_level: n / 100 }, this._id("media_player", "speaker"));
      }
      return;
    }
    if (k === "bright") this._call("light", "turn_on", { brightness_pct: Math.max(1, n), transition: 0.3 }, this._id("light", "night_light"));
    else if (k === "volume") { this._setVol(n); this._call("media_player", "volume_set", { volume_level: n / 100 }, this._id("media_player", "speaker")); }
    else if (k === "clockbright") this._setClock(n);
    else if (k === "hue") this._setColor({ rgbw_color: hueToRgbw(n), transition: 0.4 });
    else if (k === "text") this._call("text", "set_value", { value: el.value }, this._id("text", "display_text"));
    else if (k === "seek") {
      this._seekHold = { key: el.dataset.key, pos: n, at: Date.now() };
      if (el.dataset.ent === "hatch") this._esp("media_seek", { position: n, duration: Number(el.dataset.dur) || 0 }).catch(() => { this._seekHold = null; this._say("That sound can't be moved"); });
      else {
        // Refused (a source that cannot be moved): back to where it is, a plain bar from now on, and a line that says
        // where to move it instead of the player's "the command failed".
        const key = el.dataset.key;
        this._svc("media_player", "media_seek", { seek_position: n }, el.dataset.ent)
          .catch(() => { this._seekHold = null; this._noSeek = key; this._say("This can't be moved from here. Use the app that is playing it."); });
      }
    }
    else if (k === "pulse") { const ent = this._devEntity("number", "pulse_strength"); if (ent) this._call("number", "set_value", { value: n }, ent); }
    else if (/^b-/.test(k || "")) {
      BUTTONS.change(k, el.value, this._bModel(), this._bWork(), this._bPlace());
      if (el.type !== "range") return;   // (no redraw under the hands: a time shows its own new value)
      this._rev++; this._update();
    }
    else if (k === "volcap") { const ent = this._devEntity("number", "loudest_volume"); if (ent) this._call("number", "set_value", { value: Math.max(10, Math.min(100, n)) }, ent); }
    else if (k === "shake") { const ent = this._devEntity("select", "shake"); if (ent) this._call("select", "select_option", { option: el.value }, ent); }
    else if (k === "fwaddress") {
      const ad = this._devEntity("text", "update_address"), url = el.value.trim();
      if (url && !/^https?:\/\/\S+$/.test(url)) this._say("Not a web address");
      else if (ad) { this._call("text", "set_value", { value: url }, ad); this._say("Saved"); }
    }
    else if (k === "copysrc") { this._copySrc = el.value || null; this._rev++; this._update(); }
  }
  /* ---------- copy from another Hatch ---------- */
  // The other Hatch's ring and schedules become this Hatch's (_copyToHatch), and the settings that are a choice
  // rather than the state of the moment. Only from a Hatch of the same Home Assistant: another place's Hatches are
  // worked through another server, which is not the one being asked here.
  async _copyFrom(src) {
    const from = this._devices().find((d) => d.p === src);
    if (!from || (from.site || null) !== (this._site || null)) throw new Error("that Hatch is at another place");
    if (this._unread) throw new Error("this Hatch is not answering");
    this._working = "Copying…"; this._rev++; this._update();
    try { const n = await this._copyToHatch(src); await this._copySettings(src); return n; }
    finally { this._working = ""; this._rev++; this._update(); }
  }
  // The other Hatch's settings that this one has too.
  async _copySettings(src) {
    for (const [domain, suffix, service, key] of [["switch", "loop_sound"], ["switch", "clock_follows_light"], ["switch", "show_clock"],
      ["number", "pulse_strength", "set_value", "value"], ["number", "loudest_volume", "set_value", "value"], ["select", "shake", "select_option", "option"]]) {
      const src0 = this._hass.states[`${domain}.${src}_${suffix}`], to = this._devEntity(domain, suffix);
      if (!src0 || !to || ["unknown", "unavailable"].includes(src0.state) || this._hass.states[to].state === src0.state) continue;
      if (domain === "switch") await this._call("switch", src0.state === "on" ? "turn_on" : "turn_off", {}, to);
      else await this._call(domain, service, { [key]: domain === "number" ? Number(src0.state) : src0.state }, to);
    }
  }

  /* ---------- rendering ---------- */
  // A place's own colors (card option `themes`: place name -> CSS variables of :host) while that place is the one
  // picked, a Hatch of it is open, or this server is it (card option `place`).
  // Home Assistant may change its theme without changing any entity on this screen.
  _colors() {
    const dark = this._hass?.themes?.darkMode ?? this._hass?.selectedTheme?.dark;
    const day = typeof dark === "boolean" ? !dark : !!this._dayQuery?.matches;
    if (this._lightMode === day) return;
    this._lightMode = day;
    this.classList.toggle("hatch-day", day);
    this._theme();
  }
  _theme() {
    const c = this._config || {}, all = (this._lightMode ? c.light_themes : c.themes) || {}, name = [this._place(), this._site, c.place].find((n) => n && all[n]) || "", on = this._themeOn || {};
    if (on.day === this._lightMode && on.name === name && on.set === all[name]) return;
    for (const k of on.keys || []) this.style.removeProperty(k);
    const keys = Object.keys(all[name] || {}).filter((k) => /^--[\w-]+$/.test(k));
    for (const k of keys) this.style.setProperty(k, String(all[name][k]));
    this._themeOn = { day: this._lightMode, name, set: all[name], keys };
    chrome.tint(this, all[name]?.["--bg"] || (this._lightMode ? "#f1f4fa" : "#0a1429"));
  }
  _update() {
    if (this._preview && (!this._pick || this._pick.music || this._preview !== this._pick.preview)) {
      this._preview.stop();
      this._preview = null;
    }
    if (!this._hass || this._busy) return;
    this._theme();
    this._watchChanged();
    const sig = `${this._rev}|${this._working}|${this._stateRev || 0}|${chrome.active(this)}|${this._lift ? 1 : 0}`;
    if (sig === this._sig) return;
    const root = this.shadowRoot, active = root.activeElement;
    // Entity noise must not wipe a text box someone is typing in; UI actions (rev) still redraw.
    if (active && active.tagName === "INPUT" && active.type === "text" && this._sig.startsWith(`${this._rev}|`)) return;
    this._sig = sig;
    if (!this._stage) {
      root.innerHTML = `<style>${STYLE}</style><div class="app"><div class="col"><div class="top"></div><div class="stage"></div><div class="toasts"></div><div class="bottom" id="foot"></div></div></div>`;
      this._top = root.querySelector(".top"); this._stage = root.querySelector(".stage"); this._toasts = root.querySelector(".toasts"); this._bottom = root.querySelector(".bottom");
    }
    // The bar and the tab bar stay where they are and are changed in place. Another screen comes in beside the old
    // one (deeper: from the right, back: from the left, another tab: a fade); the same screen is changed in place,
    // so it keeps its scroll position and what changes animates.
    const pk = this._pick || this._pickPlay, parts = this._parts();
    const at = { dev: this._dev || "", tab: this._dev ? this._tab : "", edit: !!this._edit, pick: !!this._pick, set: (this._setOpen() || [""])[0], under: (this._setOpen() || [])[2] || "" }, depth = (x) => (x.dev ? 1 : 0) + (x.edit ? 1 : 0) + (x.pick ? 1 : 0) + (x.set ? 1 : 0) + (x.under ? 1 : 0);
    const screen = [at.dev, at.tab, at.edit ? "e" : "", at.pick ? "p" : "", at.set].join("|"), view = [screen, this._lib, pk.kind].join("|");
    let sc = this._pageEl && this._pageEl.querySelector(".scroll");
    if (screen !== this._screen) {
      const was = this._at, kind = !was ? "none" : depth(at) > depth(was) ? "push" : depth(at) < depth(was) ? "pop" : "fade";
      const page = document.createElement("div");
      page.className = "page";
      page.innerHTML = `<div class="scroll">${parts.body}</div>`;
      swapPage(this._stage, page, kind);
      this._pageEl = page; this._screen = screen; this._at = at; this._lift = false; sc = page.firstChild;
      const h1 = this._top.querySelector("h1"), before = h1 ? h1.textContent : "";
      morph(this._top, this._bar(parts.devs, parts.d));
      if (kind !== "none" && this._top.querySelector("h1").textContent !== before) nudge(this._top.querySelector("h1"), kind);
    } else {
      morph(sc, parts.body);
      morph(this._top, this._bar(parts.devs, parts.d));
      if (view !== this._view) sc.scrollTop = 0;
    }
    this._view = view;
    morph(this._bottom, parts.foot);
    morph(this._toasts, parts.toast);
    for (const r of this._pageEl.querySelectorAll("input[type=range]:not(.hue)")) this._fill(r);
    this._fitRows();
    if (this._restoreY != null && this._edit && !this._pick) { sc.scrollTop = this._restoreY; this._restoreY = null; }
  }
  // What is on the screen now: the page's content, what stands at the bottom (the tabs, or an editor's buttons) and
  // a message over it.
  _parts() {
    const devs = this._devices();
    const note = this._working ? `<div class="toast"><span class="spin"></span>${esc(this._working)}</div>` : this._toast ? `<div class="toast">${esc(this._toast)}</div>` : "";
    if (!devs.length) return { devs, d: null, foot: "", toast: note, body: this._found && this._found.length ? this._newList() : `<div class="empty"><ha-icon icon="mdi:sleep"></ha-icon><h3>No Hatch found</h3></div>` };
    if (!this._dev) {
      const here = devs.filter((x) => this._inPlace(x)), pl = this._place(), far = pl && this._far && this._far[pl];
      const wait = !here.length && far && !far.view && !far.err ? `<div class="empty">Loading the ${esc(far.label.toLowerCase())}'s Hatches…</div>` : "";
      return { devs, d: null, foot: "", toast: note, body: wait || this._deviceList(here) + this._newList() };
    }
    const d = this._info(), list = [["play", "Play", I.music], ["sched", "Schedule", I.cal], ["more", "Settings", I.cog]], tab = list.some(([v]) => v === this._tab) ? this._tab : "play";
    if (!this._caps().items) return { devs, d, foot: "", toast: note, body: this._outdated(d) };
    const body = !this._ring ? `<div class="empty">Loading…</div>` : this._pick ? this._pickScreen() : this._edit ? this._editor()
      : ({ sched: () => this._sched(), more: () => this._more() }[this._tab] || (() => this._play()))();
    const foot = this._pick ? `<footer><button class="ghost" data-act="pickback">${I.back}Back</button></footer>`
      : this._edit ? `<footer><button class="ghost" data-act="e-cancel">Cancel</button><button class="primary" data-act="e-save">Save</button></footer>` : `<div class="tabs">${list.map(([v, l, i]) => `<button class="${tab === v ? "on" : ""}" data-act="tab" data-v="${v}" aria-pressed="${tab === v}">${i}${l}</button>`).join("")}</div>`;
    return { devs, d, foot, body: `${d.online ? "" : `<div class="warn bad">Not answering</div>`}${this._ring && !this._pick && !this._edit ? this._notes() + (tab === "play" && !["light", "ring"].includes(this._lib) ? "" : this._volRow()) : ""}${body}`,
      toast: this._working ? `<div class="toast"><span class="spin"></span>${esc(this._working)}</div>` : this._toast ? `<div class="toast">${esc(this._toast)}</div>` : "" };
  }
  // A Hatch whose firmware does not keep its own lists: its name, the firmware it has, and the way to update it.
  // A Hatch whose actions were not found at all is not told to update: it may well be up to date, with entity ids
  // that no longer start like its actions (see actionPrefixFor). It is told which prefix was looked for instead.
  _outdated(d) {
    if (!this._actOf(d.p)) return `<div class="empty"><ha-icon icon="mdi:link-variant-off"></ha-icon><h3>${esc(d.name)}</h3>
      <p>Home Assistant has none of this Hatch's actions under “esphome.${esc(d.p)}_…”.</p>
      <p>If its entity ids were renamed, rename them back, or set the card option <code>action_prefix</code> to the Hatch's ESPHome name (as in “esphome.hatch_a1b2c3_hatch_request”).</p></div>`;
    const up = this._devEntity("update", "firmware"), u = up && this._hass.states[up], a = (u && u.state !== "unavailable" && u.attributes) || {};
    const has = a.installed_version ? String(a.installed_version) : d.sw ? `ESPHome ${String(d.sw).split(" ")[0]}` : "";
    return `<div class="empty"><ha-icon icon="mdi:update"></ha-icon><h3>${esc(d.name)}</h3><p>Update this Hatch's firmware</p>${has ? `<p>${esc(has)}</p>` : ""}
      ${a.in_progress ? `<p>Installing</p>` : u && u.state === "on" ? `<button class="primary" data-act="fwupdate"><ha-icon icon="mdi:update"></ha-icon>Update to ${esc(a.latest_version || "")}</button>` : ""}</div>`;
  }
  _deviceList(devs) {
    let site = null;
    const one = this._place() !== undefined;   // one house's Hatches: no headings
    return devs.map((d) => this._as(d.site, () => { const l = this._hass.states[`light.${d.p}_night_light`], on = l && l.state === "on";
      const head = !one && d.site !== site ? ((site = d.site), `<h4 class="newhead">${esc(this._far[d.site].label)}</h4>`) : "";
      return head + this._devCard(d, l, on); })).join("") + this._farNote();
  }
  _farNote() {
    return this._farSites().filter((f) => !f.view && f.err && this._inPlace({ site: f.name })).map((f) => `<h4 class="newhead">${esc(f.label)}</h4><div class="warn">Can't reach the ${esc(f.label.toLowerCase())}'s Hatches right now: ${esc(f.err)}.</div>`).join("");
  }
  _devCard(d, l, on) {
    return renderDevCard(d, { on, lamp: cssColor(l && l.attributes.rgbw_color), status: d.online ? this._statusFor(d.p) : d.away ? "Travel mode" : "Offline", power: this._pwr(d.online ? this._power(d.p) : null) });
  }
  // Hatches Home Assistant has found on this network but not added (ESPHome's discovery). Adding one is a config
  // flow, which only an administrator may run, so only an administrator sees them.
  _findNew() {
    const u = this._home.user;
    if (!u || !u.is_admin || this._adopting || Date.now() - (this._foundAt || 0) < 15000) return;
    this._foundAt = Date.now();
    const nameOf = (x) => String(((x.context || {}).title_placeholders || {}).name || "");
    const places = [[null, this._home]].concat(this._farSites().filter((f) => f.view).map((f) => [f.name, f.view]));
    Promise.all(places.map(([site, h]) => h.callWS({ type: "config_entries/flow/progress" })
      .then((flows) => (flows || []).filter((x) => x.handler === "esphome" && /hatch/i.test(nameOf(x))).map((x) => ({ id: x.flow_id, name: nameOf(x), site })))
      .catch(() => []))).then((lists) => {
      const found = [].concat(...lists), sig = JSON.stringify(found);
      if (sig !== (this._foundSig || "[]")) { this._foundSig = sig; this._found = found; this._rev++; this._update(); }
    });
  }
  _newList() {
    const found = (this._found || []).filter((f) => this._inPlace(f));
    if (!found.length) return "";
    return `<h4 class="newhead">New Hatch found</h4>` + found.map((f) => `<div class="devcard newcard"><span class="lamp"></span>
      <span class="dn"><b>${esc(f.name)}</b><small>${f.site ? `At the ${esc(this._far[f.site].label.toLowerCase())}, not added yet` : "On this network, not added yet"}</small></span><button class="primary addbtn" data-act="adopt" data-v="${esc(f.id)}">Add</button></div>`).join("");
  }
  // Runs Home Assistant's own "add this device" steps for a found Hatch. A Hatch built with its own API key asks
  // for it; one made to be handed out (no key in its image) is given one by Home Assistant.
  async _adopt(id) {
    const f = (this._found || []).find((x) => x.id === id), name = f ? f.name : "the Hatch", h = this._hassOf(f && f.site) || this._home;
    const post = (data) => h.callApi("POST", `config/config_entries/flow/${id}`, data);
    this._adopting = true; this._working = `Adding ${name}…`; this._rev++; this._update();
    try {
      let r = await post({}), tries = 0;
      while (r && r.type === "form" && tries++ < 5) {
        const keyStep = (r.data_schema || []).some((x) => x.name === "noise_psk");
        if (keyStep) {
          this._working = ""; this._rev++; this._update();
          const bad = r.errors && Object.keys(r.errors).length;
          const key = await ask(this, { title: bad ? "That key didn't work" : `Encryption key for ${name}`,
            ok: "Add", input: { value: "", maxlength: 64 } });
          if (!key) return;
          this._working = `Adding ${name}…`; this._rev++; this._update();
          r = await post({ noise_psk: key.trim() });
        } else {
          // The confirm step; a "could not connect" here is often a Hatch that is busy for a moment: try again.
          if (r.errors && Object.keys(r.errors).length) await sleep(3000);
          r = await post({});
        }
      }
      if (r && r.type === "create_entry") this._say(`${name} added`);
      else if (r && r.type === "abort") this._say(r.reason === "already_configured" ? `${name} is already added` : `Couldn't add ${name} (${r.reason})`);
      else this._say(`Couldn't add ${name}${r && r.errors ? ` (${Object.values(r.errors).join(", ")})` : ""}`);
    } catch (err) {
      this._say(`Couldn't add ${name}: ${err.message || err.body && err.body.message || err}`);
    } finally {
      this._adopting = false; this._working = ""; this._foundAt = 0; if (f && f.site) this._far[f.site].poll(true); this._rev++; this._update();
    }
  }
  _statusFor(p) {
    const l = this._hass.states[`light.${p}_night_light`] || { state: "" }, snd = this._soundNow(p);
    return [l.state === "on" ? "Light on" : "", snd].filter(Boolean).join(" · ") || "Off";   // as text: escaped where it is drawn
  }
  // Where a Hatch gets its power: a cable, its charging base, or its battery. Null for a Hatch with no battery
  // (a Rest) and while the readings are not there.
  _pwr(pw) { return pw ? `<span class="pwr${pw.low ? " low" : ""}${pw.kind === "battery" ? "" : " chg"}" title="${esc(pw.text)}" role="img" aria-label="${esc(pw.text)}">${battSvg(pw.n, !!pw.bolt)}</span>` : ""; }
  _power(p) {
    const st = (d, k) => (this._hass.states[`${d}.${p}_${k}`] || {}).state;
    const pct = Number(st("sensor", "battery"));
    if (!Number.isFinite(pct)) return null;
    const n = Math.round(pct), cable = st("binary_sensor", "external_power_present") === "on", base = st("binary_sensor", "wireless_voltage_present") === "on";
    const says = st("binary_sensor", "charger_reports_charging"), charging = says === "on" && n < 100;
    const bolt = cable || base;   // on power, full or not, as a phone shows it
    const step = Math.max(10, Math.min(100, Math.round(n / 10) * 10)), low = n <= 20, short = `${n}%`;
    // The header shows the level always, green while the Hatch has power; Settings says which.
    if (cable) return { n, charging, bolt, kind: "cable", icon: `mdi:battery-charging-${step}`, text: `Plugged in · ${n}%`, short };
    if (base) return { n, charging, bolt, kind: "base", icon: `mdi:battery-charging-${step}`, text: `On its base · ${n}%`, short };
    return { n, kind: "battery", low, icon: low ? "mdi:battery-alert-variant-outline" : step === 100 ? "mdi:battery" : `mdi:battery-${step}`, text: `On battery · ${n}%`, short };
  }
  _art(step) {
    const icon = step.sound && step.sound !== "None" ? I.note : step.light_on ? I.bulb : I.power;
    const disc = `<span class="disc" style="${step.light_on ? fxCss(fxOf(step), step.rgbw) : "--c:#27447a"}"></span>`;
    // A playlist shows its own picture: it is what will be heard.
    if (step.music) return `<span class="art">${disc}${this._mthumb(step.music, "tile")}</span>`;
    return `<span class="art">${disc}<span class="tile">${icon}${hasArt(this._sart(step)) ? artImg(this._sart(step), "pic in") : ""}</span></span>`;
  }
  _sname(s) {
    if (!s.sound_uri) return STOCK_LABEL[s.sound] || s.sound;
    const x = this._entry(s.sound_uri);
    return x ? x.name : s.sound;
  }
  _sart(s) {
    if (!s.sound || s.sound === "None") return null;
    const x = this._entry(s.sound_uri || `stock:${s.sound}`);
    return (x && x.art) || null;
  }
  _stepText(s) {
    const n = (v) => esc(Number(v) || 0);   // what is stored for a step is drawn as numbers and escaped names
    return `${s.light_on ? `${fxOf(s) ? FX[fxOf(s)][0] : "Light"} ${n(s.brightness)}%` : "Light off"} · ${s.music ? `${esc(s.music.name)} ${n(s.volume)}%` : s.sound !== "None" ? `${esc(this._sname(s))} ${n(s.volume)}%` : "No sound"}${s.clock ? ` · Clock ${n(s.clock)}%` : ""}`;
  }
  // What is on now, for the top row of every screen: the light, then the sound. Worded as the Hatch's own page does.
  _nowText(d) {
    if (d && d.online === false) return "Not reachable";
    const l = this._st("light", "night_light"), m = this._st("media_player", "speaker");
    const on = l.state === "on", snd = this._soundNow(this._dev, true), fx = on ? this._effectNow() : "";
    if (!on && !snd) return "Off";
    const bright = l.attributes.brightness ? Math.round(l.attributes.brightness / 2.55) : 0, muted = !!m.attributes.is_volume_muted;
    // "on repeat": a sound that goes round. A story, a piece of music, a meditation or a recording has an end to wait for.
    const x = snd ? this._entry(this._playingKey()) : null, rep = !!x && m.attributes.repeat === "one" && ![2, 3, 4, REC_KIND].includes(x.kind);
    const light = on ? `${fx === "rainbow" ? "Rainbow" : fx ? FX[fx][0] : "Light on"} ${bright}%` : "";
    const sound = snd ? `${snd} ${m.state === "paused" ? "· paused" : muted ? "· muted" : `${this._volNow()}%${rep ? " · on repeat" : ""}`}` : "";
    return [light, sound].filter(Boolean).join(" · ");
  }
  // The sound's own controls: mute, the volume, and one round button (pause what is playing, carry on with what is
  // paused, or start the last sound again).
  _volRow() {
    const m = this._st("media_player", "speaker"), paused = m.state === "paused", sounding = m.state === "playing", muted = !!m.attributes.is_volume_muted, vol = this._volNow();
    const last = sounding || paused ? null : this._entry(this._lastKey());
    const pp = sounding ? `<button class="pp" data-act="pause" aria-label="Pause">${I.pause}</button>`
      : paused ? `<button class="pp" data-act="resume" aria-label="Resume">${I.play}</button>`
      : `<button class="pp" data-act="playlast" aria-label="Play" ${last ? `title="Play ${esc(last.name)}"` : "disabled"}>${I.play}</button>`;
    return `<div class="row"><button class="iconbtn ${muted ? "on" : ""}" data-act="mute" aria-pressed="${muted}" aria-label="${muted ? "Unmute" : "Mute"}">${muted ? I.mute : I.vol}</button>
      <input type="range" min="0" max="100" value="${vol}" class="${muted ? "dim" : ""}" data-k="volume" data-label="lv" aria-label="Volume"><span id="lv" class="val">${vol}%</span>${pp}</div>`;
  }
  // Under the top row, on every screen: a snoozed alarm's button, and the timer once its button is tapped or while it runs.
  _notes() {
    const timer = this._is("script", "sleep_timer"), sn = this._snoozeNow();
    let end = 0; try { end = Number(localStorage.getItem(`hatch-app-timer-${this._dev}`)) || 0; } catch (e) { /* ok */ }
    const endTxt = timer && end > Date.now() ? new Date(end).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    const more = this._caps().more ? `<button class="chip" data-act="moretime" data-v="15" title="Puts the end that is coming off by 15 minutes; with everything off, brings back what was last on for 15 minutes">15 more minutes</button>` : "";
    return `${sn ? `<div class="timer"><button class="small" data-act="snooze">Snooze ${sn} min</button></div>` : ""}${
      this._showTimer || timer ? `<div class="timer${timer ? "" : " pick"}">${timer ? `<span>Turns off${endTxt ? ` at ${endTxt}` : " on a timer"}</span><button class="small" data-act="timeroff">Cancel timer</button>${more}`
        : `<span>Turn off in</span>${TIMERS.map((t) => `<button class="chip" data-act="timer" data-v="${t}" aria-label="${t} minutes">${t}</button>`).join("")}<span>min</span>`}</div>${
        !timer && more ? `<div class="timer">${more}</div>` : ""}` : ""}`;
  }
  // The place in a story, a piece of music or a recording, where there is one: the first row of Play.
  _nowBar() {
    const snd = this._soundNow(this._dev, true), pr = snd ? this._progress() : null; this._progKey = this._progKeyOf(pr);
    return !pr ? "" : `<div class="nowp"><div class="prog"><span class="pos">${fmtClock(pr.pos)}</span>${pr.seek
      ? `<input type="range" min="0" max="${Math.round(pr.dur)}" step="1" value="${Math.round(pr.pos)}" data-k="seek" data-ent="${esc(pr.seek)}" data-key="${esc(pr.key)}" data-dur="${pr.dur}" aria-label="Position in the track">`
      : `<span class="pbar" role="progressbar" aria-label="How far along" aria-valuemin="0" aria-valuemax="${Math.round(pr.dur)}" aria-valuenow="${Math.round(pr.pos)}"><i style="width:${(100 * pr.pos / pr.dur).toFixed(2)}%"></i></span>`}<span>${fmtClock(pr.dur)}</span></div></div>`;
  }
  // LEGACY-MOVE (remove after 2.2, and where it is drawn): what an earlier version kept in Home Assistant is still there.
  _unmovedNote() {
    const n = this._moveNotes || { long: [], refused: [] }, lines = [];
    if (this._unmoved) lines.push("Lists in Home Assistant not moved");
    if (n.long.length) lines.push(`Not moved, more than ${HATCH_STEPS} steps: ${n.long.join(", ")}`);
    for (const [name, why] of n.refused) lines.push(`Not moved: ${name} (${why})`);
    return lines.length ? `<div class="warn sync">${lines.map((l) => `<span>${esc(l)}</span>`).join("")}</div>` : "";
  }
  // Playlists whose item is not on the Hatch under its name any more, and ring items that came from 1.x with more
  // steps than the Hatch holds: named until someone says to forget them.
  _keptNote(kind) {
    const m = this._music || {}, lost = (m.lost || []).filter((l) => l.kind === kind), left = (m.left || []).filter((l) => l.kind === kind), lines = [];
    if (lost.length) lines.push(`Playlist without its item: ${lost.map((l) => l.name).join(", ")}`);
    if (left.length) lines.push(`Only the first ${HATCH_STEPS} steps moved: ${left.map((l) => l.name).join(", ")}`);
    return lines.length ? `<div class="warn sync">${lines.map((l) => `<span>${esc(l)}</span>`).join("")}${this._admin() ? `<button class="ghost" data-act="forgetkept" data-v="${kind}">Forget</button>` : ""}</div>` : "";
  }
  _ringList() {
    const r = this._ring, cur = Number((this._st("sensor", "current_favorite") || {}).state);
    const active = this._st("light", "night_light").state === "on" || this._st("media_player", "speaker").state === "playing";
    if (this._unread) return `<div class="title"><h2>Touch ring</h2></div><div class="empty"><ha-icon icon="mdi:lan-disconnect"></ha-icon><p>Not answering</p></div>`;
    return `
      <div class="title"><h2>Touch ring</h2><button class="round" data-act="addring" aria-label="Add to the touch ring">${I.plus}</button></div>
      ${this._unmovedNote()}${this._keptNote("ring")}
      ${r.items.length ? r.items.map((it, i) => `
        <div class="card ${active && cur === it.i ? "cur" : ""}">
          <span class="num">${i + 1}</span>
          <button class="main" data-act="playring" data-i="${i}" aria-label="Play ${esc(it.name)}">${this._art(it.steps[0])}<span class="txt"><b>${esc(it.name)}</b><small>${this._stepText(it.steps[0])}</small></span></button>
          <button class="iconbtn" data-act="menu" data-v="r${i}" aria-label="More for ${esc(it.name)}" aria-expanded="${this._menu === `r${i}`}">${I.dots}</button>
          ${this._menu === `r${i}` ? `<div class="menu">
            <button data-act="editring" data-i="${i}">${I.pencil}Edit</button>
            ${i > 0 ? `<button data-act="moveup" data-i="${i}">${I.up}Move up</button>` : ""}
            ${i < r.items.length - 1 ? `<button data-act="movedown" data-i="${i}">${I.down}Move down</button>` : ""}
            <button data-act="ringtosched" data-i="${i}">${I.cal}Schedule</button>
            <button class="danger" data-act="delring" data-i="${i}">${I.trash}Remove</button></div>` : ""}
        </div>`).join("") + ``
        : `<div class="empty">${I.ring}<p>Nothing on the touch ring yet.</p><button class="primary" data-act="addring">${I.plus}Add the first one</button>${this._caps().stock ? '<button class="ghost" data-act="stock-go">Bring over from the Hatch app</button>' : ""}</div>`}`;
  }
  _sched() {
    const day = this._day, list = this._scheds.filter((s) => (s.days || []).includes(day));
    return `<div class="title"><h2>Schedule</h2><button class="round" data-act="addsched" aria-label="Add a schedule">${I.plus}</button></div>
      ${(() => { const nx = this._caps().startNext && this._nextSched(); return nx ? `<button class="ghost wide" data-act="startnext">${I.play}Start “${esc(nx.name)}” (${esc(nx.time)}) now</button>` : ""; })()}
      <div class="days week">${DAYS.map(([d, l]) => `<button class="day ${d === day ? "sel" : ""}" data-act="day" data-v="${d}" aria-label="${d}" aria-pressed="${d === day}">${l}${this._scheds.some((s) => (s.days || []).includes(d)) ? "<i></i>" : ""}</button>`).join("")}</div>
      ${this._unmovedNote()}${this._keptNote("sched")}
      ${this._unread ? `<div class="empty"><ha-icon icon="mdi:lan-disconnect"></ha-icon><p>Not answering</p></div>` : ""}
      ${list.length ? list.map((s) => { const on = this._schedOn(s);
        return `<div class="card ${on ? "" : "dim"}"><span class="when">${fmtTime(s.time).replace(" ", "<br>")}</span>
          <button class="main" data-act="editsched" data-v="${esc(s.id)}">${this._art(s.steps[0])}<span class="txt"><b>${esc(s.name)}</b><small>${on ? esc(fmtDur(s.steps) + (s.once && s.once_date ? ` · once, ${dayName(s.once_date)}` : "") + (this._skips(s) ? ` · skips ${dayName(s.skip_date)}` : "")) : "Turned off"}</small></span></button>
          <button class="iconbtn" data-act="menu" data-v="s${esc(s.id)}" aria-label="More for ${esc(s.name)}" aria-expanded="${this._menu === `s${s.id}`}">${I.dots}</button>
          ${this._menu === `s${s.id}` ? `<div class="menu">
            <button data-act="playsched" data-v="${esc(s.id)}">${I.play}Play now</button>
            <button data-act="editsched" data-v="${esc(s.id)}">${I.pencil}Edit</button>
            <button data-act="dupsched" data-v="${esc(s.id)}">${I.copy}Duplicate</button>
            ${on && !s.once ? `<button data-act="skipsched" data-v="${esc(s.id)}">${I.cal}${this._skips(s) ? "Don't skip" : "Skip next time"}</button>` : ""}
            <button data-act="togglesched" data-v="${esc(s.id)}">${I.power}${on ? "Turn off" : "Turn on"}</button>
            <button class="danger" data-act="delsched" data-v="${esc(s.id)}">${I.trash}Delete</button></div>` : ""}
        </div>`; }).join("") : this._unread ? "" : `<div class="empty">${I.cal}<p>Nothing scheduled for ${DAY_NAMES[DAYS.findIndex(([k]) => k === day)] || "this day"}.</p></div>`}
      `;
  }
  /* ----- the editor of a touch ring item or a schedule: the Hatch's own page's file (PAGE-PART editor.js) ----- */
  // Here is only what this app has of its own for it. The editor holds an item as the Hatch has it. The lists on
  // the screen are this app's items (itemFromHatch), so one goes into the editor as the request that would store it
  // (ringSave, schedSave). A step's `mine` is this app's: its playlist (music, shuffle), which is kept in Home
  // Assistant and not on the Hatch, and the name the Hatch gave for a built-in sound this app has no file for (said).
  _editor() { return EDITOR.draw(this._edit, this._ePlace()); }
  _eMine(s) { return s.mine || (s.mine = {}); }
  // A step of the editor as this app's step (to name its sound, to play it, to keep its playlist).
  _eCard(s) {
    const c = stepFromHatch(s, s.timing, this._hatchLib()), mine = s.mine || {};
    if (mine.said && mine.said[0] === s.uri && s.uri) c.sound = mine.said[1];
    if (mine.music) { c.music = mine.music; if (mine.shuffle) c.shuffle = true; }
    return c;
  }
  // An item of this app as the Hatch has it, for EDITOR.open.
  _eFrom(kind, x) {
    const lib = this._hatchLib(), b = kind === "ring" ? ringSave(x, null, lib) : schedSave(x, null, lib);
    const { op, step, ...rest } = b, from = { ...step, ...rest, plan: { ...b.plan, extra: b.plan.extra.map((s) => ({ ...s })) } };
    x.steps.forEach((s, k) => {
      const at = k ? from.plan.extra[k - 1] : from, mine = {};
      if (at.uri && s.sound_uri && s.sound) mine.said = [at.uri, s.sound];
      if (s.music) { mine.music = s.music; if (s.shuffle) mine.shuffle = true; }
      if (Object.keys(mine).length) at.mine = mine;
    });
    return from;
  }
  // tie: what the editor is tied to in the lists on the screen ({ index } of a ring item, { id } of a schedule, and
  // `from`, what it was named when it opened: _conflict finds it again by that).
  _openEdit(kind, from, tie = {}) {
    this._edit = Object.assign(EDITOR.open(kind, null, from, { day: Math.max(0, DAYS.findIndex(([d]) => d === this._day)) }), { index: null, id: null }, tie);
  }
  _ePlace() {
    const es = this._effectSel(), has = es ? ((this._hass.states[es] || {}).attributes || {}).options || [] : [], can = this._caps().music;
    return { a: "data-act", i: I, colors: COLORS, css: cssColor, hue: rgbwToHue, fromHue: hueToRgbw, rainbow: RAINBOW[0], fx: FX, effects: FX_MORE.filter((k) => has.includes(FX[k][0])), clock: !!this._caps().clock,
      sound: (s) => this._sname(this._eCard(s)), plays: (s) => (s.mine && s.mine.music ? s.mine.music.name : ""),
      ring: this._ring.items.map((it, j) => [j, it.name]), item: (j) => (this._ring.items[j] ? this._eFrom("ring", this._ring.items[j]) : null),
      events: !!this._ring.stepEvents,
      // A playlist from Music Assistant, with the step: only Home Assistant can play one.
      more: (s) => {
        const m = s.mine && s.mine.music;
        return can || m ? `<div class="lbl">Playlist</div>
      <div class="pickline"><span class="cur">${m ? this._mthumb(m, "mth") : `<ha-icon icon="mdi:playlist-music-outline"></ha-icon>`}${m ? esc(m.name) : "None"}</span>${can ? `<button class="small" data-act="e-pickmusic">${m ? "Change" : "Choose"}</button>` : ""}</div>
      ${m ? `${can ? `<div class="row shuf"><button class="chip ${s.mine.shuffle ? "sel" : ""}" data-act="e-shuffle" aria-pressed="${!!s.mine.shuffle}"><ha-icon icon="mdi:shuffle-variant"></ha-icon>Shuffle</button></div>` : ""}
      ${!can ? `<p class="hint flat ec">No Music Assistant player for this Hatch</p>` : ""}` : ""}` : "";
      } };
  }
  /* ----- sound browser (Play tab and the editor's "Choose a sound") ----- */
  // The sounds the lists show. Archived near-duplicates are left out, but _entry() still knows them, so a touch ring
  // item or schedule that uses one keeps its name and picture.
  _entries() {
    if (this._libRaw && this._libRev !== CAT_REV) this._setLibrary(this._libRaw);   // the catalogue arrived since
    if (!this._entriesCache || this._entriesFor !== this._library || this._entriesRev !== CAT_REV) {
      this._entriesRev = CAT_REV;
      const basics = BASICS.map((b) => (b.stock ? { key: `stock:${b.stock}`, stock: b.stock } : { key: `hatch-library://${b.file}`, uri: `hatch-library://${b.file}` }))
        .map((x, i) => ({ ...x, name: BASICS[i].name, icon: BASICS[i].icon, kind: 0, sec: 0, who: "", art: x.stock ? STOCK_FILE[x.stock] : BASICS[i].file.split("/").pop() }));
      const classics = CLASSICS.map(([name, opt]) => ({ key: `stock:${opt}`, stock: opt, name, icon: SOUND_ICON[opt], kind: 1, sec: 0, who: "", art: STOCK_FILE[opt] }));
      const base = (this._config && this._config.stream_base) || STREAM_BASE;
      const streams = STREAMS.map(([f, name, sec, kind, who]) => ({ key: base + f, uri: base + f, name, sec, kind, who, stream: true, art: f }));
      const taken = new Set(basics.map((b) => b.key));
      const byName = (x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" });
      const all = basics.concat(classics.concat((this._library || []).filter((x) => !taken.has(x.key)), streams).sort(byName));
      const keyOf = (id) => (id.startsWith("stock:") ? id : id.startsWith("/") ? `hatch-library://${id}` : base + id);
      const map = new Map(all.map((x) => [x.key, x]));
      const { gone, rows } = soundArchive(map, keyOf);
      this._entryMap = map;
      this._archived = rows;
      this._entriesCache = all.filter((x) => !gone.has(x.key));
      this._entriesFor = this._library;
    }
    return this._entriesCache;
  }
  _libFilter(pk) {
    return filterSounds(this._entries(), pk.kind, pk.q, this._stars);
  }
  _playingKey() {
    const m = this._st("media_player", "speaker"), s = this._st("select", "stock_sound");
    if (!m || (m.state !== "playing" && m.state !== "paused")) return "";
    if (this._maPlayer()) return ""; // Music Assistant is playing: none of the listed sounds is
    return this._nowUri || stockKeyOf(s);
  }
  // The markup of a list of sounds (hundreds of rows), kept until something it shows changes.
  _pickList(pk, mode) {
    this._entries();
    const key = JSON.stringify([pk.kind, pk.q, pk.preview?.hatch, pk.preview?.speakerKey, pk.preview?.job?.key, pk.preview?.job?.loading, this._playingKey(), this._starsRev || 0, this._recUp || 0, this._rec ? this._rec.sec : -1, this._canRecord(), this._canAddRecording(), this._canManageRecordings(), this._menu, this._dev, this._site || ""]);
    const kept = (this._listCache || (this._listCache = {}))[mode];
    if (kept && kept.key === key && kept.entries === this._entriesCache) return kept.html;
    const html = this._pickListHtml(pk, mode);
    this._listCache[mode] = { key, entries: this._entriesCache, html };
    return html;
  }
  _pickListHtml(pk, mode) {
    const list = this._libFilter(pk), q = pk.q.trim(), playing = this._playingKey();
    // My recordings: adding one from here where that can be done, and the way to the Hatch's own page, where one is
    // added, renamed and deleted.
    const mine = !q && pk.kind === REC_KIND, up = this._recUp, rec = this._rec && this._rec.sec != null ? this._rec : null;
    const head = !mine ? "" : `${rec ? `<div class="uprow"><span>Recording</span><span class="val">${recClock(rec.sec)}</span><button class="small" data-act="recstop">Stop</button></div>` : up ? `<div class="uprow"><span>${esc(up.name)}</span>${up.converting ? `<span>Converting…</span>` : up.pct == null ? `<span class="spin"></span>` : `<progress max="100" value="${up.pct}"></progress><span class="val">${up.pct}%</span>`}<button class="small" data-act="reccancel" ${up.cancel ? "disabled" : ""}>Cancel</button></div>`
        : this._canAddRecording() ? `<button class="primary addrec" data-act="addrec">${I.plus}Add a recording</button>${this._canRecord() ? `<button class="ghost addrec" data-act="rec">${I.mic}Record</button>` : ""}` : ""}
      ${this._site || (this._canAddRecording() && this._canManageRecordings()) ? "" : `<a class="ghost addrec" href="http://${esc(this._dev.replace(/_/g, "-"))}.local/" target="_blank" rel="noopener">${this._canAddRecording() ? "The Hatch's page" : "Add on the Hatch's page"}</a>`}`;
    if (!list.length) return `${head}${mine && (up || rec) ? "" : `<p class="hint">${q ? "Nothing matches that search." : "Nothing here yet."}</p>`}`;
    if (mode === "play" && !q && String(pk.kind) === "0")
      return renderTiles(list, playing, (x) => (hasArt(x.art) ? artImg(x.art, "pic in") : ""));
    return head + soundRows(list, { action: "data-act", choose: mode === "choose", query: q, kind: pk.kind,
      stars: this._stars, mark: playing, playing, preview: pk.preview, recordingMenu: mode === "play" && this._canManageRecordings(), menu: this._menu,
      picture: (x) => hasArt(x.art) ? artImg(x.art, "pic in") : "" });
  }
  _browser(pk, mode) {
    const all = this._entries(), q = pk.q.trim();
    if (pk.kind === "star" && !this._stars.size) pk.kind = 0;
    const chips = [];
    if (this._stars.size) chips.push(["star", `${I_STAR}Starred`]);
    KINDS.forEach((k, i) => { if (all.some((x) => x.kind === i) || (i === REC_KIND && this._recOk === this._dev)) chips.push([String(i), k]); });
    return `
      <input class="search" type="text" data-k="pickq" value="${esc(pk.q)}" placeholder="Search ${all.length} sounds" aria-label="Search sounds">
      <div class="kinds fit" style="--kf:${this._kf || 13.5}px">${chips.map(([v, l]) => `<button class="chip ${!q && String(pk.kind) === v ? "sel" : ""}" data-act="kind" data-v="${v}" aria-pressed="${!q && String(pk.kind) === v}"${v === String(REC_KIND) ? ` aria-label="${l}" title="${l}">${I.mic}` : `>${l}`}</button>`).join("")}</div>
      ${this._library || this._wantScan === this._dev ? "" : this._scanning ? `<p class="hint flat scan"><span class="spin"></span>Reading this Hatch's sound list…</p>`
        : `<div class="notice"><span>This Hatch has hundreds more sounds on its card. Reading the list takes a few seconds and only needs doing once.</span><button class="primary" data-act="scan">Read the sound list</button></div>`}
      <div id="picklist">${this._pickList(pk, mode)}</div>`;
  }
  _pickScreen() {
    if (this._pick.music) return this._musicScreen();
    if (!this._pick.preview) {
      const p = this._dev, speaker = this._st("media_player", "speaker");
      const read = async (ask) => {
        const res = await this._hatchCall("hatch_request", { body: JSON.stringify(ask) }, p);
        return JSON.parse(res.body);
      };
      this._preview = this._pick.preview = new SoundPreview(speaker?.attributes?.is_volume_muted ? 0 : this._volNow(),
        read, () => { this._rev++; this._update(); }, (msg) => this._say(msg));
    }
    const st = this._edit.steps[this._pick.step];
    return `<button class="nonebtn ${st.uri ? "" : "sel"}" data-act="picknone">${I.mute}No sound</button>
      ${this._preview.controls("data-act")}${this._browser(this._pick, "choose")}`;
  }
  _play() {
    const l = this._st("light", "night_light"), m = this._st("media_player", "speaker");
    const on = l.state === "on", bright = on && l.attributes.brightness ? Math.round(l.attributes.brightness / 2.55) : 30;
    const cur = JSON.stringify(l.attributes.rgbw_color), fx = on ? this._effectNow() : "", own = !fx || OWN_FX.includes(fx);
    // The clock is as bright as the light (the Hatch's switch for that is on, and nothing that is playing holds it at
    // a level of its own), or has a slider of its own.
    const clock = this._st("light", "clock_display"), followId = this._devEntity("switch", "clock_follows_light");
    const cb = clock && clock.attributes.brightness ? Math.round(clock.attributes.brightness / 2.55) : 25, held = this._clockHeld();
    const clockAuto = !!followId && (this._hass.states[followId] || {}).state === "on" && !held, showId = this._devEntity("switch", "show_clock");
    const strengthId = this._devEntity("number", "pulse_strength"), strength = strengthId ? Math.round(Number(this._hass.states[strengthId] && this._hass.states[strengthId].state) || 0) : 0;
    const side = ["sound", "light", "ring"].includes(this._lib) ? this._lib : "sound";
    return `${this._nowBar()}
      <div class="seg" role="tablist">${[["sound", "Sound"], ["light", "Light"], ["ring", "Touch ring"]].map(([v, n]) => `<button class="${side === v ? "on" : ""}" role="tab" aria-selected="${side === v}" data-act="lib" data-v="${v}">${n}</button>`).join("")}</div>
      ${side === "ring" ? this._ringList() : side === "sound" ? `${this._volRow()}
        ${this._browser(this._pickPlay, "play")}` : `
        ${(([colors, effects]) => `<h3 class="sec">Color</h3>
        <section>${colors}
        <div class="row last">${I.sun}<input type="range" min="1" max="100" value="${bright}" data-k="bright" data-label="lb" aria-label="Brightness"><span id="lb" class="val">${bright}%</span></div></section>
        ${effects ? `<h3 class="sec">Effect</h3>
        <section>${effects}
        ${fx === "sound" && strengthId ? `<div class="lbl sub">How much the light moves</div><div class="row last ends"><span>Less</span><input type="range" min="0" max="100" step="5" value="${strength}" data-k="pulse" aria-label="How much the light moves with the sound"><span>More</span></div>` : ""}</section>` : ""}`)(
          this._colorPicker({ parts: true, off: "lightoff", lit: on, cur, plain: on && own, fx, rgbw: l.attributes.rgbw_color, color: "color", rainbow: "rainbow", effect: "fx",
            hue: own ? `<input class="hue" type="range" min="0" max="359" value="${rgbwToHue(l.attributes.rgbw_color)}" style="--h:hsl(${rgbwToHue(l.attributes.rgbw_color)} 100% 55%)" data-k="hue" aria-label="Any color">` : "" }))}
        ${followId && clock && clock.state === "on" ? `<h3 class="sec">Clock</h3>
        <section>${showId && this._hass.states[showId] ? this._switch("Show the time", showId, this._hass.states[showId].state === "on") : ""}
          ${this._clockLevel("clockauto", !clockAuto, `Brightness${held ? " · Held by what is playing" : ""}`)}
          ${clockAuto ? "" : `<div class="row last">${I.clock}<input type="range" min="1" max="100" value="${cb}" data-k="clockbright" data-label="lcl" aria-label="Clock brightness"><span id="lcl" class="val">${cb}%</span></div>`}</section>` : ""}`}`;
  }
  // The colors to pick from, drawn in one place for every screen that offers them. o: big (the Play screen's large
  // dots); cur (the chosen color, as JSON) and plain (a plain color can be the chosen one: the light is on with no
  // effect of its own colors); fx (the chosen effect); rgbw (the color the effects' own dots are drawn in); i (the
  // step, in an editor); off, color, rainbow, effect: the data-act of each kind of dot, left out where it is not offered.
  _colorPicker(o) {
    const at = o.i == null ? "" : ` data-i="${o.i}"`, val = (v) => (v == null ? "" : ` data-v="${esc(v)}"`);
    const dot = (act, v, name, on, style) => (o.big
      ? `<button class="cbtn" data-act="${act}"${val(v)} title="${name}" aria-label="${name}" aria-pressed="${on}"><span class="big ${on ? "sel" : ""}" style="${style}"></span></button>`
      : `<button class="sw ${on ? "sel" : ""}" title="${name}" aria-label="${name}" style="${style}" data-act="${act}"${at}${val(v)}></button>`);
    // The effects this Hatch's light has (a firmware from before some of them does not list them).
    const es = o.effect && this._effectSel(), has = es ? ((this._hass.states[es] || {}).attributes || {}).options || [] : [];
    const chip = (act, k, on) => `<button class="fxt ${on ? "sel" : ""}" data-act="${act}"${at}${k === "rainbow" ? "" : val(k)} aria-pressed="${on}"><i style="${fxCss(k, o.rgbw, true)}"></i><span>${FX[k][0]}</span></button>`;
    const effects = `${o.rainbow ? chip(o.rainbow, "rainbow", o.fx === "rainbow") : ""}${es ? FX_MORE.filter((k) => has.includes(FX[k][0])).map((k) => chip(o.effect, k, o.fx === k)).join("") : ""}`;
    const colors = `<div class="${o.big ? "colors" : "swatches"}">${o.off ? `<button class="sw off ${o.lit ? "" : "sel"}" data-act="${o.off}"${at} aria-label="Light off" title="Off">${I.bulboff}</button>` : ""}${
      COLORS.map(([name, c]) => dot(o.color, JSON.stringify(c), name, !!o.plain && JSON.stringify(c) === o.cur, `--c:${cssColor(c)}`)).join("")}</div>${o.hue || ""}`;
    // In two parts for a screen that gives each a card of its own; otherwise one after the other, under a label each.
    if (o.parts) return [colors, effects ? `<div class="fxs">${effects}</div>` : ""];
    return `${effects ? '<div class="lbl">Color</div>' : ""}${colors}${effects ? `<div class="lbl">Effect</div><div class="fxs">${effects}</div>` : ""}`;
  }
  // The clock's brightness: the light's, or its own. `own`: it has a level of its own (the slider is the caller's).
  _clockLevel(act, own, label, i) {
    const at = i == null ? "" : ` data-i="${i}"`;
    return `<div class="lbl sub">${label}</div><div class="seg mini" role="group" aria-label="Clock brightness"><button class="${own ? "" : "on"}" data-act="${act}" data-v="1"${at} aria-pressed="${!own}">Same as the light</button><button class="${own ? "on" : ""}" data-act="${act}" data-v="0"${at} aria-pressed="${!!own}">Its own</button></div>`;
  }
  _switch(label, entity, on, o = {}) {
    return `<div class="line"><span class="two">${label}${o.small ? `<small>${o.small}</small>` : ""}</span><button class="sw-t ${on ? "on" : ""}" role="switch" aria-checked="${on}" aria-label="${o.aria || label}" data-act="${o.act || "toggle"}" data-v="${esc(entity)}"><i></i></button></div>`;
  }
  _more(names) {
    const g = (d, s) => (this._st(d, s) || {}).state, d = this._info();
    const up = Number(g("sensor", "uptime")), clock = this._st("light", "clock_display"), showClock = this._is("switch", "show_clock");
    // A firmware with this switch keeps the clock as bright as the night light while it is on, and its favourites
    // do not change the clock's light.
    const followId = this._devEntity("switch", "clock_follows_light"), follow = !!followId && (this._hass.states[followId] || {}).state === "on";
    const cb = clock.attributes.brightness ? Math.round(clock.attributes.brightness / 2.55) : 50, txt = g("text", "display_text");
    this._entries(); const arch = this._archived || [];
    const capId = this._devEntity("number", "loudest_volume"), cap = capId ? Math.round(Number(this._hass.states[capId].state) || 100) : 100;
    const shakeId = this._devEntity("select", "shake"), shake = shakeId ? this._hass.states[shakeId] : null;
    // Whether the wake-up alarms are on, where the Hatch tells it (its answer to "controls", asked for here as the
    // Buttons screens ask for it).
    if (!names && this._ring) this._ctlDue();
    const ctl = this._ctlNow(), alarms = ctl && ctl.local_controls && ctl.local_controls.alarms_enabled != null ? !!ctl.local_controls.alarms_enabled : null;
    // The firmware line, worded as the Hatch's own page words it.
    const fwLine = (u) => { const a = u.attributes || {}, cur = a.installed_version || "", last = a.latest_version || "";
      return `${cur}${a.in_progress ? " · installing" : u.state === "on" ? ` · ${last} is ready` : last && cur && last !== cur ? ` · ${last} is older` : " · up to date"}`; };
    const why = g("sensor", "restart_reason"), free = Number(g("sensor", "memory_free"));
    const others = this._devices().filter((x) => x.p !== this._dev && (x.site || null) === (this._site || null) && this._caps(x.p).items);   // see _copyFrom
    const fwId = this._devEntity("update", "firmware"), fw = fwId && this._hass.states[fwId] && this._hass.states[fwId].state !== "unavailable" ? this._hass.states[fwId] : null;
    const up24 = this._devEntity("switch", "24_hour_clock"), st24 = up24 && this._hass.states[up24] && this._hass.states[up24].state !== "unavailable" ? this._hass.states[up24] : null;
    const upTxt = up > 0 ? `${up >= 86400 ? `${Math.floor(up / 86400)} d ` : ""}${Math.floor((up % 86400) / 3600)} h ${Math.floor((up % 3600) / 60)} min` : "n/a";
    // What the Hatch reports as wrong, in the page's words, and how often it has started.
    const flag = (k) => { const e = this._devEntity("binary_sensor", k); return !!e && (this._hass.states[e] || {}).state === "on"; };
    const bad = [flag("card_problem") && "The card with the sounds isn't working: sounds from it won't play.", flag("amplifier_problem") && "The speaker's amplifier didn't switch on: sound may be silent.",
      flag("sound_task_stuck") && "The sound player is stuck: new sounds are refused until a restart."].filter(Boolean);
    const starts = (() => { const e = this._devEntity("sensor", "start_count"); return e ? Math.round(Number((this._hass.states[e] || {}).state)) || 0 : 0; })();
    // Each group: its name, its picture, what it is set to now, and what its own screen holds.
    const groups = [
      ["clock", "Clock", "mdi:clock-outline", [st24 ? (st24.state === "on" ? "24-hour" : "12-hour") : "", clock.state === "on" ? "On" : "Off"].filter(Boolean).join(" · "), () => `      <section>
        ${this._switch("Show the time", this._id("switch", "show_clock"), showClock, { aria: "Show the clock" })}
        ${showClock ? "" : `<label class="field">Text instead of the time<input type="text" maxlength="128" data-k="text" value="${esc(txt === "unknown" ? "" : txt)}" placeholder="e.g. SLEEP"></label>`}
        ${st24 ? this._switch("24-hour", up24, st24.state === "on", { aria: "24-hour time" }) : ""}
        ${this._switch("Display on", this._id("light", "clock_display"), clock.state === "on")}
        <div class="line"><input id="msg" type="text" maxlength="64" placeholder="Scroll a message once" aria-label="Message to scroll once"><button class="small" data-act="sendtext">Send</button></div>
        ${ctl && ctl.local_controls.clock ? `<div class="line"><span class="two">When it shows<small>${BUTTONS.CLOCK[ctl.local_controls.clock.mode] || ""}</small></span><button class="small" data-act="set" data-v="clockrule">Change</button></div>` : ""}
        ${ctl ? zoneFields(ctl.time, st24 ? st24.state === "on" : ctl.local_controls.clock_24h, true, "data-act") : ""}
      </section>`],
      // The lock as the Hatch says it (its own rule can hold it), else as Home Assistant's switch has it.
      ["lock", BUTTONS.TITLES.lock[0], "mdi:lock-outline", this._locked() ? "Locked" : "Unlocked", () => this._bScreen("lock")],
      // The screens under Buttons (the sixth part names the group they go back to; they are not in the list). All
      // four are the Hatch's own page's (PAGE-PART buttons.js).
      ...["clockrule", "program", "lockrule", "night"].map((k) => [k, BUTTONS.TITLES[k][0], "", "", () => this._bScreen(k), BUTTONS.TITLES[k][1]]),
      ["sound", "Sound", "mdi:volume-high", capId ? `Loudest ${cap}%${alarms === false ? " · alarms paused" : ""}` : this._library ? `${this._library.length} sounds` : "", () => `      <section>
        ${capId ? `<div class="lbl">Loudest volume</div>
        <div class="row">${I.vol}<input type="range" min="10" max="100" step="5" value="${cap}" data-k="volcap" data-label="lcap" aria-label="Loudest volume"><span id="lcap" class="val">${cap}%</span></div>
        ` : ""}
        ${alarms == null ? "" : this._switch("Wake-up alarms", "", alarms, { small: alarms ? "On" : "Paused", act: "alarms" })}
        ${(() => { const e = this._devEntity("switch", "spoken_messages"), st = e && this._hass.states[e]; return st && st.state !== "unavailable" ? this._switch("Spoken messages", e, st.state === "on", { small: st.state === "on" ? "On" : "Off" }) : ""; })()}
        <div class="line"><span class="two">Sounds on the card<small>${this._library ? `${this._library.length} read` : "Not read yet"}</small></span><button class="small" data-act="scan">${this._scanning ? "Reading…" : "Refresh"}</button></div>
        ${this._caps().stock ? this._stockLines() : ""}
        ${this._switch("Loop sounds", this._id("switch", "loop_sound"), this._is("switch", "loop_sound"))}
        ${archiveLine(arch, this._showArch, "data-act", esc)}
        ${shakeId ? `<label class="field">Shaking the Hatch<select data-k="shake">${(shake.attributes.options || []).map((o) => `<option value="${esc(o)}" ${o === shake.state ? "selected" : ""}>${esc(o === "Off" ? "Does nothing" : o)}</option>`).join("")}</select></label>
        ` : ""}
      </section>`],
      fw ? ["updates", "Updates", "mdi:tray-arrow-down", fwLine(fw), () => {
        const up = fwId, au = this._devEntity("switch", "automatic_updates"), ea = this._devEntity("switch", "early_updates"), tr = this._devEntity("sensor", "firmware_trial"), u = fw;
        const a = u.attributes || {}, busy = a.in_progress;
        return `      <section>
        <div class="line"><span class="two">Firmware<small>${esc(fwLine(u))}${tr && this._hass.states[tr] && !/^(proven|unknown|unavailable)$/.test(this._hass.states[tr].state) ? `<br>${esc(this._hass.states[tr].state)}` : ""}</small></span>${busy ? `<span class="val">${a.update_percentage != null ? Math.round(a.update_percentage) + "%" : "…"}</span>` : u.state === "on" ? `<button class="small on" data-act="fwupdate">Update</button>` : /is older$/.test(fwLine(u)) && this._caps().items ? `<button class="small" data-act="fwolder">Install this older version</button>` : `<button class="small" data-act="fwcheck">Check</button>`}</div>
        ${au && this._hass.states[au] ? this._switch("Update automatically", au, this._hass.states[au].state === "on", { small: "2 AM" }) : ""}
        ${ea && this._hass.states[ea] ? this._switch("New versions early", ea, this._hass.states[ea].state === "on") : ""}
        ${(() => { const ad = this._devEntity("text", "update_address"), st = ad && this._hass.states[ad]; return st && st.state !== "unavailable" ? `<label class="field">Update address<input type="url" maxlength="200" data-k="fwaddress" value="${esc(st.state === "unknown" ? "" : st.state)}" placeholder="Built in" autocomplete="off" autocapitalize="off" spellcheck="false"></label>` : ""; })()}
      </section>`; }] : null,
      others.length ? ["copy", "Copy from another Hatch", "mdi:content-copy", "", () => `      <section>
        <label class="field">Touch ring, schedules and settings of<select data-k="copysrc"><option value="">Choose…</option>${others.map((x) => `<option value="${esc(x.p)}" ${this._copySrc === x.p ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
        <button class="ghost" data-act="copyfrom" ${this._copySrc ? "" : "disabled"}><ha-icon icon="mdi:content-copy"></ha-icon>Copy to this Hatch…</button>
        <p class="hint">This Hatch's touch ring and schedules are replaced.</p>
      </section>`] : null,
      ["about", "About", "mdi:information-outline", bad.length ? `${bad.length} ${bad.length === 1 ? "problem" : "problems"}` : (() => { const pw = this._power(d.p); return pw ? pw.text : "Plugged in"; })(), () => `      <section>
        ${bad.length ? bad.map((b) => `<div class="warn bad">${esc(b)}</div>`).join("") : '<p class="hint flat">No problems reported.</p>'}
        <dl class="kv">${why && why !== "unknown" && why !== "unavailable" ? `<dt>Last start</dt><dd>${esc(why)}</dd>` : ""}${starts > 0 ? `<dt>Times started</dt><dd>${starts}</dd>` : ""}</dl>
        <dl class="kv">${(() => { const pw = this._power(d.p); return pw ? `<dt>Power</dt><dd>${esc(pw.text)}</dd>${(() => {
            const ch = this._devEntity("binary_sensor", "charger_reports_charging"), cs = ch && this._hass.states[ch];
            if (!cs || cs.state === "unavailable" || pw.kind === "battery" || pw.n >= 100) return "";
            const text = cs.state !== "on" ? "Not charging" : fullMin(pw.n) > 0 ? `Full in about ${fmtAbout(fullMin(pw.n))}` : "";
            return text ? `
          <dt>Charging</dt><dd>${text}</dd>` : ""; })()}` : `<dt>Power</dt><dd>Plugged in</dd>`; })()}
          <dt>Running for</dt><dd>${upTxt}</dd>
          <dt>Firmware</dt><dd>${esc(d.sw || "ESPHome")}</dd>
          ${this._power(d.p) ? `<dt>Power fault</dt><dd>${g("binary_sensor", "power_owner_fault") === "on" ? "FAULT" : "None"}</dd>` : ""}
          <dt>Wi-Fi signal</dt><dd>${Math.round(Number(g("sensor", "wi_fi_signal"))) || "n/a"} dBm</dd>
          ${(() => { const id = this._devEntity("sensor", "ip_address"), ip = id ? String(this._hass.states[id].state) : "";
            return /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? `<dt>Address</dt><dd><a href="http://${ip}/" target="_blank" rel="noopener">${ip}</a></dd>` : ""; })()}
          ${free > 0 ? `<dt>Memory free</dt><dd>${Math.round(free / 1024)} kB</dd>` : ""}</dl>

        ${(() => { const tm = this._devEntity("switch", "travel_mode"), st = tm && this._hass.states[tm]; return st && st.state !== "unavailable" && this._power(this._dev) ? this._switch("Travel mode", tm, st.state === "on") : ""; })()}
        <button class="ghost" data-act="reload"><ha-icon icon="mdi:refresh"></ha-icon>Reload from Home Assistant</button>
        ${chrome.active(this) && this._hass.user && this._hass.user.is_admin ? `<button class="ghost" data-act="ha-edit"><ha-icon icon="mdi:pencil"></ha-icon>Edit this dashboard</button>` : ""}
      </section>`],
      ["recent", "Recent", "mdi:format-list-bulleted", "", () => this._recentScreen()],
    ].filter(Boolean);
    if (names) return groups.map(([k, n, , , , under]) => [k, n, under || ""]);
    const open = groups.find(([k]) => k === this._set);
    if (open) return `${open[4]()}`;
    const navRow = ([k, n, icon, now]) => `<button class="navrow" data-act="set" data-v="${k}"><span class="ni">${SET_ICON[k] || `<ha-icon icon="${icon}"></ha-icon>`}</span><span class="two">${n}${now ? `<small>${esc(now)}</small>` : ""}</span>${I.go}</button>`;
    const copy = groups.find(([k]) => k === "copy");
    return `<div class="title"><h2>Settings</h2></div>
      <section class="navs"><button class="navrow name" data-act="rename" title="Rename"><span class="ni">${I.pencil}</span><span>Name</span><span class="field">${esc(d.name)}</span></button>
        ${groups.filter((g) => !g[5] && g !== copy).map(navRow).join("")}</section>
      <section><div class="line"><span class="two">Restart the Hatch</span><button class="small" data-act="restart">Restart</button></div></section>
      ${copy ? `<section class="navs">${navRow(copy)}</section>` : ""}
      <p class="hint">Hatch app ${VERSION}.</p>`;
  }
  // The group of Settings that is open, if this Hatch has it: its key and its name.
  _setOpen() {
    if (!this._dev || this._tab !== "more" || !this._set || this._edit || this._pick || !this._ring || !this._caps().items) return null;
    return this._more(true).find(([k]) => k === this._set) || null;
  }
}

/* ===== LEGACY-MOVE-BEGIN ============================================================================================
 * The one-time move from 1.x, which kept a Hatch's lists in Home Assistant: the ring's items in the variables of
 * automation <dev>_touch_ring (hatch_meta.items), and one automation <dev>_sched_<digits> for each schedule
 * (hatch_meta: name, time, days, steps ...). When an administrator opens such a Hatch, what is there is stored on
 * the Hatch as requests, which light and play nothing, and those automations are taken away.
 *
 * REMOVE AFTER 2.2: this whole block, and the lines marked LEGACY-MOVE in the class above (the call in
 * _loadData(), _unmovedNote() and where it is drawn, and the two places that read `_unmoved`). Nothing else uses
 * anything defined here.
 * ================================================================================================================== */
// hatch_meta.pv: the stored colors are the current palette's. hatch_meta.bs: brightness is on the original's scale.
const LEGACY_PALETTE = 2, LEGACY_SCALE = 1, LEGACY_SLOTS = 10;
// The numbers the first versions stored for each named color (Hatch's public color list, which is not what
// Hatch's app sends a Rest+). A stored color that is one of these is that named color.
const LEGACY_COLORS = { White: [0, 0, 0, 255], Red: [255, 0, 0, 0], Orange: [238, 170, 0, 85], Yellow: [255, 247, 80, 85], Green: [0, 255, 0, 85], Sky: [136, 204, 255, 85],
  Blue: [0, 0, 255, 0], Purple: [200, 24, 255, 0], Pink: [221, 52, 136, 17] };
const legacyColor = (c) => {
  const hit = Object.keys(LEGACY_COLORS).find((n) => toEsp(LEGACY_COLORS[n]).every((v, i) => Math.abs(v - (Number(c[i]) || 0)) <= 3));
  if (!hit) return c;
  const now = COLORS.find(([n]) => n === hit)[1];
  return now.every((v, i) => v === (Number(c[i]) || 0)) ? c : [...now];
};
// Brightness stored before the firmware had the original's curve is on the scale the firmware had at first (a
// channel's light = brightness^2.8). This gives the brightness with the same light on the original's scale (light =
// floor + (1 - floor) x brightness^2, the floor being the original's for the color's brightest channel), in whole
// percent, as the firmware converted its own slots.
const legacyBrightness = (pct, rgbw) => {
  const old = Math.min(1, Math.max(0, (Number(pct) || 0) / 100));
  if (!(old > 0)) return 0;
  const c = (Array.isArray(rgbw) ? rgbw : [255, 0, 0, 0]).map((v) => Number(v) || 0);
  let top = 0;
  for (let i = 1; i < 4; i++) if (c[i] > c[top]) top = i;
  const f = [[333, 273, 405, 355], [203, 238, 405, 355], [203, 203, 405, 355]][c[2] > 0 ? 0 : c[0] > 0 ? 1 : 2][top] / 65535, light = Math.pow(old, 2.8);
  return Math.min(100, Math.max(1, Math.round(100 * (light > f ? Math.sqrt((light - f) / (1 - f)) : 0))));
};
// Steps as they are stored now. `marks`: the pv and bs kept with them; `scale`: this Hatch has the original's curve.
const legacySteps = (steps, marks, scale) => {
  for (const s of steps) {
    if (marks.pv !== LEGACY_PALETTE && Array.isArray(s.rgbw)) s.rgbw = legacyColor(s.rgbw);
    if (scale && marks.bs !== LEGACY_SCALE && typeof s.brightness === "number") s.brightness = legacyBrightness(s.brightness, s.rgbw);
  }
};
// The schedules' automations of Hatch `prefix`, by their ids: the app's own only (a number after "_sched_").
const legacySchedIds = (prefix, ids) => ids.filter((id) => /^sched_\d+$/.test(String(id).slice(prefix.length + 1)) && appConfigId(prefix, "automation", id));
// Whether Home Assistant still has those, or a touch-ring automation that is not the playlists' one. `autos`: [{ id, name }].
const legacyKept = (prefix, autos) => legacySchedIds(prefix, autos.map((a) => String(a.id))).length > 0
  || autos.some((a) => String(a.id) === `${prefix}_touch_ring` && !/: playlists$/.test(String(a.name || "")));
// Returns undefined when Home Assistant has nothing of the kind for Hatch `p`; the playlists of what was moved
// ({ ring, sched, ... }, as _saveMusic keeps them); or null when nothing could be done now and it is all still in
// Home Assistant: the user is no administrator, or something could not be read or stored (said in a message).
// Only automations with the app's own ids for this Hatch are read, written or removed.
//
// It can stop anywhere and be run again. What it has done is written down as it goes, in the automations it works
// from, and nothing is taken away before what it held is on the Hatch:
//  - the ring: after every item, the count of what is done goes into the old touch-ring automation
//    (hatch_meta.moved), which from the first of those writes is nothing but that record (no triggers: the Hatch
//    runs its ring itself now). A ring that is marked moved is never written to the Hatch again.
//  - a schedule: its automation is removed once the Hatch has it. One that needs a new entry first gets the entries
//    the Hatch had before (hatch_meta.move.before) into its automation, so that a run that stopped between the two
//    finds the entry it made instead of making another.
//  - the playlists found on the way are in that record after each step, and at the end the record becomes the
//    playlists' own automation (or is removed when it would keep nothing).
// What cannot go to the Hatch stays, is named on the screen (`_moveNotes`), and holds nothing else up: a schedule
// of more steps than the Hatch holds stays in Home Assistant as it is, and so does one the Hatch refuses; a ring
// item of more steps goes with its first HATCH_STEPS, and all its steps are kept beside the playlists (`left`).
HatchApp.prototype._legacyMove = async function (p) {
  const autos = [...this._autoIds()].map(([id, ent]) => ({ id, ent, name: (this._hass.states[ent].attributes || {}).friendly_name }));
  this._moveNotes = null;
  if (!legacyKept(p, autos)) return undefined;
  if (!this._admin()) return null;
  try { return await this._legacyMoveNow(p, autos); }
  catch (err) { if (p === this._dev) this._say(`Couldn't move the lists to the Hatch: ${err.message || err}`); return null; }
};
HatchApp.prototype._legacyMoveNow = async function (p, autos) {
  const api = (path) => this._hass.callApi("GET", path), lib = this._hatchLib(), now = this._now(), scale = this._stockScale(), ringId = `${p}_touch_ring`, ringPath = `config/automation/config/${ringId}`;
  const ringCfg = this._autoEntity(ringId) ? await api(ringPath).catch(() => null) : null;
  if (this._autoEntity(ringId) && !ringCfg) return null;
  const meta = (ringCfg && ringCfg.variables && ringCfg.variables.hatch_meta) || {}, oldRing = ringCfg && meta.hatch !== 1 ? meta : null, done = (oldRing && oldRing.moved) || {};
  const all = oldRing && Array.isArray(oldRing.items) ? oldRing.items.filter((it) => it && Array.isArray(it.steps) && it.steps.length) : [];
  const ids = legacySchedIds(p, autos.map((a) => String(a.id))).sort();
  const read = await Promise.all(ids.map((id) => api(`config/automation/config/${id}`).then((cfg) => ({ id, cfg, on: this._hass.states[this._autoEntity(id)].state === "on", ...((cfg.variables && cfg.variables.hatch_meta) || {}) })).catch(() => null)));
  if (read.some((x) => !x)) return null;
  const scheds = read.filter((x) => Array.isArray(x.steps) && x.steps.length), notes = { long: [], refused: [] };
  const from = meta.hatch === 1 ? meta.music : done.music, music = { ring: { ...((from && from.ring) || {}) }, sched: { ...((from && from.sched) || {}) }, lost: ((from && from.lost) || []).slice(), left: ((from && from.left) || []).slice() };
  const keep = (kind, at, x) => { const m = musicOf(x); if (m && at != null) music[kind][at] = m; };
  // The record of the move, where the old touch-ring automation was; without one, the playlists as their own
  // automation keeps them (written only when there is something to keep).
  const holder = (hatch_meta, alias) => ({ alias, mode: "single", description: "Kept by the Hatch app.", variables: { hatch_meta }, triggers: [], conditions: [], actions: [] });
  const record = (moved) => (oldRing
    ? this._hass.callApi("POST", ringPath, holder({ ...oldRing, moved: { ...moved, music } }, `${this._info().name}: moving to the Hatch`))
    : this._hass.callApi("POST", ringPath, ringCfg ? { ...ringCfg, variables: { ...ringCfg.variables, hatch_meta: { ...meta, music } } } : holder({ hatch: 1, music }, `${this._info().name}: playlists`)));
  let lists = await this._hatchLists(p);
  this._basedOn(p, lists.rev);
  // The ring: the slots the app had stored are its own (replaced by what its list says, and taken away where its
  // list is shorter); an item it had never stored goes to the end, unless one of that name is there already.
  let ringErr = null;
  if (oldRing && !done.ring) try {
    const stored = Math.max(0, Math.min(LEGACY_SLOTS, Number(oldRing.on_device) || 0)), at = { a: Number(done.a) || 0, trimmed: !!done.trimmed, c: Number(done.c) || 0 };
    const items = all.map((it) => {
      if (it.steps.length <= HATCH_STEPS) return it;
      if (!music.left.some((l) => l.kind === "ring" && l.name === String(it.name))) music.left.push({ kind: "ring", name: String(it.name), steps: clone(it.steps) });
      return { ...it, steps: it.steps.slice(0, HATCH_STEPS) };
    });
    for (const it of items) legacySteps(it.steps, oldRing, scale);
    let n = lists.ring.length;
    for (let i = at.a; i < Math.min(stored, items.length); i++) {
      const it = items[i];
      if (!it.adopted) {   // (one taken over from the Hatch as it is: its name and length there stay)
        if (i > n) throw new Error("the Hatch's touch ring is shorter than expected");
        await this._hatchDo(ringSave(it, i < n ? i : null, lib), p);
        if (i === n) n++;
      }
      keep("ring", i, it); at.a = i + 1;
      await record(at);
    }
    at.a = Math.min(stored, items.length);
    if (!at.trimmed) {
      if (items.length) for (let k = Math.min(stored, n) - 1; k >= items.length; k--) { await this._hatchDo({ op: "ring_delete", i: k }, p); n--; }
      at.trimmed = true;
      await record(at);
    }
    for (let i = Math.max(stored, at.c); i < items.length; i++) {
      const it = items[i], name = cutName(it.name);
      const there = (await this._hatchLists(p)).ring.find((x) => x.i >= Math.min(stored, items.length) && x.name === name);
      if (!there) { await this._hatchDo(ringSave(it, null, lib), p); n++; }
      keep("ring", there ? there.i : n - 1, it); at.c = i + 1;
      await record(at);
    }
    await record({ ring: true });
  } catch (err) {
    // A ring that could not be finished waits for the next time, from where it stopped; the schedules go on.
    if (!err.refused) throw err;
    ringErr = err;
  }
  // The schedules: one the Hatch has a copy of goes into that copy's entry, any other into a new one.
  for (const x of scheds) {
    if (x.steps.length > HATCH_STEPS) { notes.long.push(String(x.name)); continue; }
    legacySteps(x.steps, x, scale);
    lists = await this._hatchLists(p);
    const have = lists.scheds.map((y) => y.entry), before = x.move && Array.isArray(x.move.before) ? x.move.before : null;
    const made = before ? lists.scheds.find((y) => !before.includes(y.entry) && y.name === cutName(x.name)) : null;
    const entry = x.dev && Number.isInteger(x.dev.entry) && have.includes(x.dev.entry) ? x.dev.entry : made ? made.entry : null;
    try {
      if (entry == null && !(before && before.length === have.length && before.every((e) => have.includes(e))))
        await this._hass.callApi("POST", `config/automation/config/${x.id}`, { ...x.cfg, variables: { ...x.cfg.variables, hatch_meta: { ...x.cfg.variables.hatch_meta, move: { before: have } } } }).catch((err) => { throw Object.assign(new Error("Home Assistant did not take a note of it"), { refused: true }); });
      const ran = onceDone(x, now), at = await this._putSched({ ...x, on: x.on && !ran, once: !!x.once && !ran }, entry, p);
      if (skipping(x, now.ymd) && at != null) await this._hatchDo({ op: "sched_skip", i: at, times: 1 }, p);
      keep("sched", at, x);
    } catch (err) {
      if (!err.refused) throw err;
      notes.refused.push([String(x.name), String(err.message || err)]);
      continue;
    }
    // Its playlist is in the record before its automation goes.
    if (musicOf(x)) await record(oldRing ? { ring: true } : null);
    await this._hass.callApi("DELETE", `config/automation/config/${x.id}`);
  }
  for (const x of read) if (!scheds.includes(x)) await this._hass.callApi("DELETE", `config/automation/config/${x.id}`).catch(() => {});
  // The record becomes the playlists' automation (_saveMusic makes it the real one), or goes when it keeps nothing.
  if (ringErr) throw ringErr;
  if (oldRing) {
    if (Object.keys(music.ring).length + Object.keys(music.sched).length + music.lost.length + music.left.length) await this._hass.callApi("POST", ringPath, holder({ hatch: 1, music }, `${this._info().name}: playlists`));
    else await this._hass.callApi("DELETE", ringPath);
  }
  if (p === this._dev) this._moveNotes = notes.long.length + notes.refused.length ? notes : null;
  return music;
};
/* ===== LEGACY-MOVE-END ============================================================================================ */

const STYLE = `
:host{display:block;color-scheme:dark;--bg:#0a1429;--card:#13264a;--raise:#1c3566;--line:#284680;--hair:#1d3157;--ink:#f4f1ea;--mute:#a7b4d2;--accent:#e9cfb0;--accent-ink:#12203c;--bad:#ff9a8f;--ok:#7fd69a;color:var(--ink);font-family:${FONT};font-size:15px;line-height:1.35;-webkit-font-smoothing:antialiased}
.app{height:var(--app-h,calc(100vh - var(--header-height,56px) - var(--safe-area-inset-top,0px) - var(--safe-area-inset-bottom,0px)));padding-top:var(--app-top,0px);background:radial-gradient(120% 55% at 50% -8%,var(--glow,#182f5e) 0%,var(--bg) 62%),var(--bg);display:flex;justify-content:center}
.app{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea,select{-webkit-user-select:text;user-select:text}
button:disabled{opacity:.4;cursor:default}
${BAR_CSS}${PAGE_CSS}
/* The look of every screen of a Hatch is the Hatch's own page's style sheet, word for word: the same rule draws the
   same thing in both. What only this app has stands after it. */
/* PAGE-PART-BEGIN page.css: the Hatch's own page's file, word for word (firmware repository, esphome/components/hatch_web/page/). Not edited here: tools/page_parts.mjs puts it in. */
:root{--bg:#0a1429;--card:#13264a;--raise:#1c3566;--line:#284680;--hair:#1d3157;--ink:#f4f1ea;--mute:#a7b4d2;--accent:#e9cfb0;--accent-ink:#12203c;--bad:#ff9a8f;--ok:#7fd69a;color-scheme:dark}
/* Shared by the standalone document and the card's shadow root. */
:root.hatch-day,:host(.hatch-day){color-scheme:light;--bg:#f1f4fa;--card:#fff;--raise:#e1e8f5;--line:#a6b6d3;--hair:#dbe3f0;--ink:#162748;--mute:#4a5d7d;--accent:#6843a2;--accent-ink:#fff;--bad:#ae293b;--ok:#13734d;--glow:#e5e9fc;--tabsbg:#fff;--warning:#fff2ce;--error-bg:#ffe5e9;--bad-ink:#fff;--track:#bcc9de;--active-tab:#eae6fa;--tab-edge:#d7def0;--tab-shadow:rgba(31,52,94,.14);--icon-ink:#405c91;--battery:#7186a9;--battery-cap:#617699;--progress:#162748;--shadow:rgba(31,52,94,.12)}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{background:var(--bg);color:var(--ink);font:15px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
#app{height:100%;display:flex;justify-content:center}
.col{width:100%;max-width:600px;height:100%;display:flex;flex-direction:column}
.top{flex:none;display:flex;align-items:center;gap:10px;min-height:52px;padding:env(safe-area-inset-top,0) 8px 0 6px}
.top h1{flex:1;margin:0;font-size:20px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top .mark{width:30px;height:30px;border-radius:9px;background:linear-gradient(160deg,#3a4f8f,#1b2b57);display:grid;place-items:center;color:#c8b6ff;flex:none}
.top .nav{width:44px;height:44px;display:grid;place-items:center;border-radius:50%;color:var(--accent);flex:none}
.pwr{display:inline-flex;align-items:center;gap:2px;margin-right:10px;color:var(--mute);font-size:12px;font-variant-numeric:tabular-nums;flex:none}.pwr .bat{width:35px;height:17px;overflow:visible}.bat *{stroke:none}.bat .bo{fill:var(--battery,rgba(255,255,255,.3))}.bat .bn{fill:var(--battery-cap,rgba(255,255,255,.4))}.bat .lv{fill:var(--ink)}.pwr.chg .lv{fill:var(--ok)}.pwr.low .lv{fill:var(--bad)}.bat text{fill:var(--bg);font:700 9.5px system-ui,-apple-system,sans-serif;text-anchor:middle;font-variant-numeric:tabular-nums}.bat text.s{font-size:8.5px}.bat .bz{fill:var(--bg)}.pwr.low{color:var(--bad)}
.dot{width:10px;height:10px;border-radius:50%;background:var(--ok);margin-right:8px;flex:none}.dot.bad{background:var(--bad)}
.scroll{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px 16px 28px}
h2{margin:0;font-size:22px;font-weight:650}
h3{margin:0 0 10px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute);font-weight:650}
h3.sec{margin:18px 2px 8px}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;min-height:44px;padding:0;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
svg{width:22px;height:22px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}svg.f{fill:currentColor;stroke:none}
.title{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:10px 0 12px;min-height:44px}
.round{width:44px;height:44px;border-radius:50%;background:var(--ink);color:var(--accent-ink);display:grid;place-items:center;flex:none}
.primary{width:100%;background:var(--ink);color:var(--accent-ink);font-weight:650;border-radius:99px;padding:0 18px;display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px}
.ghost{border:1px solid var(--line);border-radius:99px;padding:0 16px;display:inline-flex;align-items:center;justify-content:center;gap:6px}.ghost.wide{width:100%;margin:4px 0 12px}
.ghost svg,.small svg,.menu svg{width:18px;height:18px}
.small{background:var(--raise);border-radius:99px;padding:0 14px;flex:none;min-height:40px;font-size:14px;display:inline-flex;align-items:center;gap:6px}
.small.on{background:var(--accent);color:var(--accent-ink)}
.iconbtn{width:44px;height:44px;display:grid;place-items:center;color:var(--mute);flex:none;border-radius:50%}.iconbtn.on{color:var(--accent)}
.danger{color:var(--bad)}
.warn{background:var(--warning,#2a2a1c);border-radius:14px;padding:12px 14px;margin-bottom:12px;font-size:14px;display:flex;flex-direction:column;gap:10px}.warn.bad{background:var(--error-bg,#3a1d22)}
.nowp{background:var(--card);border-radius:16px;padding:10px 10px 6px;margin-bottom:8px}.nowp .prog{margin:0}
.nowp.track{display:flex;align-items:center;gap:10px;padding:10px 12px}.nowp.track svg{flex:none;width:20px;height:20px;color:var(--mute)}.nowp.track span{min-width:0;display:flex;flex-direction:column;gap:2px}.nowp.track b{font-size:15px;overflow-wrap:anywhere}.nowp.track small{font-size:13px;color:var(--mute);overflow-wrap:anywhere}
.lamp{width:34px;height:34px;border-radius:50%;background:var(--raise);flex:none}.lamp.lit{background:var(--c);box-shadow:0 0 16px 1px var(--c)}
.dn{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}.dn b{font-weight:650}.dn b,.dn small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dn small,.txt small{font-size:13px;color:var(--mute)}
.prog{flex:1 0 100%;display:flex;align-items:center;gap:10px;padding:0 4px 2px;margin-top:-4px;font-size:12px;color:var(--mute);font-variant-numeric:tabular-nums}.prog input{flex:1;height:28px}.prog .pos{min-width:2.4em}
.pbar{flex:1;height:4px;border-radius:99px;background:var(--raise);overflow:hidden}.pbar i{display:block;height:100%;background:var(--accent)}
.timer{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 2px 10px;font-size:14px;color:var(--mute)}
.chip{background:var(--card);border-radius:99px;padding:0 14px;font-size:14px;flex:none;min-height:40px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.chip.sel{background:var(--accent);color:var(--accent-ink);font-weight:650}
.card{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:var(--card);border-radius:16px;padding:8px 2px 8px 10px;margin-bottom:10px;border:2px solid transparent}
.card.cur{border-color:var(--accent)}.card.dim{opacity:.55}
.num{width:18px;text-align:center;color:var(--mute);font-variant-numeric:tabular-nums;flex:none;font-size:13px}
.when{width:48px;text-align:center;font-size:13px;line-height:1.3;font-variant-numeric:tabular-nums;flex:none}
.card .main{flex:1;display:flex;align-items:center;gap:12px;text-align:left;min-width:0;padding:2px 0}
.txt{display:flex;flex-direction:column;gap:2px;min-width:0}.txt b{font-size:16px;font-weight:600;overflow-wrap:anywhere}
.art{position:relative;width:74px;height:56px;flex:none}
.disc{position:absolute;right:0;top:4px;width:48px;height:48px;border-radius:50%;background:var(--c)}
.tile{position:absolute;left:0;top:0;width:56px;height:56px;border-radius:12px;background:linear-gradient(160deg,#27456f,#0f1f3d);display:grid;place-items:center;color:#c9d6f0}.tile svg{width:26px;height:26px}.tile{overflow:hidden}
.menu{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px;padding:8px 6px 2px;border-top:1px solid var(--line);margin-top:6px}
.menu button{background:var(--raise);border-radius:99px;padding:0 14px;display:inline-flex;align-items:center;gap:6px;font-size:14px}
.hint{font-size:13px;color:var(--mute);margin:6px 2px 10px;line-height:1.45}.hint.flat{margin:0 0 14px}
.empty{text-align:center;color:var(--mute);padding:24px 16px;display:flex;flex-direction:column;align-items:center;gap:10px}.empty svg{width:34px;height:34px}.empty p{margin:0}.empty .primary{width:auto}
.days{display:flex;gap:6px;justify-content:space-between;margin-top:6px}.days.week{margin:0 0 18px}
.day{position:relative;width:40px;min-height:40px;border-radius:50%;background:var(--card);font-weight:600}section .day{background:var(--raise)}
.day.sel{background:var(--accent);color:var(--accent-ink)}.day i{position:absolute;left:50%;bottom:-9px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:var(--mute)}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;background:var(--card);border-radius:99px;padding:4px;margin:4px 0 10px}
.seg button{border-radius:99px;color:var(--mute);font-weight:600}.seg button.on{background:var(--raise);color:var(--ink)}
.row{display:flex;align-items:center;gap:10px;margin:6px 0 10px;color:var(--mute)}.row input{flex:1}
.val{width:42px;text-align:right;font-variant-numeric:tabular-nums;color:var(--ink);font-size:14px}
/* One slider everywhere: a slim track, and an upright pill for a handle that stands out past it (the handle of the
   color bar shows the color it stands on). */
input[type=range]{-webkit-appearance:none;appearance:none;background:none;height:34px;min-width:0;margin:0;cursor:pointer;--p:50%;--h:#fff}
input[type=range]::-webkit-slider-runnable-track{height:10px;border-radius:99px;background:linear-gradient(to right,var(--accent) 0,var(--accent) var(--p),var(--raise) var(--p),var(--raise) 100%)}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;box-sizing:border-box;width:14px;height:28px;margin-top:-9px;border-radius:7px;background:var(--h);border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)}
input[type=range]::-moz-range-track{height:10px;border-radius:99px;background:var(--raise)}
input[type=range]::-moz-range-progress{height:10px;border-radius:99px;background:var(--accent)}
input[type=range]::-moz-range-thumb{box-sizing:border-box;width:14px;height:28px;border-radius:7px;background:var(--h);border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)}
input[type=range].dim{opacity:.5}
.hue{width:100%;margin:8px 0 4px}
input[type=range].hue::-webkit-slider-runnable-track{background:linear-gradient(90deg,#ff3b3b,#ffd23b,#4be36a,#3be3e3,#4a6bff,#e05cff,#ff3b3b);box-shadow:0 0 0 1px rgba(255,255,255,.14)}
input[type=range].hue::-moz-range-track{background:linear-gradient(90deg,#ff3b3b,#ffd23b,#4be36a,#3be3e3,#4a6bff,#e05cff,#ff3b3b);box-shadow:0 0 0 1px rgba(255,255,255,.14)}
input[type=range].hue::-moz-range-progress{background:none}
.fxs{display:grid;grid-template-columns:repeat(4,1fr);gap:14px 4px;margin:4px 0 14px}
.fxt{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;line-height:1.2;color:var(--mute);text-align:center;min-width:0}
.fxt i{width:44px;height:44px;margin:3px;border-radius:50%;flex:none;background-size:cover;box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}
.fxt.sel{color:var(--ink);font-weight:650}.fxt.sel i{box-shadow:0 0 0 2px var(--card),0 0 0 4.5px var(--ink)}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:10px;justify-items:center;margin-bottom:6px}
.sw{width:44px;height:44px;border-radius:50%;background:radial-gradient(circle at 32% 26%,rgba(255,255,255,.3),rgba(255,255,255,0) 58%),var(--c);display:grid;place-items:center;box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}.sw.off{background:var(--raise);color:var(--mute);box-shadow:none}.sw.sel{box-shadow:0 0 0 2px var(--card),0 0 0 4.5px var(--ink)}
section{background:var(--card);border-radius:16px;padding:14px;margin-bottom:12px}
[hidden]{display:none!important}
.field{display:block;font-size:13px;color:var(--mute);margin:0 0 12px}.field>input,.field>select{margin-top:6px}.lbl{font-size:13px;color:var(--mute);margin:4px 0 8px}
input[type=text],input[type=url],input[type=password],input[type=time],input[type=number],select{width:100%;min-width:0;height:46px;border-radius:12px;border:1px solid var(--line);background:var(--raise);color:var(--ink);font:inherit;font-size:16px;padding:0 12px;-webkit-appearance:none;appearance:none}
input[type=time]::-webkit-date-and-time-value{text-align:left;margin:0}
select{background-image:linear-gradient(45deg,transparent 50%,var(--mute) 50%),linear-gradient(135deg,var(--mute) 50%,transparent 50%);background-position:calc(100% - 20px) 20px,calc(100% - 14px) 20px;background-size:6px 6px;background-repeat:no-repeat;padding-right:36px}
input.search{background:var(--card);margin:2px 0 8px}input::placeholder{color:var(--mute)}
.steph{display:flex;align-items:center;gap:10px;margin-bottom:6px;min-height:32px}.steph h3{margin:0;flex:none}.steph .sub{flex:1;font-size:13px;color:var(--mute);text-align:right;overflow-wrap:anywhere}
.pickline{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--raise);border-radius:12px;padding:4px 6px 4px 12px;margin-bottom:10px;min-height:48px}
.pickline .cur{display:flex;align-items:center;gap:10px;min-width:0;overflow-wrap:anywhere}.pickline .small{background:var(--card)}
.kinds{display:flex;gap:6px;overflow-x:auto;padding:2px 0 8px;scrollbar-width:none}.kinds::-webkit-scrollbar{display:none}
.count{font-size:12.5px;color:var(--mute);margin:4px 2px 2px}
.prow{display:flex;align-items:center;border-bottom:1px solid var(--hair,#182b50);min-height:54px}
.pmain{flex:1;display:flex;align-items:center;gap:12px;text-align:left;padding:6px 0 6px 2px;min-width:0}
.pth{width:40px;height:40px;border-radius:8px;flex:none;background:var(--raise);display:grid;place-items:center;color:var(--mute)}
.ptxt{display:flex;flex-direction:column;gap:1px;min-width:0}.pt{overflow-wrap:anywhere}.ps{font-size:12.5px;color:var(--mute)}
.prow.sel .pt,.prow.sel .pth{color:var(--accent);font-weight:650}
.prow.rec{flex-wrap:wrap}.addrec{margin:4px 0 8px}button.ghost.addrec{width:100%;min-height:44px}.uprow{display:flex;align-items:center;gap:10px;min-height:48px;font-size:14px}.uprow span:first-child{flex:1;min-width:0;overflow-wrap:anywhere}
.uprow progress{flex:none;width:96px;height:8px;border-radius:99px;accent-color:var(--accent)}
.nonebtn{width:100%;display:flex;align-items:center;gap:12px;background:var(--card);border-radius:14px;padding:0 14px;min-height:48px;margin-bottom:10px;border:2px solid transparent}.nonebtn.sel{border-color:var(--accent)}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
.stile{background:var(--card);border-radius:14px;padding:6px 6px 10px;display:flex;flex-direction:column;align-items:stretch;gap:8px;font-size:13.5px;border:2px solid transparent;text-align:center}.stile svg{width:28px;height:28px;color:#c9d6f0}.stile.sel{border-color:var(--accent);color:var(--accent)}
.line{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:50px}.line+.line{border-top:1px solid var(--hair)}
.two{display:flex;flex-direction:column;min-width:0}.two small{color:var(--mute);font-size:13px}
.sw-t{width:52px;height:32px;min-height:32px;border-radius:99px;background:var(--raise);position:relative;flex:none}
.sw-t i{position:absolute;top:4px;left:4px;width:24px;height:24px;border-radius:50%;background:var(--mute);transition:left .2s}.sw-t.on{background:var(--accent)}.sw-t.on i{left:24px;background:var(--accent-ink)}
.kv{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:14px;margin:0}.kv dt{color:var(--mute)}.kv dd{margin:0;text-align:right;overflow-wrap:anywhere}
ul.recent{list-style:none;margin:0 0 10px;padding:0}ul.recent li{display:flex;flex-direction:column;padding:8px 0;border-bottom:1px solid var(--line)}ul.recent small{color:var(--mute)}
.pp{width:46px;height:46px;border-radius:50%;background:var(--ink);color:var(--accent-ink);display:grid;place-items:center;flex:none}.pp:disabled{opacity:.4}
footer{flex:none;background:var(--tabsbg,#0d1a36);border-top:1px solid var(--hair);display:flex;gap:8px;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px))}footer .primary{flex:1}footer .ghost{min-height:48px}
.tabs{flex:none;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;background:var(--tabsbg,#0d1a36);border-top:1px solid var(--hair);padding:6px 8px calc(6px + env(safe-area-inset-bottom,0px))}
.tabs button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:50px;border-radius:14px;font-size:11.5px;font-weight:650;color:var(--mute)}.tabs button.on{background:var(--card);color:var(--ink)}
.toast{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:var(--ink);color:var(--accent-ink);border-radius:99px;padding:10px 18px;font-size:14px;font-weight:600;max-width:calc(100% - 32px);z-index:5;box-shadow:0 6px 24px rgba(0,0,0,.4)}
.sheet{position:fixed;inset:0;background:rgba(4,9,22,.6);display:flex;align-items:flex-end;justify-content:center;z-index:6}
.sheet>div{width:100%;max-width:600px;background:var(--card);border-radius:20px 20px 0 0;padding:20px 16px calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.sheet h2{font-size:18px}.sheet p{margin:0;color:var(--mute);font-size:14px}.sheet .primary.danger{background:var(--bad);color:var(--bad-ink,#3a0b06)}

/* ---- 2026-12-05: the look of the Hatch app (glass tab bar, calmer cards), and the set-up screens ---- */
body{background:radial-gradient(120% 55% at 50% -8%,var(--glow,#182f5e) 0%,var(--bg) 62%) fixed,var(--bg)}
.col{position:relative}
section{border-radius:20px;box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 1px 2px var(--shadow,rgba(0,0,0,.25))}
button{transition:transform .12s ease,background .15s ease,opacity .15s ease}button:active{transform:scale(.97)}
.primary{min-height:52px;font-size:16px;box-shadow:0 6px 18px var(--shadow,rgba(4,9,22,.35));text-decoration:none}
#foot:has(.tabs){position:absolute;left:0;right:0;bottom:0;z-index:3;pointer-events:none}
.col:has(#foot .tabs) .scroll{padding-bottom:calc(104px + env(safe-area-inset-bottom,0px))}
.tabs{pointer-events:auto;margin:0 12px calc(10px + env(safe-area-inset-bottom,0px));padding:6px;border:1px solid var(--tab-edge,rgba(255,255,255,.08));border-radius:24px;background:color-mix(in srgb,var(--tabsbg,#0d1a36) 74%,transparent);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);box-shadow:0 10px 30px var(--tab-shadow,rgba(4,9,22,.5))}
.tabs button{border-radius:18px;min-height:52px}.tabs button.on{background:var(--active-tab,rgba(255,255,255,.1))}
.scroll.enter>*{animation:rise .28s cubic-bezier(.2,.8,.2,1) both}
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.scroll.enter>*{animation:none}button:active{transform:none}}
.hero{display:flex;flex-direction:column;align-items:center;gap:14px;padding:26px 0 8px;text-align:center}.hero h2{font-size:26px}.hero p{margin:-6px 0 0;color:var(--mute);font-size:16px}
.orb{width:76px;height:76px;border-radius:24px;display:grid;place-items:center;color:#d8cbff;background:linear-gradient(160deg,#4a62ad,#1b2b57);box-shadow:0 12px 34px rgba(60,90,190,.45),inset 0 1px 0 rgba(255,255,255,.25)}.orb svg{width:36px;height:36px}
.orb.busy{animation:breathe 2.2s ease-in-out infinite}@keyframes breathe{50%{transform:scale(1.07);box-shadow:0 14px 44px rgba(90,120,230,.7),inset 0 1px 0 rgba(255,255,255,.25)}}
.nets{padding:4px}.net{width:100%;display:flex;align-items:center;gap:10px;min-height:52px;padding:0 14px;border-radius:16px;text-align:left;font-size:16px}
.net span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.net svg{width:16px;height:16px;color:var(--mute)}.net .bars{width:20px;fill:currentColor;stroke:none;color:var(--ink)}
.net.sel{background:var(--accent);color:var(--accent-ink);font-weight:650}.net.sel svg,.net.sel .bars{color:var(--accent-ink)}
.pw{position:relative;display:block;margin-top:6px}.pw input{padding-right:72px}.eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);min-height:36px;padding:0 12px;border-radius:99px;font-size:13px;color:var(--accent)}.eye:active{transform:translateY(-50%) scale(.97)}
#first-setup-form .field{margin-top:14px}#first-setup-form .primary{margin-top:8px}
.links{display:flex;justify-content:center;gap:8px;margin-top:6px}.links button{color:var(--mute);font-size:14px;padding:0 14px;border-radius:99px}
.addr{user-select:all;-webkit-user-select:all;font-size:15px;margin:10px 0 0}
.next{text-align:center;margin-top:18px}.next p{margin:4px 0 14px}.next .hint{margin-top:14px}
.pth,.sic{position:relative}.sic{aspect-ratio:1;border-radius:10px;overflow:hidden;display:grid;place-items:center;background:var(--raise)}.pth{overflow:hidden}
.pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .3s}.pic.in{opacity:1}

/* ---- 2026-12-10: Settings as a list of groups, the clock's switch beside its heading, a round "turn off" ---- */
.iconbtn.pow{background:var(--raise);color:var(--ink)}.iconbtn.pow svg{width:20px;height:20px}
.sech{display:flex;justify-content:space-between;align-items:center;margin:18px 14px 8px 2px}.sech h3.sec{margin:0}
.navs{padding:4px 6px}.navrow{width:100%;display:flex;align-items:center;gap:12px;min-height:60px;padding:0 8px;text-align:left;border-radius:14px;position:relative}
.navrow+.navrow::before{content:"";position:absolute;top:0;left:58px;right:8px;border-top:1px solid var(--hair)}
.navrow .ni{width:38px;height:38px;border-radius:12px;background:var(--raise);color:var(--accent);display:grid;place-items:center;flex:none}.navrow .ni svg{width:20px;height:20px}
.navrow .two{flex:1}.navrow .two small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.navrow>svg{width:18px;height:18px;color:var(--mute);flex:none}
.navrow.bad .two small{color:var(--bad)}button.navrow:active{background:var(--raise)}
input[type=text].bare{flex:1;min-width:0;width:auto;height:40px;border-radius:12px}.navrow.name{gap:12px}.navrow.name>span:not(.ni){flex:none}
.line{padding:6px 0}.line+.field,.row+.line{border-top:1px solid var(--hair)}.line+.field{display:block;padding-top:12px;margin-top:0}
/* ---- 2026-12-10 (second pass): what is on now in the top row of every screen; Light in three cards ---- */
.top{gap:8px;min-height:58px;padding-right:10px}.top .lampb{width:44px;height:44px;display:grid;place-items:center;flex:none;border-radius:50%}.top .lamp{width:30px;height:30px}
/* The card can use the leading gutter to go back without narrowing the title. */
.top .lampb:first-child{margin-left:24px}
.top .nav:has(+.lampb){width:30px;margin-left:-6px;margin-right:-8px}
.top .tt{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:1px;border-radius:10px}.top .tt h1{flex:none;max-width:100%;font-size:18px;line-height:1.2}
.top .st{max-width:100%;font-size:13px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top .pwr{margin:0 4px 0 2px}.top .dot{margin:0 4px}.top .iconbtn{width:40px;height:40px}
.seg.mini{margin:0 0 10px;padding:3px;background:var(--raise)}.seg.mini button{min-height:38px;font-size:14px}.seg.mini button.on{background:var(--accent);color:var(--accent-ink)}
.lbl.sub{margin-top:12px}.line+.lbl.sub{border-top:1px solid var(--hair);padding-top:12px;margin-top:6px}
.timer.pick{flex-wrap:nowrap;gap:6px}.timer.pick span{flex:none}.timer.pick .chip{flex:1;min-width:0;padding:0;justify-content:center;font-variant-numeric:tabular-nums}
.row.last{margin-bottom:2px}section>.swatches{margin-top:2px}section>.fxs{margin:6px 0 4px}section .hue{margin:10px 0 6px}
.line+.row{margin-top:2px}
.kinds.fit{gap:4px;overflow-x:auto}.kinds.fit .chip{font-size:var(--kf,13.5px);padding:0 .78em;min-height:38px}.kinds.fit .chip svg{width:1.25em;height:1.25em}
.prog input[type=range]{height:28px}.prog input[type=range]::-webkit-slider-runnable-track{height:4px}.prog input[type=range]::-webkit-slider-thumb{width:14px;height:14px;margin-top:-5px;border:0;border-radius:50%;background:var(--progress,#fff)}
.prog input[type=range]::-moz-range-track,.prog input[type=range]::-moz-range-progress{height:4px}.prog input[type=range]::-moz-range-thumb{width:14px;height:14px;border:0;border-radius:50%;background:var(--progress,#fff)}
.row.ends span{font-size:13px;color:var(--mute);flex:none}
.arch{list-style:none;margin:6px 0 10px;padding:0;max-height:300px;overflow-y:auto;border-top:1px solid var(--line)}
.arch li{display:flex;flex-direction:column;padding:8px 0;border-bottom:1px solid var(--hair,#182b50)}.arch li small{color:var(--mute);font-size:13px}
.star.on{color:var(--accent)}
.letter{position:sticky;top:-8px;background:var(--bg);color:var(--accent);font-size:12px;font-weight:700;letter-spacing:.08em;padding:10px 2px 4px;z-index:1}
.pvwait{width:16px;height:16px;border:2px solid var(--mute);border-top-color:transparent;border-radius:50%;animation:pvs 1s linear infinite}
@keyframes pvs{to{transform:rotate(360deg)}}
.previewctl{margin:0 0 10px;background:var(--card);border-radius:14px;padding:9px 10px 9px 16px;container-type:inline-size}
.destrow{display:flex;align-items:center;gap:10px;justify-content:space-between}
.destrow>span{white-space:nowrap}
.previewctl .seg.mini{margin:0;grid-template-columns:1.25fr 1fr;max-width:253px;flex:1}
.previewctl .seg.mini button{display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}
.previewctl .seg.mini button svg{width:18px;height:18px}
.previewctl .levels{display:flex;align-items:center;gap:11px;padding:6px 5px 0 0}
.previewctl .levels span{display:flex}
.previewctl output{color:var(--accent);font-weight:600;font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap}
.previewctl input[type=range]{flex:1}
@container(max-width:322px){.previewctl .seg.mini button svg{display:none}.previewctl .seg.mini button{font-size:13px}}
@container(max-width:250px){.destrow{align-items:stretch;flex-direction:column;gap:6px}}
/* PAGE-PART-END page.css */
/* PAGE-PART-BEGIN buttons.css: the Hatch's own page's file, word for word. Not edited here: tools/page_parts.mjs puts it in. */
/* Settings, Buttons (buttons.js): shared, word for word, by the Hatch's page and the Home Assistant card. It uses only what both have: the colors --raise, --mute, --accent, --accent-ink (and --hair for a thin line, where a place has one), and the parts every screen is made of (section, .line, .two, .seg, .navrow, .small, .primary, .ghost, .hint, .day, .swatches, .sw, .hue, .sw-t). */
.bp{width:22px;height:22px;flex:none;fill:none;stroke:currentColor}
.line.bl{padding:6px 0}.line.bl+.line.bl{border-top:1px solid var(--hair,var(--raise))}.line.wrap{flex-wrap:wrap}.why{flex-basis:100%;font-size:13px;color:var(--mute);display:flex;align-items:center;gap:5px;margin-bottom:4px}.why.on,.bt small.on{color:var(--accent)}.why .bp,.bt small .bp{width:13px;height:13px}
.seg.mini.st{margin:0;width:208px;flex:none}.seg.mini.st button{min-height:36px;padding:0 6px}
.inl{color:var(--mute);font-size:13px;line-height:1.45;margin:0;padding:12px 0 2px;border-top:1px solid var(--hair,var(--raise))}
.navrow.plain{padding:0 8px 0 10px}.navrow.plain .two{font-size:17px}.navrow.plain small{display:flex;align-items:center;gap:6px}.navrow>.bp{width:18px;height:18px;color:var(--mute)}
.nd{width:12px;height:12px;border-radius:50%;background:var(--c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25);flex:none}
.bt{display:grid;grid-template-columns:1fr 90px 90px}.bt .h{white-space:nowrap;color:var(--mute);font-size:13px;text-align:center;line-height:1.2;padding-bottom:10px;align-self:end}
.bt .n{padding:12px 0;display:flex;flex-direction:column;justify-content:center;min-height:62px}.bt small{color:var(--mute);font-size:13px;display:flex;align-items:center;gap:5px}.bt .n,.bt .c{border-top:1px solid var(--hair,var(--raise))}.bt .c{display:grid;place-items:center}
.opt{display:flex;align-items:center;gap:12px;min-height:52px;width:100%;text-align:left}.opt~.opt{border-top:1px solid var(--hair,var(--raise))}
.rd{width:22px;height:22px;border-radius:50%;border:2px solid var(--mute);flex:none}.opt.on .rd{border-color:var(--accent);background:radial-gradient(circle,var(--accent) 0 45%,transparent 50%)}
.times{display:flex;align-items:center;gap:10px;padding:0 0 12px 34px;color:var(--mute)}.times input{flex:1}.days.in{margin:0 0 14px 34px}
.bgo{width:100%;min-height:48px;margin-top:12px}.bgo[disabled]{opacity:.4}
/* PAGE-PART-END buttons.css */
/* ---- What only this app has: its place inside Home Assistant, the list of Hatches, and what needs Home Assistant. ---- */
/* Home Assistant gives the room at the top and the bottom of the screen (--app-top, --app-bottom), not the browser. */
/* Show the same gradient through the resting screen. Keep stacked pages opaque during transitions. */
.stage>.page:only-child{background:transparent}
.top{padding-top:0}.top:has(>.bar){display:block;min-height:0;padding:0}
footer{position:relative;z-index:2;padding-bottom:calc(10px + var(--app-bottom,0px))}
.tabs{margin-bottom:calc(10px + var(--app-bottom,0px))}
.col:has(#foot .tabs) .scroll{padding-bottom:calc(104px + var(--app-bottom,0px))}
${TOAST_CSS}
/* Home Assistant's own icons, where this app still draws one: as large as the page's picture in that place. */
.sw,.navrow .ni,.navrow>ha-icon,.iconbtn.pow,.pickline .cur{--mdc-icon-size:20px}.iconbtn,.nonebtn,.pth.ico{--mdc-icon-size:22px}.ghost,.small,.menu button,.mth,.row.shuf .chip{--mdc-icon-size:18px}
.tile{--mdc-icon-size:26px}.stile{--mdc-icon-size:28px}.empty{--mdc-icon-size:34px}.kinds.fit .chip{--mdc-icon-size:1.25em}.log .frow{--mdc-icon-size:21px}
.navrow>ha-icon{color:var(--mute);flex:none}
.pill{font-size:12px;padding:4px 10px;border-radius:99px;border:1px solid var(--bad);color:var(--bad);flex:none}.pill.away{border-color:var(--mute);color:var(--mute)}
.notice{background:var(--warning,#2a2a1c);border-radius:14px;padding:12px 14px;margin-bottom:12px;font-size:14px;display:flex;flex-direction:column;gap:10px}
.log .frow{display:flex;align-items:center;gap:13px;min-height:50px}.log .frow+.frow{border-top:1px solid var(--line)}
.log .frow>ha-icon{color:var(--mute);flex:none}.log .frow span{flex:1;min-width:0;display:flex;flex-direction:column}
.log .frow b{font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.log .frow small{font-size:13px;color:var(--mute)}
.log .frow time{flex:none;font-size:13px;color:var(--mute);font-variant-numeric:tabular-nums}.log button.ghost{margin-top:8px}
.hint.ec{margin:0 0 14px}
.devcard{width:100%;display:flex;align-items:center;gap:14px;background:var(--card);border-radius:16px;padding:14px;margin-bottom:10px;min-height:76px;color:var(--ink)}
.devcard .lamp{width:44px;height:44px}.devcard b{font-size:18px}.devcard .dn{text-align:left}.devcard .dn b{white-space:normal;overflow-wrap:anywhere}
.newhead{margin:18px 4px 8px;font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;opacity:.7}.newcard .lamp{opacity:.35}.newcard .addbtn{width:auto;flex:none;min-height:40px}
.mus{position:relative;overflow:hidden}.mus img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.mth{width:32px;height:32px;border-radius:7px;flex:none;background:var(--card);display:grid;place-items:center;color:var(--mute)}
.row.shuf{margin:-2px 0 8px}.row.shuf .chip{background:var(--raise);color:var(--ink)}.row.shuf .chip.sel{background:var(--accent);color:var(--accent-ink)}

.chips{display:flex;flex-wrap:wrap;gap:8px}
.navrow.name>span.field{flex:1;min-width:0;height:40px;line-height:38px;padding:0 12px;border-radius:12px;border:1px solid var(--line);background:var(--raise);color:var(--ink);font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.line input[type=text]{flex:1;min-width:0}
.field.gap{margin-top:12px}
.empty h3{color:var(--ink);font-size:17px;text-transform:none;letter-spacing:0;margin:0}
dl{display:grid;grid-template-columns:auto 1fr;gap:10px 16px;margin:0 0 8px;font-size:14px}dt{color:var(--mute);white-space:nowrap}dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.toast .spin{border-color:var(--accent-ink);border-top-color:transparent}
.hint .spin{display:inline-block;vertical-align:-3px;margin-right:6px}.hint.scan{margin:2px 2px 12px}
a.addrec{display:flex;align-items:center;justify-content:center;min-height:44px;text-decoration:none}
.spin{width:16px;height:16px;border-radius:50%;border:2px solid var(--mute);border-top-color:transparent;animation:sp 1s linear infinite;flex:none}@keyframes sp{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

if (!customElements.get("hatch-app")) customElements.define("hatch-app", HatchApp);
window.customCards = window.customCards || [];
window.customCards.push({ type: "hatch-app", name: "Hatch app", description: "Touch ring, schedules and player for Hatch Rest and Rest+ units on ESPHome" });
