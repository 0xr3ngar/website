const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
let lastAnnouncement = '';

function report(button: Element, ok: boolean) {
  const tip = button.nextElementSibling as HTMLElement | null;
  clearTimeout(timers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');
  let message = ok ? 'Copied' : 'Copy failed';
  if (message === lastAnnouncement) message += '\u00A0';
  lastAnnouncement = message;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  if (tip) tip.textContent = message;
  timers.set(
    button,
    setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 1800),
  );
}

async function handleCopy(button: Element, target: HTMLElement, command: string) {
  const isLink = command === '--copy-link';
  const text = isLink
    ? `${location.origin}${location.pathname}#${target.id}`
    : target.innerText.trim();
  if (!text) return;
  if (isLink) history.replaceState(null, '', `#${target.id}`);
  try {
    await navigator.clipboard.writeText(text);
    report(button, true);
  } catch {
    report(button, false);
  }
}

if ('CommandEvent' in window) {
  document.addEventListener(
    'command',
    (event) => {
      const e = event as Event & { command: string; source: Element; target: HTMLElement };
      if (e.command.startsWith('--copy')) handleCopy(e.source, e.target, e.command);
    },
    true,
  );
} else {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const button = (event.target as Element | null)?.closest('button[command^="--copy"]');
    if (!button) return;
    const target = document.getElementById(button.getAttribute('commandfor') ?? '');
    const cmd = button.getAttribute('command');
    if (target && cmd) handleCopy(button, target, cmd);
  });
}

const tocLinks = [...document.querySelectorAll<HTMLAnchorElement>('.toc a')];
if (tocLinks.length > 0) {
  if (CSS.supports('scroll-target-group: auto')) {
    const syncAria = () => {
      const current = document.querySelector('.toc a:target-current');
      if (!current) return;
      for (const link of tocLinks) {
        link.setAttribute('aria-current', link === current ? 'true' : 'false');
      }
    };
    syncAria();
    document.addEventListener('scrollend', syncAria);
  } else {
    const setActive = (id: string) => {
      for (const link of tocLinks) {
        const active = link.getAttribute('href') === `#${id}`;
        link.classList.toggle('target-current', active);
        link.setAttribute('aria-current', active ? 'true' : 'false');
      }
    };
    setActive(tocLinks[0].getAttribute('href')!.slice(1));
    const sections = tocLinks
      .map((a) => document.getElementById(a.getAttribute('href')!.slice(1)))
      .filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: '-25% 0px -65% 0px', threshold: 0 },
    );
    for (const s of sections) observer.observe(s);
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    for (const link of tocLinks) {
      if (link.matches(':hover, :focus-visible')) link.setAttribute('data-dismissed', '');
    }
  });
  for (const link of tocLinks) {
    const clear = () => link.removeAttribute('data-dismissed');
    link.addEventListener('pointerleave', clear);
    link.addEventListener('blur', clear);
  }
}
