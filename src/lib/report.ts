/**
 * Turns a report into a real A4 PDF on this phone. Nothing is sent anywhere, and pdf-lib is only loaded when someone makes one.
 *
 * The PDF's own fonts know Western European letters only. A line with anything else in it (Bengali, Arabic, an emoji) is drawn
 * by the phone's fonts and placed as a picture, so it always reads correctly. Every other line stays real, selectable text.
 */
import type { PDFFont, PDFPage } from 'pdf-lib';
import { UserError } from '../db/db';
import type { Block } from '../engine/summary';

const W = 595.28, H = 841.89, SIDE = 50, TOP = 56, FOOT = 58, PAD = 5;
type Ink = 'ink' | 'soft' | 'plum';

export async function makeReport(o: { title: string; lines: string[]; footer: string; blocks: Block[] }): Promise<Uint8Array<ArrayBuffer>> {
  const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(o.title); doc.setCreator('Hermoon'); doc.setProducer('Hermoon'); doc.setLanguage('en-GB');
  const [body, bold, serif] = await Promise.all([StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.TimesRoman].map((f) => doc.embedFont(f)));
  const INK = { ink: rgb(0.157, 0.102, 0.2), soft: rgb(0.33, 0.27, 0.37), plum: rgb(0.478, 0.188, 0.565) }, CSS = { ink: '#281a33', soft: '#54455f', plum: '#7a3090' };
  const knows = new Map([body, bold, serif].map((f) => [f, new Set(f.getCharacterSet())])), plain = (t: string, f: PDFFont) => [...t].every((c) => knows.get(f)!.has(c.codePointAt(0)!));
  const pen = document.createElement('canvas').getContext('2d')!, css = (f: PDFFont, px: number) => `${f === bold ? 600 : 400} ${px}px ${f === serif ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
  const width = (t: string, f: PDFFont, size: number) => { if (plain(t, f)) return f.widthOfTextAtSize(t, size); pen.font = css(f, size * 10); return pen.measureText(t).width / 10; };

  const letters = (t: string) => ('Segmenter' in Intl ? [...new Intl.Segmenter().segment(t)].map((x) => x.segment) : [...t]);
  function wrap(text: string, f: PDFFont, size: number, room: number): string[] {
    const out: string[] = [];
    for (const para of text.normalize('NFC').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u200b\ufeff]/g, '').split('\n')) {
      let line = '';
      for (const word of para.split(/ +/)) {
        const joined = line ? `${line} ${word}` : word;
        if (width(joined, f, size) <= room) { line = joined; continue; }
        if (line) out.push(line);
        line = '';
        for (const l of letters(word)) { if (line && width(line + l, f, size) > room) { out.push(line); line = ''; } line += l; } // a word longer than the line
      }
      out.push(line);
    }
    return out;
  }

  let page: PDFPage, y = 0;
  const turn = () => { page = doc.addPage([W, H]); y = H - TOP; };
  const need = (h: number) => { if (y - h < FOOT) turn(); };
  /** One line with its top at `top`. */
  async function put(t: string, x: number, top: number, f: PDFFont, size: number, ink: Ink) {
    if (!t.trim()) return;
    if (plain(t, f)) return page.drawText(t, { x, y: top - size, font: f, size, color: INK[ink] });
    const k = 4, c = document.createElement('canvas'), wide = width(t, f, size), tall = size * 1.7;
    c.width = Math.ceil((wide + 2) * k); c.height = Math.ceil(tall * k);
    const g = c.getContext('2d')!; g.scale(k, k); g.font = css(f, size); g.fillStyle = CSS[ink]; g.textBaseline = 'alphabetic'; g.fillText(t, 1, size * 1.25);
    page.drawImage(await doc.embedPng(c.toDataURL('image/png')), { x: x - 1, y: top - size - (tall - size * 1.25), width: c.width / k, height: c.height / k });
  }
  async function text(t: string, f: PDFFont, size: number, ink: Ink, after = 4) {
    for (const l of wrap(t, f, size, W - 2 * SIDE)) { need(size * 1.45); await put(l, SIDE, y, f, size, ink); y -= size * 1.45; }
    y -= after;
  }
  const rule = (at: number, strong?: boolean) => page.drawLine({ start: { x: SIDE, y: at }, end: { x: W - SIDE, y: at }, thickness: strong ? 0.9 : 0.5, color: strong ? INK.plum : rgb(0.85, 0.81, 0.89) });

  async function table({ head, widths, rows }: { head: string[]; widths: number[]; rows: string[][] }) {
    const total = widths.reduce((a, b) => a + b, 0), size = 10, lead = size * 1.4, wide = widths.map((w) => (w / total) * (W - 2 * SIDE)), at = wide.map((_, i) => SIDE + wide.slice(0, i).reduce((a, b) => a + b, 0));
    const top = async () => { for (let i = 0; i < head.length; i++) await put(head[i], at[i], y - PAD, bold, 9, 'soft'); y -= 9 * 1.4 + PAD * 1.6; rule(y, true); };
    need(70); await top();
    for (const r of rows) {
      const cells = r.map((c, i) => wrap(c, body, size, wide[i] - 10)), lines = Math.max(...cells.map((c) => c.length));
      // A short row stays whole. A long note carries on over the page.
      if (y - (Math.min(lines, 12) * lead + PAD * 2) < FOOT) { turn(); await top(); }
      y -= PAD;
      for (let n = 0; n < lines; n++) {
        if (y - lead < FOOT) { turn(); await top(); y -= PAD; }
        for (let i = 0; i < cells.length; i++) if (cells[i][n]) await put(cells[i][n], at[i], y, body, size, 'ink');
        y -= lead;
      }
      y -= PAD - 2; rule(y);
    }
    y -= 12;
  }

  turn();
  await text(o.title, serif, 26, 'plum', 2);
  for (const l of o.lines) await text(l, body, 10.5, 'soft', 0);
  y -= 6;
  for (const b of o.blocks) {
    if ('h' in b) { need(110); y -= 14; await text(b.h, serif, 17, 'plum', 4); }
    else if ('p' in b) await text(b.p, body, b.small ? 9.5 : 11, b.small ? 'soft' : 'ink', b.small ? 5 : 3);
    else await table(b.table);
  }
  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) { page = pages[i]; await put(o.footer, SIDE, 40, body, 8.5, 'soft'); const n = `${i + 1} of ${pages.length}`; await put(n, W - SIDE - width(n, body, 8.5), 40, body, 8.5, 'soft'); }
  return new Uint8Array(await doc.save());
}

/** Phones get the share sheet, so it can be sent, printed or kept. Everything else downloads it. */
export async function saveBytes(name: string, bytes: Uint8Array<ArrayBuffer>, type: string) {
  const file = new File([bytes], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); }
    catch (e) { if ((e as Error).name === 'AbortError') throw new UserError('Not saved.'); } // making it took too long for the share sheet: download it instead
  }
  const url = URL.createObjectURL(file); Object.assign(document.createElement('a'), { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
