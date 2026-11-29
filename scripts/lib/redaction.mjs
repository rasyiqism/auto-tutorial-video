export function installRedaction(rules = {}) {
  const selectors = Array.isArray(rules.selectors) ? rules.selectors : [];
  const patterns = (Array.isArray(rules.patterns) ? rules.patterns : [])
    .map((pattern) => {
      try {
        return new RegExp(pattern, 'gi');
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const className = '__atv_redacted__';
  let scheduled = false;

  const style = document.createElement('style');
  style.textContent = `.${className}{filter:blur(7px);background:rgba(8,12,24,.65);border-radius:4px;user-select:none}`;
  document.head.appendChild(style);

  const matchesPattern = (text) => patterns.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });

  const redactTextNodes = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.nodeValue || node.parentElement?.classList.contains(className)) continue;
      if (!matchesPattern(node.nodeValue)) continue;
      const span = document.createElement('span');
      span.className = className;
      span.textContent = node.nodeValue;
      node.replaceWith(span);
    }
  };

  const apply = () => {
    for (const selector of selectors) {
      try {
        document.querySelectorAll(selector).forEach((element) => element.classList.add(className));
      } catch {
        continue;
      }
    }
    if (document.body) redactTextNodes(document.body);
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      apply();
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', schedule, { once: true });
  } else {
    schedule();
  }

  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}
