// The medley: the kept drives one after another, the newest first, round and round, each from one place after another, and
// beginning at another than the last time. This is how it goes on, and nothing of how it looks: `stage` does what is asked of it here.

// In milliseconds: how long the picture takes to go dark and to come back, how long a drive is named, and how long the
// buttons stay once nobody touches anything.
const medleyTimes = { fade: 500, title: 4000, controls: 3000 };
// A playing sound tells its time about four times a second. A drive begins to go dark so much before its end, in seconds.
const medleySlack = .25;
// How long a drive is watched from one place, in seconds of the drive: somewhere between the two. In its last seconds the
// place is not changed any more, so that it does not go dark right after.
const medleyStay = { least: 7, most: 11, end: 3 };
// The film is drawn more often than any other place: this is its share where it can be drawn.
const medleyFilm = { place: 'cinema', share: .4 };
// A place may have cuts of its own, as the film has. It is left just before one of them, as time is told only now and then, and
// not come to where the next is as near as `glimpse`, or a picture would be seen for a moment only. In seconds.
const medleyOwn = { before: .3, glimpse: 1.5 };

// One of the places, but not the last one, unless there is no other.
function drawMedleyPlace(places, last, random = Math.random) {
  const others = places.filter(place => place !== last), from = others.length ? others : places;
  let share = random();
  if (from.length > 1 && from.includes(medleyFilm.place)) {
    share /= 1 - medleyFilm.share;
    if (share >= 1) return medleyFilm.place;
    from.splice(from.indexOf(medleyFilm.place), 1);
  }
  return from[Math.min(from.length - 1, Math.floor(share * from.length))];
}

