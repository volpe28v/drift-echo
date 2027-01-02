import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const { logos, row, boards, garage, flag } = runInNewContext(`${readPageScripts('replay-cabin-logos.js', 'replay-logos.js')}
  ({ logos: replayCabinLogoShapes, row: replayLogoRow, boards: replayLogoBoards, garage: replayGarageLogos, flag: replayGarageFlag })`, {});

test('the logos of a board keep to it and clear of each other, however long it is', () => {
  for (const [, , names] of boards) for (const [w, h] of [[1024, 96], [512, 64], [962, 96], [200, 96]]) {
    let from = 0;
    for (const [name, x, y, wide] of row(names, w, h)) {
      const tall = wide * logos[name].tall / logos[name].wide;
      assert.ok(x - wide / 2 > from, `${name} on ${w}`);
      assert.ok(y - tall / 2 > h * .06 && y + tall / 2 < h * .94, `${name} on ${w}`);
      from = x + wide / 2;
    }
    assert.ok(from < w);
  }
});

test('the pictures of the garages have places of their own on the sheet', () => {
  // What replay-garage.js paints there besides, in either room.
  const others = [[0, 0, 820, 1160], [840, 0, 250, 1011], [0, 1240, 1200, 260], [1500, 1520, 528, 350], [0, 1520, 900, 500], [1120, 0, 420, 300], [1560, 0, 256, 256]];
  const own = [...Object.values(garage).map(place => place.slice(0, 4)), flag.at], all = [...own, ...others];
  own.forEach(([x, y, w, h], i) => {
    assert.ok(x >= 0 && y >= 0 && x + w <= 2048 && y + h <= 2048);
    for (const [a, b, c, d] of all.slice(i + 1)) assert.ok(x + w <= a || a + c <= x || y + h <= b || b + d <= y, `${[x, y]} and ${[a, b]}`);
  });
});

test('a wall shows whole boards only, each about as long as it is painted', () => {
  const { replayWallBoards } = runInNewContext(`${readPageScripts('replay-road.js')}({ replayWallBoards })`, {});
  const step = .125, last = 200, next = i => i + 1;
  // Its stretches are longer outside a bend. It has a gap, a place for arrows, and an end.
  const wall = [], bare = i => i >= 90 && i < 112;
  for (let i = 0, x = 0; i <= last; i++) { wall.push(i > 41 && i < 47 ? null : [x, 0]); x += step * (i > 120 ? 1.4 : 1); }
  const hung = replayWallBoards(wall, last, next, bare, step), boards = Map.groupBy([...hung.entries()].filter(([, board]) => board), ([, board]) => board.n);
  assert.ok(boards.size >= 8);
  for (const list of boards.values()) {
    assert.equal(list[0][1].ends[0], 0);
    assert.equal(list.at(-1)[1].ends[1], 1);
    list.forEach(([i, board], k) => { assert.ok(wall[i] && wall[i + 1] && !bare(i)); if (k) { assert.equal(i, list[k - 1][0] + 1); assert.equal(board.ends[0], list[k - 1][1].ends[1]); } });
    const long = wall[list.at(-1)[0] + 1][0] - wall[list[0][0]][0];
    assert.ok(long > 1.9 && long < 2.15, `${long}`);
  }
});

test('the logos of every pit mat keep to it and clear of each other', () => {
  const placed = [], garage = runInNewContext(`${readPageScripts('replay-cabin-logos.js', 'replay-logos.js', 'replay-garage.js')}
    paintReplayLogo = (c, name, x, y, wide) => placed.push([name, c.at, x, y, wide]); ({ mats: replayPitMats, paint: paintReplayPitMat })`, { placed, document: {} });
  assert.deepEqual(Object.keys(garage.mats), ['echo', 'smile', 'mrd']);
  for (const mat of Object.keys(garage.mats)) {
    placed.length = 0;
    // A pen that knows only where it was moved to and how it was turned.
    const kept = [], own = { at: [0, 0, 0], save() { kept.push(own.at); }, restore() { own.at = kept.pop(); }, translate(x, y) { own.at = [own.at[0] + x, own.at[1] + y, own.at[2]]; }, rotate(turn) { own.at = [own.at[0], own.at[1], turn]; } };
    const pen = new Proxy(own, { get: (target, key) => target[key] ?? (() => ({ addColorStop() {} })), set: (target, key, value) => { if (key === 'at') target.at = value; return true; } });
    garage.paint(pen, 528, 350, mat);
    const boxes = placed.map(([name, [ox, oy, turn], x, y, wide]) => { const tall = wide * logos[name].tall / logos[name].wide, side = turn !== 0; return [name, ox + x, oy + y, (side ? tall : wide) / 2, (side ? wide : tall) / 2]; });
    assert.ok(boxes.length >= 3);
    boxes.forEach(([name, x, y, w, h], i) => {
      assert.ok(x - w > 10 && x + w < 518 && y - h > 10 && y + h < 340, `${name} on ${mat}`);
      for (const [other, a, b, c, d] of boxes.slice(i + 1)) assert.ok(Math.abs(x - a) > w + c || Math.abs(y - b) > h + d, `${name} and ${other} on ${mat}`);
    });
  }
});
