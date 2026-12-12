import { NextResponse } from "next/server";
import { getAppUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const origin = getAppUrl(req);

  const script = `(function(){
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var currentScript = document.currentScript || (function(){
    var scripts = document.querySelectorAll('script[data-project]');
    return scripts[scripts.length - 1] || null;
  })();
  var projectSlug = currentScript ? (currentScript.getAttribute('data-project') || '') : '';
  var userId = currentScript ? (currentScript.getAttribute('data-user') || '') : '';
  var userEmail = currentScript ? (currentScript.getAttribute('data-email') || '') : '';
  var apiBase = ${JSON.stringify(origin)};

  if (!projectSlug) {
    console.warn('[RailKit] Missing data-project attribute on embed script.');
    return;
  }

  var EXISTING = document.getElementById('railkit-embed-root');
  if (EXISTING) EXISTING.remove();

  var root = document.createElement('div');
  root.id = 'railkit-embed-root';
  root.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483640;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;';
  document.body.appendChild(root);

  var state = {
    open: false,
    loading: true,
    checkingOut: null,
    region: 'US',
    userId: userId || 'user_demo',
    email: userEmail || '',
    data: null,
    error: null
  };

  function esc(str){
    return String(str == null ? '' : str)
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;');
  }

  function formatPackPrice(pack, region, pppPct){
    if (region === 'EU') return '€' + Number(pack.priceEur || 0).toFixed(0);
    if (region === 'IN') {
      var discounted = Math.round(Number(pack.priceInr || 0) * (1 - (pppPct || 40) / 100));
      return '₹' + discounted.toLocaleString('en-IN');
    }
    return '$' + Number(pack.priceUsd || 0).toFixed(0);
  }

  function fetchBalance(){
    state.loading = true;
    state.error = null;
    render();
    var url = apiBase + '/api/v1/balance?projectSlug=' + encodeURIComponent(projectSlug) + '&userId=' + encodeURIComponent(state.userId);
    fetch(url)
      .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        state.loading = false;
        if (!res.ok) {
          state.error = res.d.message || res.d.error || 'Could not load credits';
        } else {
          state.data = res.d;
        }
        render();
      })
      .catch(function(){
        state.loading = false;
        state.error = 'Network error loading RailKit credits';
        render();
      });
  }

  function startCheckout(packId){
    state.checkingOut = packId;
    state.error = null;
    render();
    fetch(apiBase + '/api/v1/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectSlug: projectSlug,
        packId: packId,
        region: state.region,
        userId: state.userId,
        email: state.email || undefined
      })
    })
      .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, d: d }; }); })
      .then(function(res){
        state.checkingOut = null;
        if (res.ok && res.d.url) {
          window.open(res.d.url, '_blank', 'noopener,noreferrer');
        } else {
          state.error = res.d.error || 'Checkout failed';
        }
        render();
      })
      .catch(function(){
        state.checkingOut = null;
        state.error = 'Failed to initiate Stripe Checkout';
        render();
      });
  }

  function render(){
    var proj = state.data && state.data.project;
    var balance = state.data ? Number(state.data.remainingCredits || 0) : null;
    var unit = proj ? proj.creditUnitName : 'AI Credits';

    var pillLabel = balance !== null
      ? balance.toLocaleString() + ' ' + unit + ' · Buy'
      : 'Buy AI Credits';

    var html = '';

    if (state.open) {
      html += '<div style="position:fixed;inset:0;background:rgba(2,6,23,0.68);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;z-index:2147483641;" id="rk-backdrop">';
      html += '<div style="width:100%;max-width:440px;background:#0b101b;border:1px solid rgba(148,163,184,0.18);border-radius:16px;color:#f1f5f9;box-shadow:0 24px 64px rgba(0,0,0,0.75);overflow:hidden;" id="rk-modal">';

      // Header
      html += '<div style="padding:18px 20px;border-bottom:1px solid rgba(148,163,184,0.12);display:flex;align-items:center;justify-content:space-between;gap:12px;">';
      html += '<div style="display:flex;align-items:center;gap:10px;min-width:0;">';
      if (proj && proj.faviconUrl) {
        html += '<img src="' + esc(proj.faviconUrl) + '" alt="" style="width:28px;height:28px;border-radius:8px;background:#111827;border:1px solid rgba(255,255,255,0.08);" />';
      }
      html += '<div style="min-width:0;">';
      html += '<div style="font-size:14px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(proj ? proj.name : projectSlug) + '</div>';
      html += '<div style="font-size:11px;color:#94a3b8;">' + esc(proj ? proj.domain : 'AI Token Credits') + '</div>';
      html += '</div></div>';
      html += '<button id="rk-close" style="background:transparent;border:none;color:#94a3b8;font-size:20px;line-height:1;cursor:pointer;padding:4px 8px;">&times;</button>';
      html += '</div>';

      // Body
      html += '<div style="padding:18px 20px;">';
      html += '<div style="display:flex;align-items:center;justify-content:space-between;background:#111827;border:1px solid rgba(148,163,184,0.12);border-radius:10px;padding:12px 14px;margin-bottom:14px;">';
      html += '<div><div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.05em;">Balance (' + esc(state.userId) + ')</div>';
      html += '<div style="font-size:20px;font-weight:700;color:#fff;margin-top:2px;">' + (balance !== null ? balance.toLocaleString() : '—') + ' <span style="font-size:12px;font-weight:500;color:#818cf8;">' + esc(unit) + '</span></div></div>';
      html += '<div style="display:flex;gap:4px;">';
      ['US','EU','IN'].forEach(function(r){
        var active = state.region === r;
        html += '<button data-region="' + r + '" style="padding:4px 8px;font-size:11px;font-weight:600;border-radius:6px;cursor:pointer;border:1px solid ' + (active ? '#6366f1' : 'rgba(148,163,184,0.2)') + ';background:' + (active ? 'rgba(99,102,241,0.2)' : 'transparent') + ';color:' + (active ? '#c7d2fe' : '#94a3b8') + ';">' + r + '</button>';
      });
      html += '</div></div>';

      if (state.error) {
        html += '<div style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#fca5a5;font-size:12px;padding:8px 12px;border-radius:8px;margin-bottom:12px;">' + esc(state.error) + '</div>';
      }

      if (state.loading && !proj) {
        html += '<div style="text-align:center;padding:24px;font-size:13px;color:#94a3b8;">Loading credit packs...</div>';
      } else if (proj && proj.packs) {
        html += '<div style="display:flex;flex-direction:column;gap:8px;">';
        proj.packs.forEach(function(pack){
          var busy = state.checkingOut === pack.id;
          html += '<div style="display:flex;align-items:center;justify-content:space-between;background:#111827;border:1px solid rgba(148,163,184,0.14);border-radius:10px;padding:12px 14px;">';
          html += '<div>';
          html += '<div style="font-size:13px;font-weight:600;color:#fff;">' + esc(pack.name) + '</div>';
          html += '<div style="font-size:12px;color:#94a3b8;">' + Number(pack.credits).toLocaleString() + ' ' + esc(unit) + '</div>';
          html += '</div>';
          html += '<button data-pack="' + esc(pack.id) + '" ' + (busy ? 'disabled' : '') + ' style="background:#6366f1;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;opacity:' + (busy ? '0.6' : '1') + ';">' + (busy ? 'Opening...' : formatPackPrice(pack, state.region, proj.geoPppDiscountPercent) + ' →') + '</button>';
          html += '</div>';
        });
        html += '</div>';
      }

      html += '<div style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#64748b;">';
      html += '<span>Secured by Stripe · Powered by RailKit</span>';
      if (state.data && state.data.topupUrl) {
        html += '<a href="' + esc(state.data.topupUrl) + '" target="_blank" rel="noopener noreferrer" style="color:#818cf8;text-decoration:none;">Full Portal ↗</a>';
      }
      html += '</div>';
      html += '</div></div></div>';
    }

    html += '<button id="rk-pill" style="display:inline-flex;align-items:center;gap:8px;background:linear-gradient(135deg,#4f46e5,#6366f1);color:#fff;border:1px solid rgba(255,255,255,0.18);border-radius:9999px;padding:10px 16px;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 10px 30px rgba(79,70,229,0.45);">';
    html += '<span style="width:8px;height:8px;border-radius:9999px;background:#34d399;display:inline-block;"></span>';
    html += '<span>' + esc(pillLabel) + '</span>';
    html += '</button>';

    root.innerHTML = html;

    var pill = root.querySelector('#rk-pill');
    if (pill) {
      pill.addEventListener('click', function(){
        state.open = !state.open;
        if (state.open) fetchBalance();
        else render();
      });
    }
    var closeBtn = root.querySelector('#rk-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function(){
        state.open = false;
        render();
      });
    }
    var backdrop = root.querySelector('#rk-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', function(e){
        if (e.target === backdrop) {
          state.open = false;
          render();
        }
      });
    }
    var regionBtns = root.querySelectorAll('[data-region]');
    regionBtns.forEach(function(btn){
      btn.addEventListener('click', function(){
        state.region = btn.getAttribute('data-region') || 'US';
        render();
      });
    });
    var packBtns = root.querySelectorAll('[data-pack]');
    packBtns.forEach(function(btn){
      btn.addEventListener('click', function(){
        var pid = btn.getAttribute('data-pack');
        if (pid) startCheckout(pid);
      });
    });
  }

  fetchBalance();
})();`;

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}
