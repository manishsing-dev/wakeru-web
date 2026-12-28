/** Reuse one observer per threshold instead of one per animated landing element. */
interface VisibilityPool {
  observer: IntersectionObserver;
  callbacks: Map<Element, (visible: boolean) => void>;
}
const pools = new Map<number, VisibilityPool>();

export function observeLandingVisibility(element: Element, threshold: number, callback: (visible: boolean) => void): () => void {
  // Older low-end browsers must display content rather than leaving it hidden.
  if (typeof IntersectionObserver === 'undefined') {
    callback(true);
    return () => {};
  }
  let pool = pools.get(threshold);
  if (!pool) {
    const callbacks = new Map<Element, (visible: boolean) => void>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
    }, { threshold });
    pool = { observer, callbacks };
    pools.set(threshold, pool);
  }
  const current = pool;
  current.callbacks.set(element, callback);
  current.observer.observe(element);
  return () => {
    if (current.callbacks.get(element) !== callback) return;
    current.callbacks.delete(element);
    current.observer.unobserve(element);
    if (!current.callbacks.size) {
      current.observer.disconnect();
      if (pools.get(threshold) === current) pools.delete(threshold);
    }
  };
}
