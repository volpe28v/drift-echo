const introDuration = 900;

function handTitleFont(fontSize) {
  return `italic 700 ${fontSize}px "Bradley Hand", "Comic Sans MS", cursive`;
}

function createCardWordmark(cover) {
  // Crop the lettering and its red accent from the shared banner, inside the ink arc.
  const x = Math.round(cover.naturalWidth * .041), y = Math.round(cover.naturalHeight * .351);
  const width = Math.round(cover.naturalWidth * .717), height = Math.round(cover.naturalHeight * .371);
  const stamp = document.createElement('canvas');
  stamp.width = width;
  stamp.height = height;
  const ctx = stamp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(cover, x, y, width, height, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  const paper = [data[0], data[1], data[2]];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = 1 - Math.min(data[i] / paper[0], data[i + 1] / paper[1], data[i + 2] / paper[2]);
    if (alpha < .055) {
      data[i + 3] = 0;
      continue;
    }
    for (let channel = 0; channel < 3; channel++) {
      data[i + channel] = (data[i + channel] - paper[channel] * (1 - alpha)) / alpha;
    }
    data[i + 3] = 255 * alpha;
  }
  ctx.putImageData(pixels, 0, 0);
  return stamp;
}

function introEase(elapsed, start, end) {
  const t = Math.max(0, Math.min(1, (elapsed - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function cardPaperGradient(ctx, width, height) {
  const portrait = height >= width;
  const glowX = width * (portrait ? .54 : .73);
  const glowY = height * (portrait ? .69 : .51);
  const paper = ctx.createRadialGradient(glowX, glowY, 0, width * .56, height * .46, Math.max(width, height) * .68);
  paper.addColorStop(0, '#fffcf5');
  paper.addColorStop(.56, '#f3ead9');
  paper.addColorStop(1, '#ddd0ba');
  return paper;
}

function captureIntroSprite(source, sprite, left, top) {
  if (!sprite || Math.max(sprite.w, sprite.h) <= Math.max(sprite.canvas.width, sprite.canvas.height)) return null;
  // Keep only the crop and use the detected silhouette as an alpha mask over the original pixels.
  const scale = Math.min(1, 1024 / Math.max(sprite.w, sprite.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sprite.w * scale));
  canvas.height = Math.max(1, Math.round(sprite.h * scale));
  try {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, left, top, sprite.w, sprite.h, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(sprite.canvas, 0, 0, canvas.width, canvas.height);
    return { ...sprite, canvas };
  } catch (error) {
    canvas.width = canvas.height = 0;
    console.warn('Opening car crop could not be captured:', error);
    return null;
  }
}

function createIntroCard({ width, height }, car, wordmark) {
  const card = document.createElement('canvas');
  card.width = width;
  card.height = height;
  const ctx = card.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const portrait = height >= width;
  const size = Math.min(width, height);
  const carX = width * (portrait ? .54 : .73);
  const carY = height * (portrait ? .69 : .51);
  const paper = cardPaperGradient(ctx, width, height);

  const ink = ctx.createLinearGradient(0, 0, width, height);
  ink.addColorStop(0, '#5e6b68');
  ink.addColorStop(.55, '#253b3a');
  ink.addColorStop(1, '#19292c');

  const grain = document.createElement('canvas');
  grain.width = grain.height = 96;
  const grainContext = grain.getContext('2d');
  let seed = 43207;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 1100; i++) {
    grainContext.fillStyle = i % 3 ? 'rgba(61,43,29,.07)' : 'rgba(255,255,255,.36)';
    grainContext.fillRect(random() * 96, random() * 96, 1 + random(), 1);
  }
  const texture = ctx.createPattern(grain, 'repeat');
  const brushStrands = Array.from({ length: 14 }, (_, index) => ({
    offset: (index / 13 - .5) * size * .18,
    width: size * (.001 + random() * .010),
    alpha: .035 + random() * .19,
  }));

  const sprite = car?.introSprite ?? car?.sprite;
  const subject = sprite?.canvas.width && sprite.canvas.height ? {
    sprite, heading: car.heading, x: carX, y: carY,
    w: Math.min(width * (portrait ? .70 : .43), height * .45 * sprite.w / sprite.h),
  } : null;
  if (subject) subject.h = subject.w * sprite.h / sprite.w;

  function paintInk(elapsed) {
    const progress = introEase(elapsed, 0, 560);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width * progress, height);
    ctx.clip();
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    for (const strand of brushStrands) {
      const offset = strand.offset;
      ctx.lineWidth = strand.width;
      ctx.globalAlpha = strand.alpha;
      ctx.beginPath();
      ctx.moveTo(-width * .06, height * (portrait ? .91 : .87) + offset * .1);
      ctx.bezierCurveTo(width * .24, height * (portrait ? .94 : .89) + offset,
        width * .23, height * .61 + offset, carX - width * .09, carY + offset);
      ctx.bezierCurveTo(carX + width * .13, carY + offset * .45,
        width * .86, height * (portrait ? .48 : .34) + offset * .28, width * 1.05, height * (portrait ? .47 : .26));
      ctx.stroke();
    }
    ctx.restore();
  }

  function paintSubject({ sprite, heading, x, y, w, h }, elapsed) {
    const trail = introEase(elapsed, 100, 510);
    const baseX = x - w / 2;
    const baseY = y - h / 2;
    ctx.save();
    if (trail > 0) {
      const dx = Math.cos(heading) * w * .13;
      const dy = Math.sin(heading) * w * .13;
      ctx.globalCompositeOperation = 'multiply';
      for (let i = 2; i >= 1; i--) {
        ctx.globalAlpha = trail * (.17 - .045 * i);
        ctx.drawImage(sprite.canvas, baseX - dx * i, baseY - dy * i, w, h);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(sprite.canvas, baseX, baseY, w, h);
    ctx.restore();
  }

  function paintTitle() {
    if (wordmark) {
      const logoWidth = Math.min(width * (portrait ? .80 : .43), height * .86);
      ctx.drawImage(wordmark, width * (portrait ? .10 : .075), height * (portrait ? .23 : .38),
        logoWidth, logoWidth * wordmark.height / wordmark.width);
      return;
    }
    const fontSize = Math.min(width * (portrait ? .205 : .136), height * (portrait ? .19 : .28));
    const x = width * (portrait ? .11 : .087);
    const y = height * (portrait ? .263 : .45);
    const maxWidth = width * (portrait ? .79 : .43);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.075);
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = handTitleFont(fontSize);
    ctx.fillStyle = '#17282a';
    ctx.fillText('DRIFT', 0, 0, maxWidth);
    ctx.fillStyle = '#8e382f';
    ctx.fillText('ECHO', fontSize * .23, fontSize * .82, maxWidth - fontSize * .23);
    ctx.fillRect(fontSize * .26, fontSize * 1.01, fontSize * .71, Math.max(1, size * .004));
    ctx.restore();
  }

  return {
    card,
    paint(elapsed) {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);
      if (texture) {
        ctx.fillStyle = texture;
        ctx.fillRect(0, 0, width, height);
      }
      paintInk(elapsed);
      if (subject) paintSubject(subject, elapsed);
      paintTitle();
    },
  };
}
