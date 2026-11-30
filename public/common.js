// Shared UI helpers for all pages
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !location.pathname.startsWith('/login')) { location.href = '/login'; throw new Error('Not signed in'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// Toasts appear at the top right, clear of the buttons that trigger them.
export function toast(message, type = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('aria-live', 'polite');
    box.className = 'pointer-events-none fixed right-4 top-16 z-[100] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-lg ${type === 'error' ? 'bg-red-600' : 'bg-navy'}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

const LOGO = `<span class="grid h-8 w-8 place-items-center rounded-lg bg-navy text-white"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg></span>`;

// Desktop/tablet: nav sits in the header bar. Mobile: hamburger opens a menu panel.
export async function renderHeader(active) {
  const me = await api('/api/auth');
  const initial = esc(me.email[0].toUpperCase());
  const items = [['/', 'Home', 'home'], ['/settings', 'Settings', 'settings']];
  const desk = items.map(([href, label, key]) =>
    `<a href="${href}" class="rounded-md px-3 py-1.5 text-sm font-medium ${active === key ? 'bg-slate-100 text-navy' : 'text-slate-500 hover:text-navy'}" ${active === key ? 'aria-current="page"' : ''}>${label}</a>`).join('');
  const mob = items.map(([href, label, key]) =>
    `<a href="${href}" class="block rounded-lg px-3 py-3 text-base font-medium ${active === key ? 'bg-slate-100 text-navy' : 'text-slate-600'}" ${active === key ? 'aria-current="page"' : ''}>${label}</a>`).join('');

  document.getElementById('header').innerHTML = `
  <header class="sticky top-0 z-30 border-b border-slate-200 bg-white">
    <div class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
      <div class="flex items-center gap-6">
        <a href="/" class="flex items-center gap-2.5">${LOGO}<span class="font-semibold text-navy">Bluebeard</span></a>
        <nav class="hidden items-center gap-1 md:flex" aria-label="Main">${desk}</nav>
      </div>
      <div class="hidden items-center gap-3 md:flex">
        <span class="grid h-7 w-7 place-items-center rounded-full bg-navy text-xs font-semibold text-white">${initial}</span>
        <span class="max-w-[14rem] truncate text-sm text-slate-600" title="${esc(me.email)}">${esc(me.email)}</span>
        <button class="logout rounded-md px-2 py-1 text-sm font-medium text-slate-500 hover:text-navy">Sign out</button>
      </div>
      <button id="menu-btn" type="button" class="-mr-2 grid h-11 w-11 place-items-center rounded-lg text-navy hover:bg-slate-100 md:hidden" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu">
        <svg id="ico-open" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        <svg id="ico-close" class="hidden" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div id="mobile-menu" class="hidden border-t border-slate-100 bg-white px-4 pb-4 pt-2 md:hidden">
      <nav aria-label="Main" class="space-y-1">${mob}</nav>
      <div class="mt-3 flex items-center gap-3 border-t border-slate-100 pt-3">
        <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy text-sm font-semibold text-white">${initial}</span>
        <span class="min-w-0 flex-1 truncate text-sm text-slate-600">${esc(me.email)}</span>
        <button class="logout rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Sign out</button>
      </div>
    </div>
  </header>`;

  const btn = document.getElementById('menu-btn'), menu = document.getElementById('mobile-menu');
  const setOpen = (open) => {
    menu.classList.toggle('hidden', !open);
    document.getElementById('ico-open').classList.toggle('hidden', open);
    document.getElementById('ico-close').classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  btn.onclick = () => setOpen(menu.classList.contains('hidden'));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setOpen(false));
  window.matchMedia('(min-width: 768px)').addEventListener('change', (e) => e.matches && setOpen(false));
  document.querySelectorAll('.logout').forEach((b) => (b.onclick = async () => { await api('/api/auth', { method: 'DELETE' }); location.href = '/login'; }));
  return me;
}

// ISO 3166-1 alpha-2 codes; names come from the browser's Intl.DisplayNames
const CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
export function getCountries() {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return CODES.map((code) => ({ code, name: (() => { try { return names.of(code); } catch { return code; } })() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
