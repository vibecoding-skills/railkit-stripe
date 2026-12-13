import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * RailKit drop-in widget.
 *
 *   <script src="https://<railkit>/api/embed.js"
 *           data-project="your-site" data-user="USER_ID" data-email="optional" async></script>
 *
 * Renders a credit balance pill + "Buy credits" sheet and exposes a small API:
 *   window.RailKit.open()          open the purchase sheet
 *   window.RailKit.refresh()       re-fetch the balance (call after metered usage)
 *   window.RailKit.setUser(id, email?)  switch the signed-in user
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
  if (!projectSlug) { console.warn('[RailKit] Add data-project="<your-site>" to the embed script.'); return; }
  if (el && !el.getAttribute('data-user')) console.warn('[RailKit] No data-user set: buyers will be asked for their email. Pass the ID of your signed-in user so credits land on their account.');

  var state = {
    open: false, loading: false, checkingOut: null, error: null, data: null,
    region: guessRegion(),
    userId: el ? (el.getAttribute('data-user') || '') : '',
    email: el ? (el.getAttribute('data-email') || '') : '',
    showPill: !el || el.getAttribute('data-pill') !== 'false'
  };

  function guessRegion(){
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (tz.indexOf('Asia/Kolkata') === 0 || tz.indexOf('Asia/Calcutta') === 0) return 'IN';
      if (tz.indexOf('Europe/') === 0) return 'EU';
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
      return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
        style: 'currency', currency: currency,
        minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2
      }).format(amount);
    } catch (e) { return currency + ' ' + amount.toFixed(2); }
  }
  function packPrice(pack, region, ppp){
    if (region === 'EU') return money(Number(pack.priceEur || 0), 'EUR');
    if (region === 'IN') return money(Math.round(Number(pack.priceInr || 0) * (1 - (ppp || 0) / 100)), 'INR');
    return money(Number(pack.priceUsd || 0), 'USD');
  }
  function emit(){
    try {
      window.dispatchEvent(new CustomEvent('railkit:balance', { detail: {
        remainingCredits: state.data ? Number(state.data.remainingCredits || 0) : null,
        userId: state.userId
      }}));
    } catch (e) {}
  }

  function fetchBalance(){
    state.loading = true; render();
    var url = apiBase + '/api/v1/balance?projectSlug=' + encodeURIComponent(projectSlug) +
      (state.userId ? '&userId=' + encodeURIComponent(state.userId) : '');
    return fetch(url).then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        state.loading = false;
        if (res.ok) { state.data = res.d; state.error = null; }
        else state.error = res.d.message || res.d.error || 'Could not load credits.';
        render(); emit();
      })
      .catch(function(){ state.loading = false; state.error = 'Could not reach the billing service.'; render(); });
  }

  function startCheckout(packId){
    if (!state.userId && !/^[^ @]+@[^ @]+[.][^ @]+$/.test(state.email || '')) {
      state.error = 'Enter your email so we can add the credits to your account.'; render();
      var input = root.querySelector('#rk-email'); if (input) input.focus();
      return;
    }
    state.checkingOut = packId; state.error = null; render();
    fetch(apiBase + '/api/v1/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectSlug: projectSlug, packId: packId, region: state.region,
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
      }
      html += '<div role="radiogroup" aria-label="Currency" style="display:flex;gap:4px;background:#f1f5f9;padding:3px;border-radius:10px;margin-bottom:12px;">';
      [['US','USD'],['EU','EUR'],['IN','INR']].forEach(function(r){
        var on = state.region === r[0];
        html += '<button data-region="' + r[0] + '" role="radio" aria-checked="' + on + '" style="flex:1;border:none;padding:6px 0;font-size:12px;font-weight:600;border-radius:8px;cursor:pointer;background:' + (on ? '#fff' : 'transparent') + ';color:' + (on ? '#0f172a' : '#64748b') + ';box-shadow:' + (on ? '0 1px 2px rgba(15,23,42,0.12)' : 'none') + ';">' + r[1] + '</button>';
      });
      html += '</div>';
      if (!state.userId) {
        html += '<label for="rk-email" style="display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:4px;">Your email</label>';
        html += '<input id="rk-email" type="email" autocomplete="email" placeholder="you@example.com" value="' + esc(state.email) + '" style="box-sizing:border-box;width:100%;border:1px solid #cbd5e1;border-radius:10px;padding:9px 12px;font-size:14px;margin-bottom:12px;color:#0f172a;" />';
      }
      if (state.error) html += '<div style="background:#fef2f2;color:#b91c1c;font-size:12px;padding:8px 10px;border-radius:8px;margin-bottom:10px;">' + esc(state.error) + '</div>';
      if (!proj) {
        html += '<div style="padding:20px 0;text-align:center;font-size:13px;color:#64748b;">Loading…</div>';
      } else {
        proj.packs.forEach(function(pack){
          var busy = state.checkingOut === pack.id;
          html += '<button data-pack="' + esc(pack.id) + '"' + (state.checkingOut ? ' disabled' : '') + ' style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;color:#0f172a;opacity:' + (state.checkingOut && !busy ? '0.5' : '1') + ';">';
          html += '<span><span style="display:block;font-size:14px;font-weight:600;">' + Number(pack.credits).toLocaleString() + ' ' + esc(unit) + '</span>';
          html += '<span style="display:block;font-size:12px;color:#64748b;">' + esc(pack.name) + (state.region === 'IN' && proj.geoPppDiscountPercent ? ' · ' + proj.geoPppDiscountPercent + '% regional discount' : '') + '</span></span>';
          html += '<span style="font-size:14px;font-weight:600;white-space:nowrap;">' + (busy ? 'Redirecting…' : packPrice(pack, state.region, proj.geoPppDiscountPercent)) + '</span></button>';
        });
      }
      html += '<div style="margin-top:6px;font-size:11px;color:#94a3b8;text-align:center;">Secure payment by Stripe · Billing by RailKit</div>';
      html += '</div></div></div>';
    }

    if (state.showPill) {
      var label = balance !== null ? balance.toLocaleString() + ' ' + unit : 'Buy ' + unit;
      html += '<button id="rk-pill" style="display:inline-flex;align-items:center;gap:8px;background:#0f172a;color:#fff;border:none;border-radius:9999px;padding:10px 16px;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(15,23,42,0.25);">';
      html += '<span style="width:7px;height:7px;border-radius:9999px;background:' + (balance === 0 ? '#f87171' : '#34d399') + ';"></span>' + esc(label) + '</button>';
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
    Array.prototype.forEach.call(root.querySelectorAll('[data-region]'), function(b){
      b.onclick = function(){ state.region = b.getAttribute('data-region') || 'US'; render(); };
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
  window.RailKit = api;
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
