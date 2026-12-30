'use client';

import { useEffect } from 'react';

const SELECTOR = '[data-landing-enter]';
type Kind = 'reveal' | 'mask';

function forEachTarget(node: Node, visit: (element: HTMLElement) => void) {
  if (!(node instanceof HTMLElement)) return;
  if (node.matches(SELECTOR)) visit(node);
  node.querySelectorAll<HTMLElement>(SELECTOR).forEach(visit);
}

/**
 * Optional progressive motion. Landing content is rendered visibly by CSS;
 * neither a browser without IntersectionObserver nor a reduced-motion or
 * narrow/coarse-pointer device needs subscriptions. Reveal wrappers stay plain markup and do not schedule one
 * React update per intersection. Only the two thresholds have observers.
 */
export default function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-landing-motion-root]');
    if (!root || typeof IntersectionObserver === 'undefined' || typeof window.matchMedia !== 'function') return;

    // Keep mobile navigation and demos static, even when device motion is enabled.
    // Their real controls remain interactive and all marketing text is visible.
    const media = window.matchMedia('(prefers-reduced-motion: reduce), (max-width: 640px), (pointer: coarse)');
    const played = new WeakSet<HTMLElement>();
    const pending = new Map<HTMLElement, Kind>();
    // Keep this set only while the matching nodes belong to the current root.
    const active = new Set<HTMLElement>();
    let mutation: MutationObserver | undefined;
    let observers: Record<Kind, IntersectionObserver> | undefined;

    function enable() {
      if (observers || media.matches) return;
      const onIntersection = (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) {
          const element = entry.target as HTMLElement;
          const kind = pending.get(element);
          if (!kind || !entry.isIntersecting || media.matches || !root?.contains(element)) continue;
          observers?.[kind].unobserve(element);
          pending.delete(element);
          played.add(element);
          active.add(element);
          if (kind === 'reveal') {
            element.dataset.revealAnimate = 'true';
          } else {
            element.dataset.maskAnimate = 'true';
            element.classList.add('mask-on');
          }
        }
      };
      observers = {
        reveal: new IntersectionObserver(onIntersection, { threshold: 0.14 }),
        mask: new IntersectionObserver(onIntersection, { threshold: 0.3 }),
      };
      const observe = (element: HTMLElement) => {
        if (!root?.contains(element) || played.has(element) || pending.has(element)) return;
        const kind = element.dataset.landingEnter;
        if (kind !== 'reveal' && kind !== 'mask') return;
        pending.set(element, kind);
        observers?.[kind].observe(element);
      };
      const forgetDetached = (element: HTMLElement) => {
        // Node moves within the same commit should not restart its animation.
        if (root?.contains(element)) return;
        const kind = pending.get(element);
        if (kind) observers?.[kind].unobserve(element);
        pending.delete(element);
        active.delete(element);
      };
      root!.querySelectorAll<HTMLElement>(SELECTOR).forEach(observe);
      if (typeof MutationObserver !== 'undefined') {
        mutation = new MutationObserver(records => {
          for (const record of records) {
            record.removedNodes.forEach(node => forEachTarget(node, forgetDetached));
            record.addedNodes.forEach(node => forEachTarget(node, observe));
          }
        });
        mutation.observe(root!, { childList: true, subtree: true });
      }
    }

    function disable() {
      mutation?.disconnect();
      mutation = undefined;
      observers?.reveal.disconnect();
      observers?.mask.disconnect();
      observers = undefined;
      pending.clear();
      // CSS already honors reduced motion. Remove the flags as well so an
      // already shown card cannot animate again when motion is re-enabled.
      for (const element of active) {
        delete element.dataset.revealAnimate;
        delete element.dataset.maskAnimate;
      }
      active.clear();
    }

    const update = () => media.matches ? disable() : enable();
    update();
    if (typeof media.addEventListener === 'function') media.addEventListener('change', update);
    else media.addListener(update);
    return () => {
      if (typeof media.removeEventListener === 'function') media.removeEventListener('change', update);
      else media.removeListener(update);
      disable();
    };
  }, []);
  return null;
}
