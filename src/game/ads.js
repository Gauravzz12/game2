// Rewarded Ad Hook — pluggable provider ready for Capacitor AdMob.
// On native builds with a registered bridge (window.__AD_PROVIDER__ or
// window.Capacitor.Plugins.AdMob), delegates to the real SDK.
// On web/dev builds, renders a short simulated rewarded preview so every
// reward flow (2× Skulls, Supply Crate, Last Stand Revive) is testable cleanly.

const PREVIEW_SECONDS = 2;

let activePreview = null;

export function hasRealAdProvider() {
  return Boolean(
    window.__AD_PROVIDER__?.showRewarded
    || window.Capacitor?.Plugins?.AdMob?.showRewardVideoAd
  );
}

/**
 * Show an optional rewarded ad placement.
 * Resolves to `{ rewarded: true, placement }` only when completed.
 * Never throws; cancellation returns `{ rewarded: false, cancelled: true }`.
 */
export function showRewardedAd(placement, { title = 'Sponsor Preview', rewardLabel = 'Reward' } = {}) {
  if (window.__AD_PROVIDER__?.showRewarded) {
    return Promise.resolve(window.__AD_PROVIDER__.showRewarded(placement, { title, rewardLabel }))
      .then((ok) => ({ rewarded: Boolean(ok), placement }))
      .catch(() => ({ rewarded: false, error: true }));
  }

  if (activePreview) return Promise.resolve({ rewarded: false, busy: true });

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'gd-ad-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);

    const card = document.createElement('div');
    card.className = 'gd-ad-card';
    card.innerHTML = `
      <div class="gd-ad-tag">AD PREVIEW</div>
      <div class="gd-ad-title">${escapeHtml(title)}</div>
      <div class="gd-ad-reward">Reward: <strong>${escapeHtml(rewardLabel)}</strong></div>
      <div class="gd-ad-bar"><div class="gd-ad-bar-fill"></div></div>
      <div class="gd-ad-foot">
        <span class="gd-ad-count">Granting in ${PREVIEW_SECONDS}s…</span>
        <button type="button" class="gd-btn gd-btn-small gd-ad-cancel">Cancel</button>
      </div>
    `;
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const fill = card.querySelector('.gd-ad-bar-fill');
    const count = card.querySelector('.gd-ad-count');
    const cancelBtn = card.querySelector('.gd-ad-cancel');

    let done = false;
    let remaining = PREVIEW_SECONDS;
    const startMs = performance.now();
    const totalMs = PREVIEW_SECONDS * 1000;

    const cleanup = (result) => {
      if (done) return;
      done = true;
      clearInterval(tick);
      clearTimeout(finishTimer);
      overlay.remove();
      activePreview = null;
      resolve(result);
    };

    const tick = setInterval(() => {
      const elapsed = performance.now() - startMs;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      if (fill) fill.style.width = `${pct}%`;
      remaining = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      if (count) count.textContent = remaining > 0 ? `Granting in ${remaining}s…` : 'Claiming…';
    }, 60);

    const finishTimer = setTimeout(() => cleanup({ rewarded: true, placement, simulated: true }), totalMs);
    cancelBtn?.addEventListener('click', () => cleanup({ rewarded: false, cancelled: true }));
    activePreview = cleanup;
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
