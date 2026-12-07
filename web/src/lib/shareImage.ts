/** Draws a branded translation card on a canvas and shares (or downloads) it. */
export async function shareTranslationImage(input: {
  sourceLabel: string;
  targetLabel: string;
  sourceText: string;
  translatedText: string;
}): Promise<void> {
  const scale = 2;
  const width = 1080;
  const pad = 72;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');

  const font = (size: number, weight = 400): string =>
    `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", sans-serif`;

  const wrap = (text: string, size: number, weight: number): string[] => {
    ctx.font = font(size, weight);
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const word of paragraph.split(' ')) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > width - pad * 2 && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      lines.push(line);
    }
    return lines.slice(0, 14);
  };

  const srcLines = wrap(input.sourceText, 40, 400);
  const outLines = wrap(input.translatedText, 54, 600);
  const height = pad * 2 + 60 + 40 + srcLines.length * 54 + 60 + 40 + outLines.length * 70 + 80;

  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);

  // Ivory and hibiscus, the default theme (src/theme.css).
  ctx.fillStyle = '#F6F1E8';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#C7303E';
  ctx.fillRect(0, 0, width, 10);

  let y = pad + 30;
  ctx.fillStyle = '#C7303E';
  ctx.font = font(30, 800);
  ctx.fillText('ZOMI TRANSLATOR', pad, y);

  y += 70;
  ctx.fillStyle = 'rgba(29,40,72,0.6)';
  ctx.font = font(24, 700);
  ctx.fillText(input.sourceLabel.toUpperCase(), pad, y);
  y += 50;
  ctx.fillStyle = 'rgba(29,40,72,0.85)';
  ctx.font = font(40, 400);
  for (const line of srcLines) {
    ctx.fillText(line, pad, y);
    y += 54;
  }

  y += 10;
  ctx.fillStyle = '#E6DED0';
  ctx.fillRect(pad, y, width - pad * 2, 2);
  y += 56;

  ctx.fillStyle = '#2F6B4F';
  ctx.font = font(24, 700);
  ctx.fillText(input.targetLabel.toUpperCase(), pad, y);
  y += 64;
  ctx.fillStyle = '#1D2848';
  ctx.font = font(54, 600);
  for (const line of outLines) {
    ctx.fillText(line, pad, y);
    y += 70;
  }

  ctx.fillStyle = 'rgba(29,40,72,0.55)';
  ctx.font = font(24, 500);
  ctx.fillText('zomitranslator.com', pad, height - pad + 20);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('no image');
  const fileName = 'ZomiTranslator.com-translation.png';
  const file = new File([blob], fileName, { type: 'image/png' });

  // Phones get the share sheet (Save Image, Messages…) rather than the browser's
  // download prompt, which names the website's address.
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'Zomi Translator — ZomiTranslator.com' }).catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
