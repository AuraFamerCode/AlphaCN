function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function componentFilename(value) {
  const name = String(value ?? 'component')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${name || 'component'}-preview.html`;
}

export function buildComponentPreviewHtml(component, previewMarkup) {
  const name = escapeHtml(component.name || 'Component preview');
  const category = escapeHtml(component.category || 'UI');
  const description = escapeHtml(component.description || '');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${name} — AlphaCN preview</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 32px 18px; background: #f4f4f5; color: #18181b; font: 14px/1.55 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    main { width: min(760px, 100%); margin: 0 auto; border: 1px solid #e4e4e7; border-radius: 12px; padding: clamp(18px, 5vw, 32px); background: #fff; }
    header { margin-bottom: 22px; }
    .category { margin: 0 0 6px; color: #71717a; font-size: 12px; }
    h1 { margin: 0; font-size: clamp(22px, 5vw, 30px); line-height: 1.2; letter-spacing: -.04em; }
    .description { margin: 8px 0 0; color: #52525b; }
    .preview { min-height: 220px; display: grid; place-items: center; overflow: auto; border: 1px solid #e4e4e7; border-radius: 8px; padding: 22px; background: #fafafa; }
    footer { margin-top: 18px; color: #71717a; font-size: 11px; }
    @media (max-width: 480px) { body { padding: 12px; } .preview { padding: 12px; } }
  </style>
</head>
<body>
  <main>
    <header>
      <p class="category">${category} preview</p>
      <h1>${name}</h1>
      <p class="description">${description}</p>
    </header>
    <section class="preview" aria-label="${name} preview">${previewMarkup}</section>
    <footer>Illustrative AlphaCN preview snapshot. Original component source is not included.</footer>
  </main>
</body>
</html>
`;
}

function inlineComputedStyles(source, clone) {
  const sourceNodes = [source, ...source.querySelectorAll('*')];
  const cloneNodes = [clone, ...clone.querySelectorAll('*')];

  sourceNodes.forEach((sourceNode, index) => {
    const computed = window.getComputedStyle(sourceNode);
    const inlineStyle = cloneNodes[index].style;
    for (let propertyIndex = 0; propertyIndex < computed.length; propertyIndex += 1) {
      const property = computed.item(propertyIndex);
      const value = computed.getPropertyValue(property);
      if (value) inlineStyle.setProperty(property, value, computed.getPropertyPriority(property));
    }
  });
}

export function downloadComponentPreview(component, previewElement) {
  if (!previewElement) return false;

  const clone = previewElement.cloneNode(true);
  inlineComputedStyles(previewElement, clone);
  const html = buildComponentPreviewHtml(component, clone.outerHTML);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = componentFilename(component.id || component.name);
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}
