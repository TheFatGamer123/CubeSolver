// Reusable custom tooltip manager for CubeSolver.
//
// Add `data-tooltip="Label"` to any control. Optional:
//   data-tooltip-key="Space"     -> small shortcut badge inside the bubble
//   data-tooltip-placement="bottom" -> preferred side (defaults to top)
//
// The tooltip lives in a body-level portal (`#tooltip-layer`) so no clipping
// container can cut it off. It shows after a short hover delay or immediately
// on keyboard (:focus-visible) focus, flips top/bottom to stay inside the
// window and any clipping ancestor (such as the cube stage), and hides
// instantly on pointer down, click, scroll, Escape or when the cube is orbited.

const SHOW_DELAY = 280;
const GAP = 8;
const EDGE = 8;
const TRIGGER_SELECTOR = '[data-tooltip]';

export function createTooltips(options = {}) {
  const doc = options.document || document;
  const win = doc.defaultView || window;
  const delay = Number.isFinite(options.delay) ? Math.max(0, options.delay) : SHOW_DELAY;
  if (!doc.body) return { hide() {}, hideNow() {}, refresh() {}, destroy() {} };

  const layer = doc.createElement('div');
  layer.className = 'tooltip-layer';
  layer.id = 'tooltip-layer';
  layer.setAttribute('aria-hidden', 'true');

  const tip = doc.createElement('div');
  tip.className = 'tooltip';
  tip.id = 'tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.dataset.placement = 'top';

  const textEl = doc.createElement('span');
  textEl.className = 'tooltip-text';
  const keyEl = doc.createElement('kbd');
  keyEl.className = 'tooltip-key';
  keyEl.hidden = true;
  tip.append(textEl, keyEl);
  layer.appendChild(tip);
  doc.body.appendChild(layer);

  let activeTrigger = null;
  let hoverTrigger = null;
  let focusTrigger = null;
  let pendingTrigger = null;
  let showTimer = 0;

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  function closestTrigger(node) {
    const el = node && node.nodeType === 1 ? node : node?.parentElement;
    if (!el || typeof el.closest !== 'function') return null;
    const trigger = el.closest(TRIGGER_SELECTOR);
    return trigger && doc.body.contains(trigger) ? trigger : null;
  }

  function tooltipLabel(trigger) {
    const label = trigger.getAttribute('data-tooltip');
    return label ? label.trim() : '';
  }

  function viewportBounds() {
    return {
      left: EDGE,
      top: EDGE,
      right: Math.max(EDGE, win.innerWidth - EDGE),
      bottom: Math.max(EDGE, win.innerHeight - EDGE),
    };
  }

  // Clip bounds of overflow-hidden/clipping ancestors (cube stage, cards, …).
  function clippingBounds(trigger, base) {
    const bounds = { ...base };
    for (let node = trigger.parentElement; node && node !== doc.body && node !== doc.documentElement; node = node.parentElement) {
      const cs = win.getComputedStyle(node);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const r = node.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      bounds.left = Math.max(bounds.left, r.left);
      bounds.top = Math.max(bounds.top, r.top);
      bounds.right = Math.min(bounds.right, r.right);
      bounds.bottom = Math.min(bounds.bottom, r.bottom);
    }
    return bounds;
  }

  function computePosition(trigger, width, height) {
    const r = trigger.getBoundingClientRect();
    const view = viewportBounds();
    const clip = clippingBounds(trigger, view);
    const preferred = trigger.getAttribute('data-tooltip-placement') === 'bottom' ? 'bottom' : 'top';
    const order = preferred === 'bottom' ? ['bottom', 'top'] : ['top', 'bottom'];

    const place = (placement, bounds) => {
      const maxX = Math.max(bounds.left, bounds.right - width);
      const x = clamp(r.left + r.width / 2 - width / 2, bounds.left, maxX);
      const y = placement === 'top' ? r.top - GAP - height : r.bottom + GAP;
      const fit = x >= bounds.left - 0.5 && x + width <= bounds.right + 0.5
        && y >= bounds.top - 0.5 && y + height <= bounds.bottom + 0.5;
      return { placement, x, y, fit };
    };

    // Prefer the side that also stays inside clipping ancestors, so a bubble
    // anchored in the cube stage stays within the viewer instead of visually
    // escaping over the top bar. The portal prevents real clipping.
    const clipCanHold = clip.right - clip.left >= width - 0.5
      && clip.bottom - clip.top >= height + GAP;
    if (clipCanHold) {
      for (const placement of order) {
        const c = place(placement, clip);
        if (c.fit) return c;
      }
    }

    // Otherwise flip top <-> bottom to stay inside the window.
    for (const placement of order) {
      const c = place(placement, view);
      if (c.fit) return c;
    }

    // Last resort: pick the roomier vertical side and clamp into the viewport.
    const roomTop = r.top - view.top;
    const roomBottom = view.bottom - r.bottom;
    let placement = order[0];
    if (placement === 'top' && roomTop < height + GAP && roomBottom > roomTop) placement = 'bottom';
    else if (placement === 'bottom' && roomBottom < height + GAP && roomTop > roomBottom) placement = 'top';
    const fallback = place(placement, view);
    fallback.y = clamp(fallback.y, view.top, Math.max(view.top, view.bottom - height));
    fallback.x = clamp(fallback.x, view.left, Math.max(view.left, view.right - width));
    return fallback;
  }

  function show(trigger) {
    if (!trigger || !trigger.isConnected) return;
    const label = tooltipLabel(trigger);
    if (!label) return;
    const key = (trigger.getAttribute('data-tooltip-key') || '').trim();
    activeTrigger = trigger;
    textEl.textContent = label;
    keyEl.textContent = key;
    keyEl.hidden = !key;
    tip.classList.remove('is-instant', 'is-visible');

    // Measure in the hidden state, then place and commit before animating in.
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const pos = computePosition(trigger, width, height);
    tip.dataset.placement = pos.placement;
    tip.style.left = `${Math.round(pos.x)}px`;
    tip.style.top = `${Math.round(pos.y)}px`;
    void tip.offsetWidth;
    tip.classList.add('is-visible');
  }

  // Animated hide (used when the pointer/focus leaves normally).
  function hide() {
    clearTimeout(showTimer);
    showTimer = 0;
    pendingTrigger = null;
    if (!activeTrigger && !tip.classList.contains('is-visible')) return;
    activeTrigger = null;
    tip.classList.remove('is-instant', 'is-visible');
  }

  // Instant hide (clicks, dragging, scrolling, Escape, window changes).
  function hideNow() {
    // Skip the forced reflow when nothing is showing or pending.
    const wasActive = Boolean(activeTrigger || pendingTrigger || hoverTrigger || focusTrigger || showTimer || tip.classList.contains('is-visible'));
    clearTimeout(showTimer);
    showTimer = 0;
    pendingTrigger = null;
    hoverTrigger = null;
    focusTrigger = null;
    activeTrigger = null;
    if (!wasActive) return;
    tip.classList.add('is-instant');
    tip.classList.remove('is-visible');
    void tip.offsetWidth;
    tip.classList.remove('is-instant');
  }

  function scheduleShow(trigger) {
    clearTimeout(showTimer);
    pendingTrigger = trigger;
    showTimer = win.setTimeout(() => {
      showTimer = 0;
      if (pendingTrigger !== trigger) return;
      pendingTrigger = null;
      if (!trigger.isConnected) return;
      if (hoverTrigger !== trigger && focusTrigger !== trigger) return;
      show(trigger);
    }, delay);
  }

  function onMouseOver(e) {
    const trigger = closestTrigger(e.target);
    if (!trigger || hoverTrigger === trigger) return;
    hoverTrigger = trigger;
    if (!tooltipLabel(trigger)) return;
    if (activeTrigger && activeTrigger !== trigger) {
      clearTimeout(showTimer);
      showTimer = 0;
      pendingTrigger = null;
      activeTrigger = null;
      tip.classList.remove('is-visible');
    }
    scheduleShow(trigger);
  }

  function onMouseOut(e) {
    const trigger = closestTrigger(e.target);
    if (!trigger) return;
    const rt = e.relatedTarget;
    if (rt && rt.nodeType && trigger.contains(rt)) return;
    if (hoverTrigger === trigger) hoverTrigger = null;
    if (pendingTrigger === trigger) {
      clearTimeout(showTimer);
      showTimer = 0;
      pendingTrigger = null;
    }
    if (activeTrigger === trigger && focusTrigger !== trigger) hide();
  }

  function onFocusIn(e) {
    const trigger = closestTrigger(e.target);
    if (!trigger) return;
    if (!trigger.matches(':focus-visible')) return;
    focusTrigger = trigger;
    if (pendingTrigger === trigger) {
      clearTimeout(showTimer);
      showTimer = 0;
      pendingTrigger = null;
    }
    if (!tooltipLabel(trigger)) return;
    if (activeTrigger === trigger && tip.classList.contains('is-visible')) return;
    show(trigger);
  }

  function onFocusOut(e) {
    const trigger = closestTrigger(e.target);
    if (!trigger) return;
    const rt = e.relatedTarget;
    if (rt && rt.nodeType && trigger.contains(rt)) return;
    if (focusTrigger === trigger) focusTrigger = null;
    if (pendingTrigger === trigger) {
      clearTimeout(showTimer);
      showTimer = 0;
      pendingTrigger = null;
    }
    if (activeTrigger === trigger && hoverTrigger !== trigger) hide();
  }

  function refresh(trigger) {
    if (!trigger || trigger !== activeTrigger) return;
    if (!trigger.isConnected || !tooltipLabel(trigger)) {
      hideNow();
      return;
    }
    const label = tooltipLabel(trigger);
    const key = (trigger.getAttribute('data-tooltip-key') || '').trim();
    textEl.textContent = label;
    keyEl.textContent = key;
    keyEl.hidden = !key;
    const pos = computePosition(trigger, tip.offsetWidth, tip.offsetHeight);
    tip.dataset.placement = pos.placement;
    tip.style.left = `${Math.round(pos.x)}px`;
    tip.style.top = `${Math.round(pos.y)}px`;
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') hideNow();
  }

  const observer = new MutationObserver(() => {
    if (activeTrigger && !activeTrigger.isConnected) hideNow();
    else if (pendingTrigger && !pendingTrigger.isConnected) {
      clearTimeout(showTimer);
      showTimer = 0;
      pendingTrigger = null;
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true });

  doc.addEventListener('mouseover', onMouseOver, true);
  doc.addEventListener('mouseout', onMouseOut, true);
  doc.addEventListener('focusin', onFocusIn, true);
  doc.addEventListener('focusout', onFocusOut, true);
  doc.addEventListener('pointerdown', hideNow, true);
  doc.addEventListener('click', hideNow, true);
  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('scroll', hideNow, true);
  win.addEventListener('wheel', hideNow, { capture: true, passive: true });
  win.addEventListener('resize', hideNow);
  win.addEventListener('blur', hideNow);

  function destroy() {
    observer.disconnect();
    clearTimeout(showTimer);
    doc.removeEventListener('mouseover', onMouseOver, true);
    doc.removeEventListener('mouseout', onMouseOut, true);
    doc.removeEventListener('focusin', onFocusIn, true);
    doc.removeEventListener('focusout', onFocusOut, true);
    doc.removeEventListener('pointerdown', hideNow, true);
    doc.removeEventListener('click', hideNow, true);
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('scroll', hideNow, true);
    win.removeEventListener('wheel', hideNow, { capture: true });
    win.removeEventListener('resize', hideNow);
    win.removeEventListener('blur', hideNow);
    layer.remove();
  }

  return { hide, hideNow, refresh, destroy };
}
