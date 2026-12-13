import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * Tokentill drop-in widget.
 *
 *   <script src="https://<railkit>/api/embed.js"
 *           data-project="your-site" data-user="USER_ID" data-email="optional" async></script>
 *
 * Renders a credit balance pill + "Buy credits" sheet and exposes a small API:
 *   window.Tokentill.open()          open the purchase sheet
 *   window.Tokentill.refresh()       re-fetch the balance (call after metered usage)
 *   window.Tokentill.setUser(id, email?)  switch the signed-in user
 * and dispatches `railkit:balance` events on window with { remainingCredits }.
 * Add data-pill="false" to hide the floating pill and drive it from your own UI.
 */
export async function GET(req: Request) {
  const apiBase = getAppUrl(req);

  const script = `(function(){
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var el = document.currentScript || (function(){
    var s = document.querySelectorAll('script[data-project]');
    return s[s.length - 1] || null;
  })();
  var projectSlug = el ? (el.getAttribute('data-project') || '') : '';
  var apiBase = ${JSON.stringify(apiBase)};
  if (!projectSlug) { console.warn('[Tokentill] Add data-project="<your-site>" to the embed script.'); return; }
  if (el && !el.getAttribute('data-user')) console.warn('[Tokentill] No data-user set: buyers will be asked for their email. Pass the ID of your signed-in user so credits land on their account.');

  var state = {
    open: false, loading: false, checkingOut: null, error: null, data: null,
    country: (el && el.getAttribute('data-country')) || guessCountry(),
    currency: (el && el.getAttribute('data-currency')) || '',
    autoTopUp: false,
    userId: el ? (el.getAttribute('data-user') || '') : '',
    email: el ? (el.getAttribute('data-email') || '') : '',
    showPill: !el || el.getAttribute('data-pill') !== 'false'
  };

  // Buyer's country from their time zone (then browser language), used for
  // currency and regional pricing. Checkout still collects the real address.
  var TZ = {'Asia/Kolkata':'IN','Asia/Calcutta':'IN','Europe/London':'GB','Europe/Dublin':'IE','Europe/Berlin':'DE','Europe/Paris':'FR',
    'Europe/Madrid':'ES','Europe/Rome':'IT','Europe/Amsterdam':'NL','Europe/Brussels':'BE','Europe/Vienna':'AT','Europe/Lisbon':'PT',
    'Europe/Helsinki':'FI','Europe/Athens':'GR','Europe/Zurich':'CH','Europe/Stockholm':'SE','Europe/Oslo':'NO','Europe/Copenhagen':'DK',
    'Europe/Warsaw':'PL','Europe/Prague':'CZ','Europe/Kyiv':'UA','Europe/Kiev':'UA','Europe/Istanbul':'TR','Asia/Tokyo':'JP',
    'Asia/Singapore':'SG','Asia/Jakarta':'ID','Asia/Manila':'PH','Asia/Bangkok':'TH','Asia/Ho_Chi_Minh':'VN','Asia/Kuala_Lumpur':'MY',
    'Asia/Karachi':'PK','Asia/Dhaka':'BD','Asia/Colombo':'LK','Asia/Kathmandu':'NP','Asia/Dubai':'AE','Asia/Seoul':'KR','Asia/Shanghai':'CN',
    'Asia/Hong_Kong':'HK','Asia/Taipei':'TW','Australia/Sydney':'AU','Australia/Melbourne':'AU','Australia/Brisbane':'AU','Australia/Perth':'AU',
    'Pacific/Auckland':'NZ','America/Toronto':'CA','America/Vancouver':'CA','America/Sao_Paulo':'BR','America/Mexico_City':'MX',
    'America/Argentina/Buenos_Aires':'AR','America/Bogota':'CO','America/Santiago':'CL','America/Lima':'PE','Africa/Lagos':'NG',
    'Africa/Nairobi':'KE','Africa/Johannesburg':'ZA','Africa/Cairo':'EG','Africa/Accra':'GH','Africa/Casablanca':'MA'};
  var COUNTRIES = [['US','United States'],['GB','United Kingdom'],['DE','Germany'],['FR','France'],['ES','Spain'],['IT','Italy'],
    ['NL','Netherlands'],['IE','Ireland'],['CH','Switzerland'],['JP','Japan'],['AU','Australia'],['CA','Canada'],['SG','Singapore'],
    ['BR','Brazil'],['MX','Mexico'],['AR','Argentina'],['ID','Indonesia'],['PH','Philippines'],['VN','Vietnam'],['NG','Nigeria'],
    ['KE','Kenya'],['ZA','South Africa'],['PK','Pakistan'],['BD','Bangladesh'],['TR','Turkey'],['UA','Ukraine'],['AE','United Arab Emirates'],['IN','India']];
  function guessCountry(){
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (TZ[tz]) return TZ[tz];
      if (tz.indexOf('America/') === 0 || tz.indexOf('US/') === 0) return 'US';
      var lang = (navigator.language || '').split('-')[1];
      if (lang && lang.length === 2) return lang.toUpperCase();
    } catch (e) {}
    return 'US';
  }

  var root = document.getElementById('railkit-root');
  if (root) root.remove();
  root = document.createElement('div');
  root.id = 'railkit-root';
  root.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483640;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;';
  (document.body || document.documentElement).appendChild(root);

  function esc(v){ return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function money(amount, currency){
    try {
      return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : (navigator.language || 'en-US'), {
        style: 'currency', currency: currency,
        minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2
      }).format(amount);
    } catch (e) { return currency + ' ' + amount.toFixed(2); }
  }
  function lowThreshold(){
    var pr = state.data && state.data.pricing;
    if (!pr || !pr.packs || !pr.packs.length) return 0;
    return Math.max(1, Math.round(pr.packs[0].credits * 0.1));
  }
  function isLow(){
    if (!state.data || !state.userId || state.data.status === 'unregistered') return false;
    var b = Number(state.data.remainingCredits || 0);
    return b < lowThreshold();
  }
  function emit(){
    try {
      var detail = {
        remainingCredits: state.data ? Number(state.data.remainingCredits || 0) : null,
        userId: state.userId,
        low: isLow()
      };
      window.dispatchEvent(new CustomEvent('railkit:balance', { detail: detail }));
      if (detail.low) window.dispatchEvent(new CustomEvent('railkit:low_balance', { detail: detail }));
    } catch (e) {}
  }

  function fetchBalance(){
    state.loading = true; render();
    var url = apiBase + '/api/v1/balance?projectSlug=' + encodeURIComponent(projectSlug) +
      (state.userId ? '&userId=' + encodeURIComponent(state.userId) : '') +
      '&country=' + encodeURIComponent(state.country || '') + (state.currency ? '&currency=' + encodeURIComponent(state.currency) : '');
    return fetch(url).then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        state.loading = false;
        if (res.ok) {
          state.data = res.d; state.error = null;
          if (res.d.pricing) state.currency = res.d.pricing.currency;
        }
        else state.error = res.d.message || res.d.error || 'Could not load credits.';
        render(); emit();
      })
      .catch(function(){ state.loading = false; state.error = 'Could not reach the billing service.'; render(); });
  }

  function topUpThreshold(packId){
    var pr = state.data && state.data.pricing;
    var p = pr ? pr.packs.filter(function(x){ return x.id === packId; })[0] : null;
    return p ? Math.max(1, Math.round(p.credits * 0.1)) : 0;
  }

  function startCheckout(packId, planId){
    if (!state.userId && !/^[^ @]+@[^ @]+[.][^ @]+$/.test(state.email || '')) {
      state.error = 'Enter your email so we can add the credits to your account.'; render();
      var input = root.querySelector('#rk-email'); if (input) input.focus();
      return;
    }
    state.checkingOut = planId || packId; state.error = null; render();
    fetch(apiBase + '/api/v1/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectSlug: projectSlug, packId: packId, planId: planId || undefined, country: state.country, currency: state.currency,
        autoTopUpBelow: state.autoTopUp ? topUpThreshold(packId) : undefined,
        userId: state.userId || state.email, email: state.email || undefined,
        returnUrl: window.location.href.split('#')[0]
      })
    }).then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        if (res.ok && res.d.url) { window.location.href = res.d.url; return; }
        state.checkingOut = null; state.error = res.d.error || 'Checkout is unavailable right now.'; render();
      })
      .catch(function(){ state.checkingOut = null; state.error = 'Could not start checkout.'; render(); });
  }

  function render(){
    var proj = state.data && state.data.project;
    var unit = proj ? proj.creditUnitName : 'credits';
    var balance = state.data && state.userId ? Number(state.data.remainingCredits || 0) : null;
    var html = '';

    if (state.open) {
      html += '<div id="rk-backdrop" style="position:fixed;inset:0;background:rgba(15,23,42,0.45);display:flex;align-items:flex-end;justify-content:center;padding:16px;z-index:2147483641;">';
      html += '<div role="dialog" aria-modal="true" aria-label="Buy credits" style="width:100%;max-width:420px;margin:auto;background:#fff;color:#0f172a;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,0.35);overflow:hidden;">';
      html += '<div style="padding:18px 20px 14px;display:flex;align-items:center;gap:12px;border-bottom:1px solid #eef0f3;">';
      if (proj && proj.faviconUrl) html += '<img src="' + esc(proj.faviconUrl) + '" alt="" width="32" height="32" style="border-radius:8px;flex:none;" />';
      html += '<div style="flex:1;min-width:0;"><div style="font-size:15px;font-weight:600;">Buy ' + esc(unit) + '</div>';
      html += '<div style="font-size:12px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(proj ? proj.name : '') + '</div></div>';
      html += '<button id="rk-close" aria-label="Close" style="border:none;background:#f1f5f9;color:#475569;width:28px;height:28px;border-radius:8px;font-size:18px;line-height:1;cursor:pointer;">&times;</button></div>';
      html += '<div style="padding:16px 20px 20px;">';
      if (balance !== null) {
        html += '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px;"><span style="font-size:12px;color:#64748b;">Current balance</span>';
        html += '<span style="font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;">' + balance.toLocaleString() + ' ' + esc(unit) + '</span></div>';
        if (isLow() && !(state.data && state.data.autoTopUp)) {
          html += '<div style="background:#fffbeb;color:#92400e;font-size:12px;padding:8px 10px;border-radius:8px;margin:-6px 0 12px;">' + (balance === 0 ? 'You are out of ' : 'You are running low on ') + esc(unit) + '. Top up below, or turn on auto top-up so you never run out.</div>';
        }
        var fc = state.data && state.data.freeCredits;
        if (fc && fc.credits > 0 && fc.nextExpiry) {
          var daysLeft = Math.max(0, Math.ceil((Date.parse(fc.nextExpiry) - Date.now()) / 86400000));
          html += '<div style="font-size:12px;color:#047857;margin:-8px 0 12px;">Includes ' + Number(fc.credits).toLocaleString() + ' free ' + esc(unit) + ', expiring in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + '.</div>';
        }
      }
      var pricing = state.data && state.data.pricing;
      if (pricing) {
        html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;"><span style="font-size:12px;color:#64748b;">Buying from</span>';
        html += '<select id="rk-country" aria-label="Country" style="border:1px solid #cbd5e1;border-radius:8px;padding:5px 8px;font-size:12px;color:#0f172a;background:#fff;max-width:60%;">';
        var known = false;
        COUNTRIES.forEach(function(c){ if (c[0] === state.country) known = true; });
        if (!known) html += '<option value="' + esc(state.country) + '" selected>' + esc(state.country) + '</option>';
        COUNTRIES.forEach(function(c){ html += '<option value="' + c[0] + '"' + (c[0] === state.country ? ' selected' : '') + '>' + c[1] + '</option>'; });
        html += '</select></div>';
        html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">';
        html += '<span style="font-size:12px;color:#64748b;">' + (pricing.region ? 'Regional price · ' + esc(pricing.region.name) + ' · ' + pricing.region.percentOff + '% off' : 'Prices in your currency') + '</span>';
        html += '<select id="rk-currency" aria-label="Currency" style="border:1px solid #cbd5e1;border-radius:8px;padding:5px 8px;font-size:12px;font-weight:600;color:#0f172a;background:#fff;">';
        pricing.currencies.forEach(function(c){
          if (pricing.country === 'IN' && c !== 'inr') return;
          html += '<option value="' + c + '"' + (c === pricing.currency ? ' selected' : '') + '>' + c.toUpperCase() + '</option>';
        });
        html += '</select></div>';
      }
      if (!state.userId) {
        html += '<label for="rk-email" style="display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;">Your email</label>';
        html += '<input id="rk-email" type="email" autocomplete="email" placeholder="you@example.com" value="' + esc(state.email) + '" style="box-sizing:border-box;width:100%;border:1px solid #cbd5e1;border-radius:10px;padding:9px 12px;font-size:14px;margin-bottom:12px;color:#0f172a;" />';
      }
      if (state.error) html += '<div style="background:#fef2f2;color:#b91c1c;font-size:12px;padding:8px 10px;border-radius:8px;margin-bottom:10px;">' + esc(state.error) + '</div>';
      if (!proj) {
        html += '<div style="padding:20px 0;text-align:center;font-size:13px;color:#64748b;">Loading…</div>';
      } else {
        var pl = (pricing && pricing.plans) || [];
        if (pl.length) {
          html += '<div style="font-size:12px;font-weight:600;color:#334155;margin:2px 0 6px;">Monthly plans</div>';
          pl.forEach(function(p){
            var busyP = state.checkingOut === p.id;
            html += '<button data-plan="' + esc(p.id) + '"' + (state.checkingOut ? ' disabled' : '') + ' style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;background:#eef2ff;border:1px solid #c7d2fe;border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;color:#0f172a;">';
            html += '<span><span style="display:block;font-size:14px;font-weight:600;">' + esc(p.name) + '</span>';
            html += '<span style="display:block;font-size:12px;color:#4338ca;">' + Number(p.monthlyCredits).toLocaleString() + ' ' + esc(unit) + ' every month</span></span>';
            html += '<span style="font-size:14px;font-weight:600;white-space:nowrap;">' + (busyP ? 'Redirecting…' : money(p.finalAmount, p.currency.toUpperCase()) + '/mo') + '</span></button>';
          });
          html += '<div style="font-size:12px;font-weight:600;color:#334155;margin:10px 0 6px;">One-time packs</div>';
        }
        var qp = (pricing && pricing.packs) || [];
        qp.forEach(function(pack){
          var busy = state.checkingOut === pack.id;
          html += '<button data-pack="' + esc(pack.id) + '"' + (state.checkingOut ? ' disabled' : '') + ' style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;color:#0f172a;opacity:' + (state.checkingOut && !busy ? '0.5' : '1') + ';">';
          html += '<span><span style="display:block;font-size:14px;font-weight:600;">' + Number(pack.credits).toLocaleString() + ' ' + esc(unit) + '</span>';
          html += '<span style="display:block;font-size:12px;color:#64748b;">' + esc(pack.name) + '</span></span>';
          html += '<span style="text-align:right;white-space:nowrap;">';
          if (pack.finalAmount < pack.amount) html += '<span style="display:block;font-size:11px;color:#94a3b8;text-decoration:line-through;">' + money(pack.amount, pack.currency.toUpperCase()) + '</span>';
          html += '<span style="font-size:14px;font-weight:600;">' + (busy ? 'Redirecting…' : money(pack.finalAmount, pack.currency.toUpperCase())) + '</span></span></button>';
        });
        if (pricing && pricing.autoTopUpAvailable) {
          html += '<label style="display:flex;gap:8px;align-items:flex-start;font-size:12px;color:#334155;margin:4px 0 2px;cursor:pointer;"><input id="rk-autotopup" type="checkbox"' + (state.autoTopUp ? ' checked' : '') + ' style="margin-top:2px;" />';
          html += '<span>Auto top-up: save my card and buy the same pack again when my balance drops below 10% of it. Turn off any time.</span></label>';
        } else if (pricing && pricing.currency === 'inr') {
          html += '<div style="font-size:11px;color:#94a3b8;margin-top:4px;">Auto top-up isn&#39;t offered on INR: Indian cards need an RBI e-mandate for saved-card charges.</div>';
        }
        if (state.data && state.data.autoTopUp) {
          html += '<div style="font-size:11px;color:#047857;margin-top:6px;">Auto top-up is on: ' + Number(state.data.autoTopUp.credits).toLocaleString() + ' ' + esc(unit) + ' when below ' + Number(state.data.autoTopUp.thresholdCredits).toLocaleString() + '.</div>';
        }
      }
      html += '<div style="margin-top:6px;font-size:11px;color:#94a3b8;text-align:center;">Secure payment by Stripe · Billing by Tokentill</div>';
      html += '</div></div></div>';
    }

    if (state.showPill) {
      var label = balance !== null ? balance.toLocaleString() + ' ' + unit : 'Buy ' + unit;
      html += '<button id="rk-pill" style="display:inline-flex;align-items:center;gap:8px;background:#0f172a;color:#fff;border:none;border-radius:9999px;padding:10px 16px;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(15,23,42,0.25);">';
      html += '<span style="width:7px;height:7px;border-radius:9999px;background:' + (balance === 0 ? '#f87171' : isLow() ? '#fbbf24' : '#34d399') + ';"></span>' + esc(label) + '</button>';
    }

    root.innerHTML = html;
    var pill = root.querySelector('#rk-pill');
    if (pill) pill.onclick = function(){ api.open(); };
    var close = root.querySelector('#rk-close');
    if (close) close.onclick = function(){ api.close(); };
    var back = root.querySelector('#rk-backdrop');
    if (back) back.onclick = function(e){ if (e.target === back) api.close(); };
    var emailInput = root.querySelector('#rk-email');
    if (emailInput) emailInput.oninput = function(){ state.email = emailInput.value.trim(); };
    var ctry = root.querySelector('#rk-country');
    if (ctry) ctry.onchange = function(){ state.country = ctry.value; state.currency = ''; fetchBalance(); };
    var cur = root.querySelector('#rk-currency');
    if (cur) cur.onchange = function(){ state.currency = cur.value; fetchBalance(); };
    var at = root.querySelector('#rk-autotopup');
    if (at) at.onchange = function(){ state.autoTopUp = at.checked; };
    Array.prototype.forEach.call(root.querySelectorAll('[data-plan]'), function(b){
      b.onclick = function(){ var id = b.getAttribute('data-plan'); if (id) { state.checkingOut = id; startCheckout('', id); } };
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-pack]'), function(b){
      b.onclick = function(){ var id = b.getAttribute('data-pack'); if (id) startCheckout(id); };
    });
  }

  var api = {
    open: function(){ state.open = true; render(); fetchBalance(); },
    close: function(){ state.open = false; render(); },
    refresh: function(){ return fetchBalance(); },
    setUser: function(id, email){ state.userId = id || ''; state.email = email || ''; state.data = null; return fetchBalance(); },
    getBalance: function(){ return state.data ? Number(state.data.remainingCredits || 0) : null; }
  };
  window.Tokentill = api;
  window.RailKit = api; // old name, kept for existing embeds
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && state.open) api.close(); });
  fetchBalance();
})();`;

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
