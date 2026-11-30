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

export function toast(message, type = 'ok') {
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className = `fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-lg ${type === 'error' ? 'bg-red-600' : 'bg-navy'}`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

export function renderHeader(active) {
  const link = (href, label, key) =>
    `<a href="${href}" class="rounded-md px-3 py-1.5 text-sm font-medium ${active === key ? 'bg-slate-100 text-navy' : 'text-slate-500 hover:text-navy'}" ${active === key ? 'aria-current="page"' : ''}>${label}</a>`;
  document.getElementById('header').innerHTML = `
  <header class="sticky top-0 z-30 border-b border-slate-200 bg-white">
    <div class="mx-auto flex h-[52px] max-w-6xl items-center justify-between px-4 sm:px-6">
      <div class="flex items-center gap-6">
        <a href="/" class="flex items-center gap-2.5">
          <span class="grid h-8 w-8 place-items-center rounded-lg bg-navy text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>
          </span>
          <span class="font-semibold text-navy">Bluebeard</span>
        </a>
        <nav class="flex items-center gap-1" aria-label="Main">${link('/', 'Home', 'home')}${link('/settings', 'Settings', 'settings')}</nav>
      </div>
      <button id="logout" class="flex items-center gap-2 rounded-md px-2 py-1 text-sm text-slate-600 hover:text-navy">
        <span class="grid h-7 w-7 place-items-center rounded-full bg-navy text-xs font-semibold text-white">A</span>
        Admin <span class="text-slate-400">· Sign out</span>
      </button>
    </div>
  </header>`;
  document.getElementById('logout').onclick = async () => { await api('/api/auth', { method: 'DELETE' }); location.href = '/login'; };
}

// ISO 3166-1 alpha-2 codes; names come from the browser's Intl.DisplayNames
const CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
export function getCountries() {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return CODES.map((code) => ({ code, name: (() => { try { return names.of(code); } catch { return code; } })() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const tailwindConfig = `tailwind.config = { theme: { extend: { colors: { navy: '#151b2d' }, fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] } } } }`;
