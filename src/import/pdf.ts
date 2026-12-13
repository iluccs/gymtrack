// Extração de texto de PDF com PDF.js (carregado sob demanda), reconstruindo linhas pela posição Y.

interface TextItem {
  str: string;
  transform: number[];
  width: number;
}

export async function pdfToText(file: File | ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as unknown as TextItem[]).filter((i) => typeof i.str === 'string' && i.str.trim());
    const rows: { y: number; parts: { x: number; w: number; s: string }[] }[] = [];
    for (const it of items) {
      const x = it.transform[4];
      const y = it.transform[5];
      const h = Math.abs(it.transform[3]) || 10;
      let row = rows.find((r) => Math.abs(r.y - y) < h * 0.5);
      if (!row) rows.push((row = { y, parts: [] }));
      row.parts.push({ x, w: it.width, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.parts.sort((a, b) => a.x - b.x);
      let line = '';
      let end = -Infinity;
      for (const part of r.parts) {
        const gap = part.x - end;
        line += line ? (gap > 18 ? ' | ' : gap > 1.5 ? ' ' : '') : '';
        line += part.s;
        end = part.x + part.w;
      }
      pages.push(line.replace(/\s+/g, ' ').trim());
    }
    pages.push('');
  }
  return pages.join('\n');
}
