const introDuration = 900;

function handTitleFont(fontSize) {
  return `italic 700 ${fontSize}px "Bradley Hand", "Comic Sans MS", cursive`;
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

function createIntroCard({ width, height }, cars) {
  const card = document.createElement('canvas');
  card.width = width;
  card.height = height;
  const ctx = card.getContext('2d');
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

  const visibleCars = cars.filter(({ sprite }) => sprite?.canvas.width && sprite.canvas.height);
  const subjects = visibleCars.map(({ sprite, heading }, index) => {
    const second = index === 1;
    const fraction = second ? .72 : 1;
    const w = Math.min(width * (portrait ? .70 : .43) * fraction, height * .45 * sprite.w / sprite.h);
    return {
      sprite, heading, w, h: w * sprite.h / sprite.w,
      x: carX + (second ? width * (portrait ? -.20 : .095) : 0),
      y: carY - (second ? height * (portrait ? .12 : .16) : 0),
    };
  }).reverse();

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
    const entrance = introEase(elapsed, 100, 510);
    const dx = Math.cos(heading) * w;
    const dy = Math.sin(heading) * w;
    const baseX = x - w / 2 - dx * .14 * (1 - entrance);
    const baseY = y - h / 2 - dy * .14 * (1 - entrance);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (let i = 2; i >= 1; i--) {
      ctx.globalAlpha = entrance * (.17 - .045 * i);
      ctx.drawImage(sprite.canvas, baseX - dx * .13 * i, baseY - dy * .13 * i, w, h);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = entrance;
    ctx.drawImage(sprite.canvas, baseX, baseY, w, h);
    ctx.restore();
  }

  function paintTitle(elapsed) {
    const reveal = introEase(elapsed, 210, 635);
    const fontSize = Math.min(width * (portrait ? .205 : .136), height * (portrait ? .19 : .28));
    const x = width * (portrait ? .11 : .087);
    const y = height * (portrait ? .263 : .45);
    const maxWidth = width * (portrait ? .79 : .43);
    ctx.save();
    ctx.translate(x - size * .022 * (1 - reveal), y);
    ctx.rotate(-.075);
    ctx.globalAlpha = reveal;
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
      for (const subject of subjects) paintSubject(subject, elapsed);
      paintTitle(elapsed);
    },
  };
}
