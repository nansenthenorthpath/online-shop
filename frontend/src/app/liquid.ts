const CONTAINERS = '.segmented, .primary-nav, .tabbar, .tabs, .workspace-nav';
const ACTIVE = '[aria-selected="true"], [aria-current="page"], [aria-pressed="true"]';

function place(container: HTMLElement) {
  const active = container.querySelector<HTMLElement>(`:scope > ${ACTIVE.split(', ').map((s) => s).join(', :scope > ')}`);
  if (!active) {
    container.style.setProperty('--ind-o', '0');
    return;
  }
  container.style.setProperty('--ind-x', `${active.offsetLeft - container.scrollLeft}px`);
  container.style.setProperty('--ind-y', `${active.offsetTop}px`);
  container.style.setProperty('--ind-w', `${active.offsetWidth}px`);
  container.style.setProperty('--ind-h', `${active.offsetHeight}px`);
  container.style.setProperty('--ind-o', '1');
  container.dataset.liquid = 'on';
}

export function startLiquid() {
  let frame = 0;
  const run = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => document.querySelectorAll<HTMLElement>(CONTAINERS).forEach(place));
  };
  new MutationObserver(run).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'aria-current', 'aria-pressed'],
  });
  window.addEventListener('resize', run);
  document.fonts?.ready.then(run);
  document.addEventListener('scroll', (e) => { if ((e.target as HTMLElement)?.matches?.(CONTAINERS)) run(); }, true);
  run();
}
