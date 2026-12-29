const waiting = new Map<Element, () => void>();
let watcher: IntersectionObserver | null = null;

/** Calls `run` once `el` comes near the part of the page one sees. Gives back how to stop waiting for it. */
export function whenSeen(el: Element, run: () => void): () => void {
  if (typeof IntersectionObserver !== 'function') {
    run();
    return () => undefined;
  }
  watcher ??= new IntersectionObserver(
    (all) => {
      for (const { target, isIntersecting } of all) {
        if (!isIntersecting) continue;
        const found = waiting.get(target);
        waiting.delete(target);
        watcher?.unobserve(target);
        found?.();
      }
    },
    { rootMargin: '200px' },
  );
  waiting.set(el, run);
  watcher.observe(el);
  return () => {
    waiting.delete(el);
    watcher?.unobserve(el);
  };
}
