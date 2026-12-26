export function applyTheme(options) {
  const root = document.documentElement;
  const body = document.body;
  if (location.origin !== 'app://-' || root?.dataset.codexOs !== 'darwin' || !document.head || !body) return null;

  const id = 'codex-theme-pure-style';
  let style = document.getElementById(id);
  if (options && !options.enabled) {
    style?.remove();
  } else if (options) {
    const css = `:root, body {
  ${options.weight ? '--font-ui-weight: 400 !important;' : ''}
  -webkit-font-smoothing: ${options.smoothing ? 'antialiased' : 'auto'} !important;
}
@scope ([data-turn-transcript] :is([data-markdown-text-tone="user-message"], [data-markdown-text-style="assistant-message"])) to (pre, [class*="CodeBlock-"]) {
  p, ul, ol, li, table, th, td { font-size: 15px !important; }
  :is(p, li):not(table *) { line-height: 1.8 !important; }
  h3 { font-size: 16px !important; }
  span[class*="InlineCode-"] { font-size: 13.5px !important; }
}`;
    if (!style) {
      style = document.createElement('style');
      style.id = id;
      document.head.append(style);
    }
    if (style.textContent !== css) style.textContent = css;
  }

  const computed = getComputedStyle(body);
  return {
    enabled: !!document.getElementById(id),
    weight: computed.fontWeight,
    smoothing: computed.webkitFontSmoothing,
  };
}