// `stage` is asked to
//   show(ride, place, still)  get a drive ready at its start; it answers whether it could. `still` tells whether it is still wanted.
//   look(place)               watch the same drive from another place, at once.
//   cuts(place)               tell when such a place cuts by itself in the drive that is shown, in seconds. It may be left out.
//   play(), pause()           run its clock, or stop it. play() may answer with a promise that fails where it may not play.
//   clock()                   tell { time, duration } of it, in seconds.
//   curtain(down, ms)         darken picture and sound, or bring them back.
//   title(ride)               name the drive, or nothing for null.
//   controls(shown, held)     show the buttons or put them away. `held` is whether the drive was stopped by hand.
//   close()                   put everything away: the medley is over.
// `later` runs something after a while and answers how to call it off.
function createMedley({ places, stage, random = Math.random, later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
} }) {
  // off, loading (dark), coming (getting light), running, going (getting dark).
  let phase = 'off', rides = [], at = 0;
  // Stopped by hand, or because nobody can see the page. Either holds the drive where it is.
  let held = false, away = false;
  // Whether the next drive was asked for, and not come to by the end of this one.
  let asked = false;
  // What is being loaded is known by its turn: whatever arrives for an earlier one is too late.
  let turn = 0;
  // Where the drive is watched from, and the time of the drive when that changes.
  let place = null, since = 0, cutAt = Infinity;
  // A place that was drawn and waits for its own next cut.
  let coming = null;
  const ownCuts = of => stage.cuts?.(of) ?? [];
  // Where each drive last began, by its id. It is kept while the page is open, and nowhere else.
  const seen = new Map(), timers = new Map();

  function cancel(name) {
    timers.get(name)?.();
    timers.delete(name);
  }
  function wait(name, ms, run) {
    cancel(name);
    timers.set(name, later(() => { timers.delete(name); run(); }, ms));
  }
  const stopped = () => held || away;
  const onShow = () => phase === 'coming' || phase === 'running';

  async function open() {
    const mine = ++turn;
    phase = 'loading';
    asked = false;
    cancel('phase');
    name(null);
    // The sound of the drive before must not go on in the dark.
    stage.pause();
    while (rides.length) {
      const ride = rides[at], first = drawMedleyPlace(places, seen.get(ride.id), random);
      let shown = false;
      try {
        shown = await stage.show(ride, first, () => mine === turn);
      } catch (error) {
        if (mine === turn) console.warn('Could not show a drive of the medley:', error);
      }
      if (mine !== turn) return;
      if (shown) {
        seen.set(ride.id, first);
        settle(first);
        return begin(ride);
      }
      drop();
    }
    end();
  }
  // One that cannot be shown is left out from now on. The one after it takes its place.
  function drop() {
    rides.splice(at, 1);
    if (at >= rides.length) at = 0;
  }
  function begin(ride) {
    phase = 'coming';
    name(ride);
    stage.curtain(false, medleyTimes.fade);
    wait('phase', medleyTimes.fade, () => { phase = 'running'; });
    if (!stopped()) play();
  }
  function name(ride) {
    cancel('title');
    stage.title(ride);
    if (ride) wait('title', medleyTimes.title, () => stage.title(null));
  }
  async function play() {
    const mine = turn;
    try {
      await stage.play();
    } catch (error) {
      if (mine !== turn || !onShow() || stopped()) return;
      // The browser wants a tap first: the button for it is shown. Or the sound is none that it can play, which it may have
      // told already while the drive was made ready. A start that was cut off by another is no fault.
      if (error?.name === 'NotAllowedError') hold();
      else if (error?.name === 'NotSupportedError') broken();
    }
  }
  // The stay is counted on the clock of the drive, which stands still while the drive does.
  function settle(next) {
    place = next;
    coming = null;
    since = stage.clock().time;
    cutAt = since + medleyStay.least + (medleyStay.most - medleyStay.least) * random();
    const own = ownCuts(place);
    if (!own.length) return;
    // The nearest of its own cuts, or where none of them is in the time it may stay, as far on in a long picture as can be.
    const ends = own.map(at => at - medleyOwn.before).filter(at => at >= since + medleyStay.least && at <= since + medleyStay.most);
    cutAt = ends.reduce((near, at) => Math.abs(at - cutAt) < Math.abs(near - cutAt) ? at : near, ends[0] ?? since + medleyStay.most);
  }
  function cut() {
    const { time, duration } = stage.clock();
    if (phase !== 'running' || time < cutAt || !(duration - time > medleyStay.end)) return;
    let next = coming ?? drawMedleyPlace(places, place, random);
    const soon = coming ? undefined : ownCuts(next).find(at => at > time && at - time < medleyOwn.glimpse);
    if (soon <= since + medleyStay.most) {
      coming = next;
      cutAt = soon;
      return;
    }
    if (soon) next = drawMedleyPlace(places.filter(other => other !== next), place, random);
    if (next === place) return;
    stage.look(next);
    settle(next);
  }
  const nearEnd = () => {
    const { time, duration } = stage.clock();
    // A very short drive is seen for half its length at least.
    return duration > 0 && Number.isFinite(duration) && duration - time <= Math.min(medleyTimes.fade / 1000 + medleySlack, duration / 2);
  };
  function go(byHand) {
    asked = byHand;
    phase = 'going';
    stage.curtain(true, medleyTimes.fade);
    wait('phase', medleyTimes.fade, () => {
      at = (at + 1) % rides.length;
      open();
    });
  }
  // Stands still where it is. A drive that was ending by itself comes back out of the dark: it is not over yet. One that was
  // left by hand still gives way to the next, which then stands still at its start.
  function rest() {
    if (phase === 'going' && !asked) {
      cancel('phase');
      phase = 'running';
      stage.curtain(false, medleyTimes.fade);
    }
    if (onShow()) stage.pause();
  }
  function goOn() {
    if (!onShow() || stopped()) return;
    // Played on at its very end, a sound would start over.
    if (nearEnd()) go(false);
    else play();
  }
  // Its sound cannot be played, and without it there is no time to go by.
  function broken() {
    if (!onShow()) return;
    drop();
    stage.curtain(true, 0);
    open();
  }
  // Something was touched: the buttons are there, and go again by themselves while the drive runs.
  function stir() {
    if (phase === 'off') return;
    stage.controls(true, held);
    if (held) cancel('controls');
    else wait('controls', medleyTimes.controls, () => stage.controls(false, held));
  }
  function hold() {
    if (phase === 'off' || held) return;
    held = true;
    rest();
    stir();
  }
  function resume() {
    if (phase === 'off' || !held) return;
    held = false;
    stir();
    goOn();
  }
  function end() {
    if (phase === 'off') return;
    phase = 'off';
    turn++;
    for (const name of [...timers.keys()]) cancel(name);
    stage.pause();
    stage.close();
  }
  return {
    get on() { return phase !== 'off'; },
    get phase() { return phase; },
    get held() { return held; },
    // `list` has the newest drive first.
    start(list) {
      if (phase !== 'off' || !list.length) return false;
      rides = [...list];
      at = 0;
      held = away = false;
      phase = 'loading';
      stage.curtain(true, 0);
      stir();
      open();
      return true;
    },
    hold, resume, stir, end,
    next() {
      if (phase === 'off') return;
      held = false;
      stir();
      if (onShow()) return go(true);
      if (phase === 'going') return void (asked = true);
      // The one that is being loaded is passed over.
      at = (at + 1) % rides.length;
      open();
    },
    // The page cannot be seen, or can be again.
    hide() {
      if (phase === 'off') return;
      away = true;
      rest();
    },
    back() {
      if (phase === 'off' || !away) return;
      away = false;
      goOn();
    },
    // What the clock tells: the time went on, it came to its end, it was stopped or started from outside, it cannot be
    // played, or it could go on and does not.
    tick() {
      if (!onShow() || stopped()) return;
      if (nearEnd()) go(false);
      else cut();
    },
    over() { if (onShow() && !stopped()) go(false); },
    halted() { if (onShow() && !stopped()) hold(); },
    started() { if (onShow() && held && !away) { held = false; stir(); } },
    stalled() { if (onShow() && !stopped()) play(); },
    broken,
  };
}
