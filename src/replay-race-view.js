// What is read over the road where nothing of the car is seen: the line of the drive with the car on it, and the laps
// where the drive goes round, as a racing game shows them. The dials in the lower corners are drawn with the picture.
// It is for riding in the garage: a movie shows the picture alone.

// The clock of a race: 0'46"01. A video tells no more than hundredths, rounded as the analysis of the laps shows them.
function replayRaceClock(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return `-'--"--`;
  const whole = Math.max(0, Math.round(seconds * 100)), pad = value => String(value).padStart(2, '0');
  return `${Math.floor(whole / 6000)}'${pad(Math.floor(whole / 100) % 60)}"${pad(whole % 100)}`;
}

// What the race stands at: which lap is driven and since when, and those that are done with the best of them. A lap
// that is still to come is not told, nor is the best one before it has been driven.
function replayRaceAt(data, laps, time) {
  const total = Math.max(0, Math.min(data.duration, time));
  if (!laps) return { lap: 0, count: 0, seconds: null, done: [], best: -1, total, from: 0 };
  const now = analysisLapAt(laps, time), done = laps.laps.filter(lap => lap.to <= time).map(lap => lap.seconds);
  const best = done.reduce((least, seconds, i) => least < 0 || seconds < done[least] ? i : least, -1);
  // Outside the laps the line that is driven starts where the last lap ended, or with the drive.
  return { lap: now + 1, count: laps.laps.length, seconds: now < 0 ? null : time - laps.laps[now].from, done, best, total,
    from: now < 0 ? done.length ? laps.laps.at(-1).to : 0 : laps.laps[now].from };
}

// `ride` is the car the view rides in and `other` the second car, if there is one. `points` is how many pixels of the
// picture a point of the page takes: the upper corners hold the buttons, and what is read begins under them.
function paintReplayRaceView(ctx, { data, laps }, time, { ride, other = null, points = 1 }) {
  if (!data.bounds) return;
  const { width, height } = ctx.canvas, unit = Math.min(width, height), race = replayRaceAt(data, laps, time);
  const top = 64 * points, side = Math.max(16 * points, unit * .04), size = Math.max(9 * points, unit * .034), row = size * 1.24;
  const ink = '#f7fbff', blue = '#6fc3ff', warm = '#ffd23c', edge = 'rgba(8,20,44,.72)';
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.textBaseline = 'alphabetic';
  const write = (text, x, y, tall, align, color) => {
    ctx.font = `italic 800 ${tall}px system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(2, tall * .2);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };

  // A clock that runs keeps still: its digits are not equally wide, so each is given a place of the same breadth.
  const clock = (seconds, x, y, tall, align, color) => {
    ctx.font = `italic 800 ${tall}px system-ui, sans-serif`;
    const text = replayRaceClock(seconds), digit = ctx.measureText('0').width, mark = ctx.measureText('"').width;
    const places = Array.from(text, sign => /[\d-]/.test(sign) ? digit : mark), whole = places.reduce((sum, wide) => sum + wide, 0);
    let left = align === 'right' ? x - whole : x;
    const centers = places.map(wide => (left += wide) - wide / 2);
    ctx.textAlign = 'center';
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(2, tall * .2);
    centers.forEach((at, i) => ctx.strokeText(text[i], at, y));
    ctx.fillStyle = color;
    centers.forEach((at, i) => ctx.fillText(text[i], at, y));
  };

  // The laps at the left: the one that is driven large, and under it the best so far and the whole time.
  let y = top;
  if (race.count) {
    const large = size * 2.5;
    write('LAP', side, y + large * .74, size * 1.15, 'left', blue);
    const lap = race.lap ? String(race.lap) : '-', x = side + size * 2.7;
    write(lap, x, y + large * .74, large, 'left', ink);
    write(`/${race.count}`, x + large * .62 * lap.length + size * .2, y + large * .74, size * 1.3, 'left', blue);
    y += large * .74 + row * .3;
    for (const [name, seconds, color] of [['BEST LAP', race.best < 0 ? null : race.done[race.best], warm], ['TOTAL', race.total, ink]]) {
      write(name, side, y += row, size * .8, 'left', blue);
      clock(seconds, side + size * 4.4, y, size, 'left', color);
    }
  } else {
    write('TOTAL TIME', side, y += size, size * .8, 'left', blue);
    clock(race.total, side, y + row * 1.1, size * 1.3, 'left', ink);
  }

  // The course at the right, over the dial: what of it was driven is bright, and what is to come stands back. A drive
  // that goes round has the line of its best lap for the course, for all of them together would be a tangle.
  const right = width - side, floor = height - unit * .47, listed = race.count ? Math.max(1, Math.min(3, Math.floor((floor - top) / row) - 4)) : 0;
  const wide = Math.min(width * .26, unit * .42), tall = Math.max(row * 2, Math.min(unit * .3, floor - top - listed * row));
  const { left: west, right: east, far, close } = data.bounds, mark = Math.max(2.5 * points, unit * .011), room = mark * 1.6;
  const scale = Math.min((wide - room * 2) / Math.max(.5, east - west), (tall - room * 2) / Math.max(.5, close - far));
  const reachX = (east - west) / 2 * scale, reachY = (close - far) / 2 * scale;
  const px = value => right - room - reachX + (value - (west + east) / 2) * scale, py = value => top + room + reachY + (value - (far + close) / 2) * scale;
  const line = (from, to) => {
    const a = analysisIndexAt(data, from), b = analysisIndexAt(data, to);
    let on = false;
    ctx.beginPath();
    for (let i = a; i <= b; i = i < b ? Math.min(b, i + 2) : i + 1) {
      if (data.x[i] === null) on = false;
      else if (on) ctx.lineTo(px(data.x[i]), py(data.z[i]));
      else {
        ctx.moveTo(px(data.x[i]), py(data.z[i]));
        on = true;
      }
    }
  };
  const draw = strokes => {
    for (const [color, thick] of strokes) {
      ctx.strokeStyle = color;
      ctx.lineWidth = mark * thick;
      ctx.stroke();
    }
  };
  const course = laps ? laps.laps[laps.fastest] : { from: 0, to: data.duration };
  line(course.from, course.to);
  draw([['rgba(8,20,44,.5)', 1.7], ['rgba(64,170,255,.38)', 1.3], ['rgba(190,232,255,.62)', .5]]);
  line(Math.min(race.from, time), Math.min(time, data.duration));
  draw([['rgba(64,190,255,.85)', 1.1], ['#f4fcff', .5]]);
  const dot = (car, color) => {
    ctx.globalAlpha = car.gap ? .45 : 1;
    ctx.beginPath();
    // A car that waits in line behind the start keeps to the edge of the map.
    ctx.arc(Math.max(right - wide, Math.min(right, px(car.x))), Math.max(top, Math.min(top + reachY * 2 + room * 2, py(car.z))), mark, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = mark * .4;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  if (other) dot(other, '#ff3d5a');
  dot(ride, '#1f7bff');

  // Under it the lap that is driven, and the last ones that are done, the best of them in its own color.
  if (listed) {
    y = top + reachY * 2 + room * 2 + row;
    write('LAP TIME', right - size * 5, y, size * .8, 'right', blue);
    clock(race.seconds, right, y, size, 'right', ink);
    for (let i = race.done.length - 1; i >= 0 && i > race.done.length - listed; i--) {
      write(`L${i + 1}`, right - size * 5, y += row, size * .8, 'right', blue);
      clock(race.done[i], right, y, size, 'right', i === race.best ? warm : ink);
    }
  }
  ctx.restore();
}
