// A car whose color is not read from the video yet: a gray that no one takes for the color of theirs.
const replayUnreadPaint = [.84, .96, .70, .90, 1.08].map(shade => `rgb(${[158, 164, 171].map(value => Math.round(value * shade)).join(', ')})`);

// The places that are laid along the drive itself, with no garage and no mat: how each is made, and whether the car
// raises dust on it and not smoke. The other places are the garages and the colors of the video.
const replayLaidPlaces = {
  road: { lay: course => createReplayRoad(course) },
  dirt: { lay: course => createReplayDirt(course), dusty: true },
};

// How much of the picture before stays under each picture while the drive runs. The edges of what moves are
// softened by it, and the corners of the models show less.
const replayAfterimage = .1;

function createDriveReplayViewer({ panel, canvas, onboard, drone: droneButton, orbitButton, watchButton, spots, broadcastSpot, sofaSpot, walkSpot, trackCar,
  orbitHelp, seats, driverSeat, eyesSeat, roadSeat, wheelSeat, rearSeat, tandemSeat,
  original, corrected, rotationComparison, play, seek, timeLabel, carSize, carSizeValue, carType, carKit, carWing, realColor, realColorStatus, carLights, carPods = null, backdropChoice, floorChoice = null,
  status, video, driveStart, chaseCar, rallySmoke, getOut }) {
  let starting;
  function cancelStart() {
    const previous = starting;
    starting = undefined;
    previous?.cancel();
  }
  let bodyPaint, shiftBackdrop, printed, pitMat, matName = 'echo';
  // The garage screen, once it has attached itself: the replay tells it what changed and asks it for the way out.
  let host = null;
  const views = { drone: droneButton, onboard, orbit: orbitButton, watch: watchButton };
  const spotButtons = { broadcast: broadcastSpot, sofa: sofaSpot, walk: walkSpot };
  const seatButtons = { onboard: driverSeat, eyes: eyesSeat, road: roadSeat, wheel: wheelSeat, rear: rearSeat, tandem: tandemSeat };
  const headingModes = { before: original, points: corrected };
  let stage = { full: false, turned: false };
  let ghost, ghostFresh = false, ghostAt = 0;
  let loadCourse, course, context, frame, renderedAt, playLabel, background, floor, backdrop, car, smokeSettings, smoke, roomSmokeSettings, roomSmoke, kindSmoke, shownBackdrop;
  let sizeChosen = false;
  let readLivery, livery, photoSheet, photosAsked;
  let view = 'watch', seat = 'onboard', orbit, pointer, headingMode = 'points';
  // Where the rider has turned to look, relative to the seat. It swings back once released.
  const look = { yaw: 0, pitch: 0 };
  let returning = false, relaxedAt;
  let spot = 'sofa', shots, cinema, tours, walk, stick, steppedAt;
  // The drone's place around the car. `chase` runs from 0 to 1 as it comes down behind the car, on its way `toward` either.
  let drone;
  // Whether the pilot sees the readings over the picture.
  let droneReadings = true;
  // The cars on the stand in the garage: the light one that was made of each kept car, by what it was made from, and those
  // that stand there now. `viewed` is the one that is looked at closely, until the eye is back where it came from.
  const lightCars = new Map();
  let displayed = [], displayAsked = 0, displayReady, viewed = null, told = null;
  // The camera that stands in the room, and the button drawn over the picture for what can be done from here.
  let standing, prompt, destination, targets = [], glide, shownPlace, shownEye, glideSheet, feed, fedAt = 0, fedTime;
  function goTo(x,z,place) {
    const w = walk.walker;
    const [tx,tz] = keepInReplayRoom(roomNow(),x,z);
    w.tracking = false;
    showTracking();
    destination = {x:tx,z:tz,place,until:performance.now()+18000};
    sync();
  }
  function floorTap(event) {
    if (!isWalking() || !standing || !walk) return;
    const p = touchAt(event), ratio = canvas.width/p.width;
    const x=p.x*ratio, y=p.y*ratio;
    const {eyeX,eyeZ,eyeHeight,yaw,pitch,focal}=replayCameraAt(course,driveTime(),'placed',standing,carScaleFor(course),null,canvas.width,canvas.height);
    const down=(y-canvas.height/2)/focal;
    const vertical=Math.sin(pitch)+down*Math.cos(pitch);
    const mat=roomNow().bench;
    const onMat=()=>{
      if(!mat || vertical<=.01) return false;
      const d=(eyeHeight-mat.surface)/vertical;
      const forward=d*(Math.cos(pitch)-down*Math.sin(pitch)), side=d*(x-canvas.width/2)/focal;
      const px=eyeX+forward*Math.cos(yaw)-side*Math.sin(yaw);
      const pz=eyeZ+forward*Math.sin(yaw)+side*Math.cos(yaw);
      return Math.abs(px-mat.x)<=mat.radiusX && Math.abs(pz-mat.z)<=mat.radiusZ;
    };
    // Seen from across the room, what can be touched of the stand reaches over the pit mat before it. There the mat goes first.
    const ofStand=t=>t.shown!==undefined || t.name==='display', matted=onMat();
    const hit=targets.filter(t=>Math.abs(x-t.x)<t.w && Math.abs(y-t.y)<t.h && !(matted && ofStand(t)))
      .sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
    if(hit){
      if(hit.seat) return climbIn(hit.seat);
      if(hit.shown!==undefined) return viewCar(hit.shown);
      if(hit.name==='bench') return usePlace('bench');
      const item=roomNow()[hit.name];
      if(item) goTo(item.x,item.z,hit.name);
      return;
    }
    if(vertical<=.01) return;
    if(matted) return usePlace('bench');
    const depth=eyeHeight/vertical, ahead=depth*(Math.cos(pitch)-down*Math.sin(pitch)), side=depth*(x-canvas.width/2)/focal;
    goTo(eyeX+ahead*Math.cos(yaw)-side*Math.sin(yaw),eyeZ+ahead*Math.sin(yaw)+side*Math.cos(yaw));
  }
  // The car on the stand under a touch, or the named part of one.
  function shownAt(event, kind = 'shown') {
    const { x, y, width } = touchAt(event), points = canvas.width / width;
    return targets.filter(target => target[kind] !== undefined && Math.abs(x * points - target.x) < target.w && Math.abs(y * points - target.y) < target.h)
      .sort((a, b) => Math.hypot(a.x - x * points, a.y - y * points) - Math.hypot(b.x - x * points, b.y - y * points))[0];
  }
  // The headlamps of a car that folds them away, on their way up or down: since when, from how far up, and whether the driver does it.
  // `lampsTold` is whether how they stand was ever chosen: an older drive of the FD3S has them folded without that.
  let folding = null, lifted = Boolean(carPods?.checked), lampsTold = true;
  const isRaised = () => Boolean(lifted && carModel().pods);
  // A car somebody made of photos that have its lamps up has them up when it is chosen, and on its stand.
  const standsUp = (paint, model = carModel()) => typeof ownBodies !== 'undefined' && Boolean(ownBodies.standsUp?.(paint?.racing, model));
  // How the headlamps stand, whether they are lit, and what the hand does at the switch. In a car that does not fold them away the
  // switch is for the light itself, which comes on, or goes out, as it is set.
  const lampsNow = () => {
    const moment = foldingNow();
    return carModel().pods ? { ...moment, lit: carLights.checked } : { ...moment, raised: 0, lit: folding ? moment.flip > .5 : carLights.checked };
  };
  const isSwitchUp = () => carModel().pods ? isRaised() : carLights.checked;
  function foldingNow() {
    const to = isSwitchUp() ? 1 : 0;
    if (!folding) return { raised: to, flip: to };
    const moment = replayFoldingAt(Math.max(0, (performance.now() - folding.at) / 1000), folding.from, to, folding.driven, folding.then);
    if (moment.over) folding = null;
    return moment;
  }
  // Whether somebody sits where the driver is seen at the switch: it lifts the lamps, or lights those that do not fold away.
  const canSwitch = () => view === 'onboard' && ['onboard', 'eyes', 'tandem', 'tandemEyes'].includes(seat);
  const tellFolding = () => host?.foldingChanged?.(!canSwitch() ? null : carModel().pods ? { raised: isRaised() } : { lit: carLights.checked });
  // Which car was chosen last, and how the lamps stood before one came that has them up in its photos. Another car has them so again,
  // unless somebody touched them meanwhile.
  let chosen = null, beforeUp = null;
  const ownLamps = up => lampsTold ? up : carType.value !== 'fd3s' && carLights.checked;
  function wearLamps(id, choosing = true) {
    const name = `${id} ${carType.value}`;
    if (name === chosen) return;
    chosen = name;
    if (!choosing) return;
    const before = beforeUp;
    if (before) {
      lampsTold = before.told;
      setLifted(ownLamps(before.up), before.told);
    }
    if (!standsUp({ racing: id })) return;
    const now = before ?? { up: lifted, told: lampsTold };
    setLifted(true);
    beforeUp = now;
  }
  // How the lamps are, to have them so again where a choice of cars is called off.
  function keepLamps() {
    const was = { lifted, lampsTold, beforeUp, chosen }, asked = touched;
    return () => {
      chosen = was.chosen;
      if (touched !== asked) return;
      setLifted(was.lifted, was.lampsTold);
      beforeUp = was.beforeUp;
      paint(true);
    };
  }
  let touched = 0;
  function setLifted(up, told = true) {
    beforeUp = null;
    lifted = up;
    lampsTold = told;
    if (carPods) carPods.checked = up;
    folding = null;
    tellFolding();
  }
  // Lifts the lamps or folds them away. `driven` has the driver do it, when the left hand is off the levers.
  function foldLamps(up, driven = false) {
    const before = foldingNow();
    touched++;
    setLifted(up);
    moveSwitch(before, driven);
  }
  // The light was switched in a car that does not fold its lamps away. The next one that does has them up with it, as if it was lit
  // there. Switched off it tells nothing of lamps that nobody chose: they stay folded in the FD3S, and elsewhere go with the light.
  function rememberLight() {
    if (carLights.checked || lampsTold) setLifted(carLights.checked || lifted);
    else setLifted(false, false);
  }
  // Has the driver of a car that does not fold its lamps away switch them on or off: the same choice as on the pit mat.
  function switchLights(on) {
    const before = foldingNow();
    carLights.checked = on;
    touched++;
    rememberLight();
    moveSwitch(before, true);
  }
  // From how it was `before` to how it is asked for now.
  function moveSwitch(before, driven) {
    const rate = video.playbackRate || 1;
    if ((before.raised !== Number(isSwitchUp()) || before.press) && !isStill()) {
      const { reach, flip, stay, back } = replayFolding, time = course ? driveTime() : 0;
      const wait = driven && course && isPlaying() && !before.press ? replayHandFree(course, inChaser() ? replayChaserAt(course, time, carScaleFor(course)).at : time, (reach + flip + stay + back) * rate) / rate : 0;
      folding = { at: performance.now() + wait * 1000, from: before.raised, driven, then: before.press ? before : {} };
    }
    paint(true);
    sync();
  }
  const keys = new Set();
  const isWalking = () => view === 'watch' && spot === 'walk';
  const inChaser = () => String(seat).startsWith('tandem');
  const isOnSofa = () => view === 'watch' && spot === 'sofa';
  // Where the drive is watched from, as the garage's map names it: a seat in a car, a place, or nothing on foot.
  // A car on the stand is told by which it is, and by where its beholder came from.
  const placeNow = () => view === 'onboard' ? { seat } : view !== 'watch' ? { place: view }
    : isViewing() ? { shown: viewed.card.id, from: viewed.from }
    : spot === 'walk' ? null : { place: spot === 'broadcast' ? 'monitor' : spot };
  let cameFrom = null;
  const isViewing = () => view === 'watch' && spot === 'display' && Boolean(viewed);
  // Where motion is to be spared, nothing glides or fades.
  const isStill = () => !globalThis.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The car in full is coming, or going, over the light one that stands there.
  const isFading = () => Boolean(viewed?.car) && (!isViewing() || viewed.fade < 1);
  const isFlying = () => view === 'drone' && Boolean(drone);
  const usesStick = () => isWalking() || isOnSofa() || isFlying();
  const isChased = () => Boolean(chaseCar?.checked);
  const roomNow = () => backdrop?.room ?? replayRoomAround(course);
  // The second car waits beside the mat until someone takes it out to chase the first.
  const parkedNow = () => isChased() ? null : roomNow().park ?? null;
  const say = key => typeof uiText === 'function' ? uiText(key) : key;
  // In the car and on the sofa the head swings back once let go. On foot it stays where it was turned.
  const isSeated = () => view === 'onboard' || (view === 'watch' && spot === 'sofa');
  const isPlaying = () => !video.paused && !video.ended;
  function visualTime(time) {
    return Math.max(0, Math.min(course.duration, time - driveStart()));
  }
  const driveTime = () => visualTime(shownTime());

  // A busy phone shows the video late while its clock runs on. Follow the picture, so that both stay together,
  // and fall back to the clock when no pictures are reported, as when the video is scrolled out of sight.
  let videoFrame, shown, paintedAt;
  const isShownFresh = now => shown !== undefined && now - shown.at < 250;
  function shownTime() {
    return isPlaying() && !video.seeking && isShownFresh(performance.now()) ? shown.time : video.currentTime;
  }
  function watchVideoFrames() {
    if (videoFrame !== undefined || !video.requestVideoFrameCallback) return;
    videoFrame = video.requestVideoFrameCallback((_now, { mediaTime }) => {
      videoFrame = undefined;
      shown = { time: mediaTime, at: performance.now(), painted: false };
      if (panel.open && isPlaying()) watchVideoFrames();
    });
  }
  // While playing, draw once for each picture of the video and never more than about 30 times a second.
  function isWaitingForVideo(now) {
    return isPlaying() && (now - paintedAt < 28 || (isShownFresh(performance.now()) && shown.painted));
  }

  // The picture in the garage has a pixel budget of its own. A video is drawn on its own canvas, unchanged by it.
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const limits = coarse ? [672,800,960] : [800,960,1120,1280];
  let level = limits.length-1, started = 0, frames = 0, lastDraw = 0;
  let late = 0, slow = 0, good = 0, nextUpgrade = 0, longest = 0;
  function sample(now) {
    if (!started || now-lastDraw > 5000) {
      started=lastDraw=now;
      frames=late=slow=good=longest=0;
    }
    const gap = now-lastDraw;
    if (gap > 55) late++;
    longest = Math.max(longest, gap);
    lastDraw=now;
    frames++;
    const elapsed=now-started;
    if (elapsed < 1100) return;
    const fps=(frames-1)*1000/elapsed;
    // One late frame must not trigger a resize of every WebGL canvas.
    slow = fps < 25 ? slow+1 : 0;
    good = fps >= 29 && longest < 65 ? good+1 : 0;
    const old=level;
    if ((slow >= 2 || (fps < 18 && late >= 3)) && level>0) {
      level--;
      nextUpgrade = now+20000;
    } else if (good >= 10 && now >= nextUpgrade && level<limits.length-1 &&
        !pointer && !stick && !destination && !keys.size) {
      level++;
    }
    frames=1; started=now; late=longest=0;
    if (old!==level) {
      slow=good=0;
      fitCanvas(false);
    }
  }
  // Draw no more pixels than the page can show. Beyond two per point the difference is lost in the motion.
  function fitCanvas(redraw = true) {
    const visible = canvas.clientWidth;
    if (!visible) return;
    const width = Math.min(limits[level], Math.max(480, Math.ceil(visible * Math.min(2, devicePixelRatio || 1) / 16) * 16));
    // Filling the screen, the picture takes the shape of the screen.
    const shape = stage.full && canvas.clientHeight ? Math.max(.3, Math.min(1, canvas.clientHeight / visible)) : 9 / 16;
    const height = Math.round(width * shape);
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    renderedAt = undefined;
    if (redraw) paint(true);
  }

  // Where a touch lies on the picture, and how far it moved along it, also while the picture is shown on its side.
  function touchAt(event) {
    const { left, top, right, width, height } = canvas.getBoundingClientRect();
    return stage.turned
      ? { x: event.clientY - top, y: right - event.clientX, width: height, height: width }
      : { x: event.clientX - left, y: event.clientY - top, width, height };
  }
  const movedBy = (event, from) => stage.turned
    ? [event.clientY - from.y, from.x - event.clientX] : [event.clientX - from.x, event.clientY - from.y];

  function watchFrom(time) {
    const room = roomNow();
    if (spot === 'sofa') return replaySofaAt(course, time, room, look);
    if (spot === 'display' && viewed && room.display) return replayDisplayEye(room.display.spots[viewed.index], viewed.rise);
    if (spot === 'walk' || spot === 'display') {
      return (walk ??= createReplayWalker(course, room, time, carScaleFor(course))).view(time, carScaleFor(course), isChased(), parkedNow());
    }
    if (spot === 'cinema') {
      const shots = cinemaNow(room), shot = replayCinemaShotAt(shots, time);
      // A cut is clean: nothing of the shot before stays under it.
      if (cinema.shot !== shot) ghostFresh = false;
      cinema.shot = shot;
      return replayCinemaAt(course, shots, time);
    }
    return replayBroadcastAt(course, shots ??= planReplayShots(course), time, room);
  }
  // The cuts of the film go by what stands about the course and by the cars in it, and are settled anew where that changed.
  function cinemaNow(room) {
    const scale = carScaleFor(course), chased = isChased(), puffs = smokeOn(smoke ?? roomSmoke) || null;
    if (cinema?.place !== backdrop || cinema.scale !== scale || cinema.chased !== chased || cinema.puffs !== puffs)
      cinema = { place: backdrop, scale, chased, puffs, shots: planReplayCinema(course, room, backdrop ?? {}, { scale, chased, parked: parkedNow(), puffs }) };
    return cinema.shots;
  }

  // What the one button over the picture does from here: use the thing in reach, or go back to walking.
  const placeLabels = { bench:'garageBench', laptop: 'replayUseLaptop', photos: 'replayUsePhotos', monitor: 'replayUseMonitor', drone: 'replayUseDrone', sofa: 'replayUseSofa', display: 'replayUseDisplay' };
  function actionNow() {
    if (!course) return null;
    if (view === 'onboard') return { label: 'replayGetOut', run: climbOut };
    if (view === 'drone') return { label: 'replayStepBack', run: landDrone };
    if(view==='orbit') return {label:'replayStepBack',run:walkAgain};
    if (view !== 'watch') return null;
    if (spot === 'broadcast') return { label: 'replayStepBack', run: walkAgain };
    if (isViewing()) return { label: 'replayStepBack', run: leaveCar };
    if (spot === 'sofa') return { label: 'replayStandUp', run: walkAgain };
    const room=roomNow(), mat=room.bench, person=walk?.walker;
    if (person && mat) {
      const dx=mat.x-person.x, dz=mat.z-person.z;
      const edge=Math.hypot(Math.max(0,Math.abs(dx)-mat.radiusX),Math.max(0,Math.abs(dz)-mat.radiusZ));
      const facing=dx*Math.cos(person.yaw)+dz*Math.sin(person.yaw);
      if(edge===0 || (edge<.65 && facing>.7*Math.hypot(dx,dz)))
        return {label:placeLabels.bench, run:()=>usePlace('bench')};
    }
    const near = person && replayPlacesNear(room, person.x, person.z, 1.7)[0];
    if (near?.name === 'display' && !displayed.length) return { label: 'displayMake', run: () => usePlace('display') };
    return near ? { label: placeLabels[near.name], run: () => usePlace(near.name) } : null;
  }

  function usePlace(name) {
    destination = null;
    if(name==='bench') return host?.openBench();
    if (name === 'laptop') {
      // Whoever reads the laptop stands turned to it, and looks at it again once it is closed.
      const laptop = roomNow().laptop, person = walk?.walker;
      if (laptop?.at && person) {
        person.tracking = false;
        person.yaw = Math.atan2(laptop.at[2] - person.z, laptop.at[0] - person.x);
        showTracking();
      }
      return host?.openAnalysis();
    }
    if (name === 'photos') {
      // The photos hang high for someone this small: the head goes back to look at them.
      const wall = roomNow().photos, person = walk?.walker;
      if (wall?.at && person) {
        const dx = wall.at[0] - person.x, dz = wall.at[2] - person.z;
        person.tracking = false;
        person.yaw = Math.atan2(dz, dx);
        person.pitch = -Math.min(1.1, Math.atan2(wall.at[1] - replayWalkerEye, Math.hypot(dx, dz)));
        showTracking();
      }
      return host?.openAlbum();
    }
    if (name === 'display') {
      // The car the person stands before. Where none is kept yet, one is made at the pit.
      const places = roomNow().display?.spots, person = walk?.walker;
      if (!places || !displayed.length) return host?.openBench();
      const off = index => Math.hypot(places[index].at[0] - person.x, places[index].at[2] - person.z);
      return viewCar(person ? displayed.reduce((best, _car, index) => off(index) < off(best) ? index : best, 0) : 0);
    }
    if (name !== 'drone') return selectSpot(name === 'monitor' ? 'broadcast' : 'sofa');
    // Take off looking the way the person was looking.
    drone = launchDrone(walk.walker.yaw);
    setView('drone');
    sync();
  }

  // A car on the stand is looked at closely: the eye goes up to it, and a finger turns it round. The drive goes on
  // meanwhile, as it does on the monitor and from the sofa.
  function viewCar(index, from = isOnSofa() ? 'sofa' : 'walk') {
    const shownCar = displayed[index];
    if (!shownCar || !roomNow().display) return;
    forgetViewed();
    // It may have been set up another way since it was put there.
    const { id } = shownCar.card, card = ownBodies.card(id) ?? shownCar.card;
    const looking = viewed = { index, card, model: replayCarOf(card.carType, card.carKit, card.carWing ?? 'own'), turn: 0, rise: .3, from, car: undefined, design: null, fade: 0 };
    readPhotos(id).then(({ design, letGo }) => {
      if (viewed !== looking || !design) return letGo();
      looking.design = { ...design, mark: `${id}#shown` };
      looking.letGo = letGo;
      paint(true);
      // The eye may have arrived before them, with the video paused: the car still has to come over the light one.
      sync();
    }).catch(error => console.warn('Could not read the pictures of a car:', error));
    selectSpot('display');
  }
  // The photos of a kept car, and how to give their memory back. Those of a car that is worn are not ours to empty.
  async function readPhotos(id) {
    const worn = ownBodies.worn(id), design = await ownBodies.read(id);
    return { design, letGo() {
      if (design && design !== worn) for (const { image } of Object.values(design.views)) image.width = image.height = 0;
    } };
  }
  function leaveCar(to = viewed?.from) {
    if (to === 'sofa') selectSpot('sofa');
    else walkAgain();
  }
  // Back to the car that was looked at, wherever it stands by now. One that is gone leaves its beholder where they came from.
  function viewAgain({ shown: id, from }) {
    const index = displayed.findIndex(({ card }) => card.id === id);
    if (index < 0 || !roomNow().display) return leaveCar(from);
    viewCar(index, from);
  }
  // Says something over the picture for a few seconds.
  function tell(key) {
    const said = told = { key };
    setTimeout(() => {
      if (told !== said) return;
      told = null;
      if (course) paint(true);
    }, 4000);
    paint(true);
  }
  // The name of a part was touched: the car is set up the next way, before the eyes of whoever looks at it, and kept so.
  // A small picture of it goes with that, by which it is chosen at the pit.
  async function refitShown(part) {
    const looking = viewed, setting = nextReplaySetting(looking.card, part);
    if (!setting || !looking.car || !looking.design) return;
    setUp(looking, { ...looking.card, ...setting });
    const { id } = looking.card, photo = looking.car && photographShown(looking);
    try {
      const card = await ownBodies.change(id, photo ? { ...setting, photo } : setting);
      if (card) host?.carRefitted?.(card);
      // It was taken away meanwhile, from another page.
      else if (viewed === looking && isViewing()) leaveCar();
    } catch (error) {
      console.warn('Could not keep the setting of a car:', error);
      // It is as it was kept before. Where it was touched again since, that is what counts, and it tells of itself.
      const kept = ownBodies.card(id), worn = card => `${card.carKit} ${card.carWing ?? 'own'}`;
      if (!kept || worn(kept) === worn(looking.card)) return;
      if (viewed === looking) setUp(looking, kept);
      tell('displayUnsaved');
    }
  }
  // The car that is looked at wears another setting. Its picture is made once, for it and for the light one on the stand.
  function setUp(looking, card) {
    looking.card = card;
    looking.model = replayCarOf(card.carType, card.carKit, card.carWing ?? 'own');
    looking.car.dispose();
    looking.car = createReplayCar(looking.model) ?? null;
    const picture = looking.car && paintOwnBody(looking.design, looking.model), key = lightKey(card);
    if (picture) {
      if (!lightCars.has(key)) lightCars.set(key, { model: looking.model, picture: shrinkReplayDisplayCar(picture) });
      looking.design.drawn = { model: looking.model, picture };
    }
    paint(true);
  }
  const lightKey = card => [card.id, card.carType, card.carKit, card.carWing ?? 'own'].join(' ');
  function photographShown({ car: own, design }) {
    const large = Object.assign(document.createElement('canvas'), { width: 760, height: 420 }), small = Object.assign(document.createElement('canvas'), { width: 190, height: 105 });
    previewCar(large, { 4: replayUnreadPaint[4], racing: design }, .5, 1, false, null, own);
    small.getContext('2d').drawImage(large, 0, 0, small.width, small.height);
    large.width = 0;
    return small.toDataURL('image/png');
  }
  function forgetViewed() {
    viewed?.car?.dispose();
    viewed?.letGo?.();
    viewed = null;
  }
  // The car itself is made once the eye has come up to it, so that nothing holds the way there up. Until then, and on the
  // way back once it has turned to its place again, the light one stands there. For a moment both are seen, one through the
  // other, so that nothing jumps from the one to the other.
  function shownCarNow(between) {
    if (!viewed) return null;
    const stand = roomNow().display?.spots[viewed.index];
    const now = performance.now(), step = isStill() ? 1 : Math.min(.2, (now - (viewed.stepped ?? now)) / 260);
    viewed.stepped = now;
    if (!isViewing()) {
      viewed.turn *= .7;
      if (Math.abs(viewed.turn) < .02) viewed.fade -= step;
      if (isStill() || !stand || !viewed.car || viewed.fade <= 0) forgetViewed();
    } else if (!between && viewed.car === undefined && viewed.design) viewed.car = createReplayCar(viewed.model) ?? null;
    if (viewed?.car && isViewing() && viewed.fade < 1) viewed.fade = Math.min(1, viewed.fade + step);
    return viewed?.car && stand ? { car: viewed.car, design: viewed.design, index: viewed.index, at: stand.at, heading: stand.heading + viewed.turn, turn: viewed.turn,
      paint: replayUnreadPaint[4], light: replayDisplayTone(stand.light), fade: viewed.fade, raised: standsUp({ racing: viewed.design }, viewed.model) ? 1 : 0 } : null;
  }

  // Sets the newest of the kept cars on the stand. Each is made once, with a pause between two so that the picture goes on.
  function showDisplay() {
    if (!backdrop?.showCars || typeof ownBodies === 'undefined') return displayReady = Promise.resolve();
    const asked = ++displayAsked, stand = backdrop;
    return displayReady = (async () => {
      const row = [], kept = new Set();
      for (const card of replayDisplayed(ownBodies.cards)) {
        const key = lightKey(card);
        if (!lightCars.get(key)?.corners) {
          try {
            const drawn = lightCars.has(key), { design, letGo } = drawn ? {} : await readPhotos(card.id), model = replayCarOf(card.carType, card.carKit, card.carWing ?? 'own');
            await new Promise(resolve => setTimeout(resolve, 30));
            if (asked !== displayAsked) return letGo?.();
            if (!drawn) {
              const picture = design && paintOwnBody(design, model);
              letGo();
              if (!picture) continue;
              lightCars.set(key, { model, picture: shrinkReplayDisplayCar(picture) });
              picture.width = picture.height = 0;
            }
            lightCars.get(key).corners = carveReplayDisplayCar(model, undefined, standsUp({ racing: card.id }, model));
          } catch (error) {
            console.warn('Could not set a car on the stand:', error);
            continue;
          }
        }
        kept.add(key);
        row.push({ ...lightCars.get(key), card });
      }
      if (asked !== displayAsked || stand !== backdrop) return;
      for (const [key, { picture }] of lightCars) if (!kept.has(key)) {
        picture.width = picture.height = 0;
        lightCars.delete(key);
      }
      // The garage and a movie of it go on without the cars, where they cannot be set.
      try {
        stand.showCars(row);
        displayed = row;
      } catch (error) {
        console.warn('Could not set the cars on the stand:', error);
        displayed = [];
      }
      // One that was taken away is no longer looked at.
      if (viewed) {
        const index = displayed.findIndex(({ card }) => card.id === viewed.card.id);
        if (index >= 0) viewed.index = index;
        else if (isViewing()) leaveCar();
      }
      if (course) paint(true);
    })();
  }

  // Back on foot, where the person last stood.
  function walkAgain() {
    pointOut('walk');
    setView('watch');
    showTracking();
    sync();
  }

  // The drone lifts off the floor where it stood. Where motion is to be spared, it is in the air at once.
  function launchDrone(yaw) {
    const from = roomNow()?.drone?.at, still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return { yaw, pitch: .85, distance: 6, chase: 0, toward: 0, rise: from && !still ? 0 : 1, from };
  }

  // Stepping off the drone, it comes back to where it stood and sets down first.
  function landDrone() {
    if (!drone?.from || !(drone.rise > 0) || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return walkAgain();
    drone.landing = true;
    sync();
  }

  // The drone takes its place behind the car as where it is turned from, once it is steered again.
  function steerDrone() {
    if (drone.chase > .5) Object.assign(drone, { yaw: replayFollowAt(course, driveTime()), pitch: .37, distance: 2.9, chase: 0 });
    drone.toward = 0;
  }

  function flyDrone(now) {
    const elapsed = Number.isFinite(now - steppedAt) ? Math.max(0, Math.min(.05, (now - steppedAt) / 1000)) : 1 / 60;
    steppedAt = now;
    if (drone.landing) {
      drone.rise = Math.max(0, drone.rise - elapsed / 1.6);
      renderedAt = undefined;
      if (drone.rise > 0) return;
      drone.landing = false;
      return walkAgain();
    }
    if (stick && (stick.dx || stick.dy)) {
      steerDrone();
      // Push ahead to come closer, and aside to fly around.
      drone.distance = Math.max(2.4, Math.min(11, drone.distance + stick.dy * 4.5 * elapsed));
      drone.yaw += stick.dx * 1.3 * elapsed;
    }
    if (drone.chase !== drone.toward) {
      drone.chase = drone.toward ? Math.min(1, drone.chase + elapsed / .9) : Math.max(0, drone.chase - elapsed / .9);
    }
    if (drone.rise < 1) drone.rise = Math.min(1, drone.rise + elapsed / 1.9);
    renderedAt = undefined;
  }
  const isDroneMoving = () => isFlying() && (drone.landing || drone.rise < 1 || drone.chase !== drone.toward || Boolean(stick && (stick.dx || stick.dy)));

  // Turns a place in the room into a place on the picture, for the camera that stands in the room.
  function projector() {
    if (!standing) return null;
    const { camera, focal } = replayCameraAt(course, driveTime(), 'placed', standing, carScaleFor(course), null, canvas.width, canvas.height);
    return (x, y, z) => {
      const [across, up, ahead] = camera(x, y, z);
      return ahead > .3 ? { x: canvas.width / 2 + across * focal / ahead, y: canvas.height / 2 - up * focal / ahead, size: focal / ahead } : null;
    };
  }

  // A tap on the car sends the drone behind it, and another tap lets it go again.
  function tapDrone(event) {
    const project = projector(), pose = replayPoseAt(course, driveTime()), scale = carScaleFor(course);
    const at = project?.(pose.x, .18 * scale, pose.z);
    if (!at) return;
    const { x, y, width } = touchAt(event), points = canvas.width / width;
    if (Math.hypot(x * points - at.x, y * points - at.y) > Math.max(34 * points, at.size * .75 * scale)) return;
    drone.toward = drone.toward ? 0 : 1;
    sync();
  }

  function label(text, x, y, size, strong) {
    context.font = `${strong ? 600 : 500} ${size}px system-ui, sans-serif`;
    const width = context.measureText(text).width + size * (strong ? 2.2 : 1.4), height = size * (strong ? 2.4 : 1.9);
    const left = x - width / 2, top = y - height / 2, round = height / 2;
    context.beginPath();
    context.moveTo(left + round, top);
    context.arcTo(left + width, top, left + width, top + height, round);
    context.arcTo(left + width, top + height, left, top + height, round);
    context.arcTo(left, top + height, left, top, round);
    context.arcTo(left, top, left + width, top, round);
    context.closePath();
    context.fillStyle = strong ? 'rgba(20, 20, 20, .66)' : 'rgba(20, 20, 20, .42)';
    context.fill();
    if (strong) {
      context.lineWidth = size / 10;
      context.strokeStyle = 'rgba(255, 255, 255, .6)';
      context.stroke();
    }
    context.fillStyle = strong ? '#fff' : 'rgba(255, 255, 255, .88)';
    context.fillText(text, x, y + size * .04);
    return { left, top, width, height };
  }

  // Name the things that can be used while on foot, and show the button for what can be done right now.
  function paintPrompts() {
    // While the garage plays by itself there is nobody to use them.
    if (host?.unattended?.()) {
      targets = [];
      prompt = null;
      return;
    }
    const points = canvas.width / (canvas.clientWidth || canvas.getBoundingClientRect().width || canvas.width);
    context.save();
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    targets = [];
    const project = isWalking() || isOnSofa() ? projector() : null;
    if (project) for (const [shown, { at: [x, y, z] }] of (roomNow().display?.spots ?? []).slice(0, displayed.length).entries()) {
      const at = project(x, y + .14, z);
      if (at) targets.push({ ...at, shown, w: Math.max(18 * points, at.size * .42), h: Math.max(20 * points, at.size * .2) });
    }
    if (project && isWalking()) {
      const room = roomNow(), parked = parkedNow(), scale = carScaleFor(course);
      const tags = replayPlacesNear(room, walk.walker.x, walk.walker.z, 30).map(({name,at})=>[name,at]);
      for(const [seat,pose] of replayCarsAt(course,driveTime(),scale,isChased(),parked)){
        const at=project(pose.x,.19*scale,pose.z);
        if(!at) continue;
        targets.push({...at,seat,w:Math.max(23*points,at.size*scale*.47),h:Math.max(22*points,at.size*scale*.22)});
        if(inChaser() && parked){
          const y=at.y-.34*at.size*scale;
          label(say('replayTandemSeat'),at.x,y,12*points,false);
          targets.push({seat,x:at.x,y,w:36*points,h:21*points});
        }
      }
      for (const [name, [x, y, z]] of tags) {
        const at = project(x, y, z);
        if (at && at.x > 0 && at.x < canvas.width && at.y > 0 && at.y < canvas.height) {
          const key = name==='bench'?'garageBench':name==='drone'?'replayDrone':placeNames[name];
          const tag=label(say(key),at.x,at.y,13*points,false);
          const center=project(x,y*.55,z);
          if(center && name!=='bench') targets.push({...center,name,w:Math.max(24*points,at.size*.46),h:Math.max(24*points,at.size*y*.4)});
          targets.push({...at,name,w:Math.max(tag.width/2,24*points),h:26*points});
        }
      }
    }
    // The parts that can be changed have their names on the car itself, with what it wears now.
    if (isViewing() && viewed.car && standing && !glide) {
      const { at: [x, y, z], heading } = roomNow().display.spots[viewed.index], turn = heading + viewed.turn, cos = Math.cos(turn), sin = Math.sin(turn);
      const { carKit, carWing = 'own' } = viewed.card, near = projector();
      for (const [part, [along, up, across]] of Object.entries(replayDisplayParts)) {
        if (!nextReplaySetting(viewed.card, part)) continue;
        const at = near(x + cos * along - sin * across, y + up, z + sin * along + cos * across);
        if (!at) continue;
        const worn = part === 'wing' ? `${say('displayWing')} ${say(`carWing_${wornWing(viewed.card.carType, carWing)}`)}` : `${say('displayAero')} ${say(`displayAero_${carKit === 'stock' ? 'stock' : 'aero'}`)}`;
        const tag = label(worn, at.x, at.y, 13 * points, false);
        targets.push({ ...at, part, w: tag.width / 2 + 6 * points, h: 22 * points });
      }
    }
    if (told) label(say(told.key), canvas.width / 2, canvas.height - 78 * points, 13 * points, true);
    const action = actionNow();
    prompt = action && { ...label(say(action.label), canvas.width / 2, canvas.height - 34 * points, 15 * points, true), run: action.run };
    context.restore();
  }
  const placeNames = { monitor: 'replayPlaceMonitor', sofa: 'replayPlaceSofa', laptop: 'replayPlaceLaptop', photos: 'replayPlacePhotos', display: 'replayPlaceDisplay' };

  // Whether the touch lies on the button drawn over the picture.
  function isOnPrompt(event) {
    if (!prompt) return false;
    const { x, y, width } = touchAt(event), points = canvas.width / width;
    return x * points >= prompt.left && x * points <= prompt.left + prompt.width && y * points >= prompt.top - 6 * points
      && y * points <= prompt.top + prompt.height + 6 * points;
  }

  function walkingPush() {
    const pressed = (...names) => names.some(name => keys.has(name)) ? 1 : 0;
    return [pressed('arrowup', 'w') - pressed('arrowdown', 's') + (stick ? -stick.dy : 0),
      pressed('arrowright', 'd') - pressed('arrowleft', 'a') + (stick ? stick.dx : 0)];
  }

  function stepWalk(now) {
    const elapsed = Number.isFinite(now - steppedAt) ? Math.max(0, Math.min(.05, (now - steppedAt) / 1000)) : 1 / 60;
    steppedAt = now;
    if (!walk) return;
    let direction=walkingPush();
    // A step of the person's own gives up the way they were on, and with it the place to come back to.
    if(direction.some(Boolean)) destination=cameFrom=null;
    if(destination){
      const w=walk.walker, {x,z,place,until}=destination;
      const dx=x-w.x,dz=z-w.z;
      if(Math.hypot(dx,dz)<(place ? .85 : .12) || now>until){
        // There already, the place still waits for the eye to come over.
        if(place && glide && now<=until) direction=[0,0];
        else{
          destination=null;
          if(place && now<=until) return usePlace(place);
          cameFrom=null;
        }
      }else{
        const angle=Math.atan2(dz,dx)-w.yaw;
        direction=[Math.cos(angle),Math.sin(angle)];
      }
    }
    // Led to a place, the walk is brisk.
    walk.step(elapsed * (destination ? 1.8 : 1),direction,driveTime(),isChased(),parkedNow());
    renderedAt = undefined;
    if (walk.walker.touched && !destination) climbIn(walk.walker.touched);
  }

  // A person who walks into a car rides in it, and steps out beside it again.
  function climbIn(name) {
    if(walk) walk.walker.touched = null;
    // The car that waited beside the mat sets off, and keeps chasing after its rider gets out again.
    if (name === 'tandem' && chaseCar) chaseCar.checked = true;
    setView('onboard');
    selectSeat(name);
  }

  function climbOut() {
    if (!course || view !== 'onboard') return;
    const time = driveTime(), scale = carScaleFor(course);
    walk ??= createReplayWalker(course, roomNow(), time, scale);
    walk.leave(inChaser() ? replayChaserAt(course, time, scale) : replayPoseAt(course, time), scale);
    // Turn to the car at once, even while the video is paused.
    walk.step(1, [0, 0], time, isChased(), parkedNow());
    pointOut('walk');
    setView('watch');
    showTracking();
    paint(true);
  }

  // The stick shows where to put the thumb, and how far it is pushed.
  function paintStick() {
    const scale = canvas.width / (canvas.clientWidth || canvas.getBoundingClientRect().width || canvas.width), radius = 34 * scale;
    const x = stick.start.x * scale, y = stick.start.y * scale;
    context.save();
    context.lineWidth = 1.5 * scale;
    context.strokeStyle = 'rgba(255, 255, 255, .55)';
    context.fillStyle = 'rgba(20, 20, 20, .22)';
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = 'rgba(255, 255, 255, .7)';
    context.beginPath();
    context.arc(x + (stick?.dx ?? 0) * radius, y + (stick?.dy ?? 0) * radius, radius * .38, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function paint(force = false) {
    if (!panel.open || !course || !context || host?.entering() || host?.choosing() || host?.reading?.()) return;
    const time = shownTime();
    seek.value = String(time);
    const label = formatTimelineTime(time);
    if (timeLabel.textContent !== label) timeLabel.textContent = label;

    const trackTime = visualTime(time);
    const visibleCourse = headingMode === 'before' ? { ...course, points: course.before } : course;
    if (!force && renderedAt === trackTime) return;
    if (stage.full && (isPlaying() || stick || keys.size || destination || returning || pointer?.moved)) sample(performance.now());
    renderedAt = trackTime;
    if (shown) shown.painted = true;
    draw(visibleCourse, trackTime);
    // While the drive runs, a little of each picture stays under the next: the edges of what moves are softened by it.
    // A picture from another moment, as after a seek, is not one to leave under this one.
    const trail = isPlaying() ? replayAfterimage : 0;
    if (Math.abs(trackTime - ghostAt) > .25) ghostFresh = false;
    ghostAt = trackTime;
    if (trail && typeof context.drawImage === 'function' && typeof document !== 'undefined') {
      const { width, height } = context.canvas;
      if (!ghost || ghost.width !== width || ghost.height !== height) {
        ghost = Object.assign(document.createElement('canvas'), { width, height });
        ghostFresh = false;
      }
      const kept = ghost.getContext?.('2d');
      if (kept) {
        if (ghostFresh) {
          context.save();
          context.globalAlpha = trail;
          context.drawImage(ghost, 0, 0);
          context.restore();
        }
        kept.globalCompositeOperation = 'copy';
        kept.drawImage(context.canvas, 0, 0);
        ghostFresh = true;
      }
    } else ghostFresh = false;
    // Not on the way to the drone, where the eye is not its own yet, nor while it stands on the floor.
    if (droneReadings && isFlying() && standing && !glide && context.measureText) {
      const scale = carScaleFor(course);
      paintReplayDroneView(context, visibleCourse, trackTime,
        replayCameraAt(visibleCourse, trackTime, 'placed', standing, scale, null, canvas.width, canvas.height), scale, Math.max(0, Math.min(1, ((drone.rise ?? 1) - .1) * 5)));
    }
    if (onBareRoad() && !glide && context.measureText) {
      const scale = carScaleFor(course), own = replayPoseAt(visibleCourse, trackTime);
      const chaser = isChased() || inChaser() ? replayChaserAt(visibleCourse, trackTime, scale) : null;
      paintReplayRaceView(context, raceNow(), trackTime, { ride: inChaser() ? chaser : own, other: inChaser() ? own : chaser,
        points: canvas.width / (canvas.clientWidth || canvas.getBoundingClientRect().width || canvas.width) });
    }
    if (usesStick() && stick) paintStick();
    paintPrompts();
    const inDrive = time >= driveStart() && time <= driveStart() + course.duration;
    const message = inDrive && replayPoseAt(course, trackTime).gap ? 'replayMissingPosition' : '';
    if (status.dataset.message !== message) {
      status.dataset.message = message;
      setUiText(status, message);
    }
  }

  // Draws the moment on the garage's own picture.
  function draw(shownCourse, trackTime) {
    const placed = view === 'watch' ? watchFrom(trackTime) : isFlying() ? replayDroneAt(shownCourse, trackTime, roomNow(), drone) : null;
    standing = placed && !placed.view ? placed : null;
    // A broadcast also cuts to a camera on the car, which is drawn as that seat.
    // In the garage the first seat of each car is its driver's, with the cabin around it.
    const seatView = host ? ({ onboard: 'cockpit', tandem: 'tandemCockpit' })[seat] ?? seat : seat;
    const shownView = placed ? placed.view ?? 'placed' : view === 'onboard' ? seatView : view;
    const lamps = lampsNow();
    const options = {
      // On the monitor the dial keeps clear of the screen's rim. A number is how far in.
      meter: onScreen() ? Math.min(canvas.width, canvas.height) * .06 : true,
      orbit: placed?.view ? undefined : placed ?? orbit, look: placed?.view ? null : look,
      // The garage's own picture has smoke whatever the effect of the video is.
      floor: backdrop?.ground ?? floor, backdrop, car, smoke: smokeOn(smoke ?? roomSmoke), carScale: Number(carSize.value) / 100, lights: lamps.lit, chased: isChased(),
      parked: parkedNow(), flown: isFlying(), raised: lamps.raised, switching: lamps,
    };
    const shownCar = bodyPaint ? { ...shownCourse, paint:bodyPaint } : shownCourse;
    feedScreens(shownCar, trackTime, shownView, options);
    const between = glideFrom(shownCourse, trackTime, shownView, options);
    options.shown = shownCarNow(between);
    if (between) drawDriveReplay(context, shownCar, trackTime, 'placed', { ...options, orbit: between, look: null });
    else drawDriveReplay(context, shownCar, trackTime, shownView, options);
    // Arrived at the monitor, the broadcast is seen on its screen.
    if (!between && onScreen()) paintReplayScreenFrame(context, canvas.width, canvas.height);
  }

  const onScreen = () => Boolean(host) && view === 'watch' && spot === 'broadcast';

  // The monitor in the garage shows the broadcast live, and the laptop beside it the drive in numbers. Neither is painted while
  // nothing of its glass is seen, and small in the picture it is painted less often. While the video plays the painting waits
  // for the frame between two pictures of it: on top of a picture it would make every other one late.
  let waitingFeed;
  function feedScreens(shownCar, trackTime, shownView, options) {
    if (!host || !backdrop?.showOnScreen || onScreen() || view === 'orbit') return waitingFeed = undefined;
    // It got no frame of its own since the last picture.
    if (waitingFeed) return feedWaiting();
    const lens = replayCameraAt(course, trackTime, shownView, options.orbit, options.carScale, options.look, canvas.width, canvas.height, car?.cabinRise);
    const now = performance.now(), { monitor, laptop } = roomNow();
    const seen = place => place?.glass ? replayGlassSeen(place.glass, lens.camera, lens.focal, canvas.width, canvas.height) : 0;
    // With a little slack, so that a frame that comes a moment early still counts.
    const due = (last, rate) => now - last >= 1000 / rate - 4;
    const onMonitor = isFlying() ? 0 : seen(monitor), onLaptop = seen(laptop);
    if (onMonitor && trackTime !== fedTime && due(fedAt, onMonitor < .01 ? 2 : onMonitor < .03 ? 5 : 15)) waitingFeed = () => feedScreen(shownCar, trackTime, options);
    else if (onLaptop && trackTime !== lapFedTime && due(lapFedAt, onLaptop < .015 ? 3 : 12)) waitingFeed = () => feedLaptop(trackTime);
    if (!isPlaying()) feedWaiting();
  }
  function feedWaiting() {
    const paintIt = waitingFeed;
    waitingFeed = undefined;
    paintIt?.();
  }

  // That is the whole scene drawn a second time, so it is drawn small.
  function feedScreen(shownCar, trackTime, options) {
    fedAt = performance.now();
    fedTime = trackTime;
    if (!feed) {
      feed = document.createElement('canvas');
      feed.width = 240;
      feed.height = 135;
    }
    const pen = feed.getContext('2d'), shot = replayBroadcastAt(course, shots ??= planReplayShots(course), trackTime, roomNow());
    drawDriveReplay(pen, shownCar, trackTime, shot.view ?? 'placed', { ...options, meter: true, flown: false,
      orbit: shot.view ? undefined : shot, look: null });
    pen.fillStyle = '#e5352b';
    pen.beginPath();
    pen.arc(14, 14, 4, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = '#fff';
    pen.font = '700 11px ui-sans-serif, system-ui, sans-serif';
    pen.textBaseline = 'middle';
    pen.fillText('LIVE', 22, 14.5);
    backdrop.showOnScreen(feed);
  }
  // The laptop beside it shows the drive in small: its line with the car on it, the angle and the whole drive's
  // graph. That is a small flat picture, painted a few times a second.
  let lapFeed, lapData, lapFedAt = 0, lapFedTime, filmData;
  const lapKept = {};
  const drivenNow = () => lapData?.course === course ? lapData : lapData = { course, data: analyzeDrive(course) };
  // The same with its laps, which only the ride over the bare road asks for.
  function raceNow() {
    const driven = drivenNow();
    if (driven.laps === undefined) driven.laps = findDriveLaps(driven.data);
    return driven;
  }
  function feedLaptop(trackTime) {
    if (typeof analyzeDrive !== 'function') return;
    lapFedAt = performance.now();
    lapFedTime = trackTime;
    const make = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    lapFeed ??= make(240, 150);
    paintAnalysisGlance(lapFeed.getContext('2d'), drivenNow().data, Math.max(0, Math.min(course.duration, trackTime)), lapKept, make);
    backdrop.showOnScreen(lapFeed, 'laptop');
  }
  // Up close in front of the monitor, where its screen fills the picture.
  function screenEye() {
    const monitor = roomNow()?.monitor;
    if (!monitor?.at) return null;
    const [x, top, z] = monitor.at, y = top * .952, back = top * 1.16;
    const [dx, dz] = monitor.facing ?? [monitor.x - x, monitor.z - z].map((v, i, all) => v / (Math.hypot(...all) || 1));
    return aimReplayCamera([x + dx * back, y, z + dz * back], [x, y, z], .78);
  }

  // In the garage, going to another place is a move of the eye and not a cut: for a moment the picture is seen
  // from between where the eye was and where it is going. Tells that eye, or nothing once it has arrived.
  function glideFrom(shownCourse, trackTime, shownView, options) {
    const place = host ? `${view}/${view === 'watch' ? spot : view === 'onboard' ? seat : ''}` : '';
    const moved = place && shownPlace && place !== shownPlace;
    shownPlace = place;
    if (!place || isStill()) return glide = shownEye = null;
    const size = Math.max(canvas.width, canvas.height * 1.1);
    const at = replayCameraAt(shownCourse, trackTime, shownView, options.orbit, carScaleFor(course), options.look, canvas.width, canvas.height, car?.cabinRise);
    // The way to the monitor ends at its screen, and the way from it starts there.
    const to = onScreen() && screenEye()
      || { eye: [at.eyeX, at.eyeHeight, at.eyeZ], yaw: at.yaw, pitch: at.pitch, tilt: at.tilt, lens: at.focal / size };
    if (moved && shownEye) glide = { from: shownEye, started: performance.now(), takes: onScreen() ? 1000 : 700 };
    const passed = glide ? (performance.now() - glide.started) / glide.takes : 1;
    if (passed >= 1) {
      glide = null;
      shownEye = to;
      return null;
    }
    const weight = passed * passed * (3 - 2 * passed), mix = (a, b) => a + (b - a) * weight, { from } = glide;
    return shownEye = { eye: from.eye.map((value, i) => mix(value, to.eye[i])), yaw: mixReplayAngle(from.yaw, to.yaw, weight),
      pitch: mix(from.pitch, to.pitch), tilt: mix(from.tilt, to.tilt), lens: mix(from.lens, to.lens) };
  }

  // Dragging reports faster than the video moves on, so leave the drawing to the next picture while it plays.
  function refresh() {
    if (isPlaying()) renderedAt = undefined;
    else if (stage.full && pointer && host) {
      renderedAt = undefined;
      if (frame === undefined) frame = requestAnimationFrame(tick);
    } else paint(true);
  }

  function stopDrawing() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (videoFrame !== undefined) video.cancelVideoFrameCallback(videoFrame);
    frame = videoFrame = shown = paintedAt = undefined;
  }

  function faceForward() {
    look.yaw = look.pitch = 0;
    returning = false;
    relaxedAt = undefined;
  }

  function relaxLook(now) {
    if (!returning) return;
    const elapsed = Number.isFinite(now - relaxedAt) ? Math.max(0, Math.min(.05, (now - relaxedAt) / 1000)) : 1 / 60;
    relaxedAt = now;
    const keep = Math.exp(-elapsed / .22);
    look.yaw *= keep;
    look.pitch *= keep;
    if (Math.hypot(look.yaw, look.pitch) < .004) faceForward();
    renderedAt = undefined;
  }

  function releaseLook() {
    if (!isSeated() || !(look.yaw || look.pitch)) return;
    returning = true;
    relaxedAt = undefined;
    sync();
  }

  function tick(now) {
    const input = (pointer?.moved && renderedAt === undefined) || stick || keys.size || destination || returning || isDroneMoving() || glide || isFading() || folding;
    if ((!input || now-paintedAt < 14) && isWaitingForVideo(now)) {
      frame = requestAnimationFrame(tick);
      feedWaiting();
      return;
    }
    frame = undefined;
    paintedAt = now;
    relaxLook(now);
    if (glide || isFading() || folding) renderedAt = undefined;
    if (isWalking()) stepWalk(now);
    else if (isFlying()) flyDrone(now);
    sync();
  }

  function sync() {
    if (starting) return;
    if (!panel.open || !course || !context) return;
    const knownDuration = Number.isFinite(video.duration) && video.duration > 0;
    seek.disabled = !knownDuration;
    if (knownDuration && Number(seek.max) !== video.duration) seek.max = String(video.duration);
    const playing = isPlaying();
    if (playing) watchVideoFrames();
    const label = playing ? 'replayPause' : 'replayPlay';
    if (label !== playLabel) {
      setUiText(play, label);
      playLabel = label;
    }
    // Audio timeupdate and pointer events can coincide with an already queued frame.
    if (!stage.full || !playing || frame === undefined || video.seeking) paint();
    const moving = playing || returning || (isWalking() && (destination || walkingPush().some(Boolean))) || isDroneMoving() || Boolean(glide) || isFading() || Boolean(folding);
    if (moving && frame === undefined) frame = requestAnimationFrame(tick);
    if (!moving) {
      started=0;
      stopDrawing();
      steppedAt = undefined;
    }
  }

  function setView(next) {
    // Whoever gets into a car or takes off from before the stand has left it, and comes back to where they were before.
    if (next !== 'watch' && spot === 'display') pointOut(viewed?.from ?? 'walk');
    destination=null; host?.viewChanged(next, spot, inChaser(), onBareRoad(next));
    if (next === 'orbit' && !orbit && course) {
      const pose = replayPoseAt(course, driveTime());
      orbit = { yaw: pose.heading - .7, pitch: .47 };
    }
    if (next === 'drone' && !drone && course) {
      drone = launchDrone(replayPoseAt(course, driveTime()).heading - .7);
    }
    pointer = undefined;
    faceForward();
    view = next;
    tellFolding();
    for (const [name, button] of Object.entries(views)) button.setAttribute('aria-pressed', String(name === view));
    const turnable = view === 'orbit' || view === 'drone' || isSeated() || isWalking() || isViewing();
    seats.hidden = view !== 'onboard';
    spots.hidden = view !== 'watch';
    trackCar.hidden = !isWalking();
    showTracking();
    stick = undefined;
    keys.clear();
    orbitHelp.hidden = !turnable;
    setUiText(orbitHelp, view === 'drone' ? 'replayDroneHelp' : isWalking() ? 'replayWalkHelp' : isSeated() ? 'replayLookHelp' : 'replayOrbitHelp');
    canvas.tabIndex = turnable ? 0 : -1;
    canvas.classList.toggle('orbitCamera', turnable);
    if (turnable) canvas.setAttribute('aria-describedby', orbitHelp.id);
    else canvas.removeAttribute('aria-describedby');
    paint(true);
    // The eye moves over to the new place, also while the video is paused.
    sync();
  }

  // The seats from which nothing of the car is seen, of either car.
  const onBareRoad = (from = view) => from === 'onboard' && (seat === 'road' || seat === 'tandemRoad');

  function selectSeat(next) {
    seat = next;
    // Which of the two cars is ridden in is part of where the person is.
    if (view === 'onboard') host?.viewChanged(view, spot, inChaser(), onBareRoad());
    tellFolding();
    faceForward();
    for (const [name, button] of Object.entries(seatButtons)) button.setAttribute('aria-pressed', String(name === seat));
    paint(true);
    // The eye moves over to the seat, also while the video is paused.
    sync();
  }

  function pointOut(next) {
    spot = next;
    for (const [name, button] of Object.entries(spotButtons)) button.setAttribute('aria-pressed', String(name === spot));
  }
  function selectSpot(next) {
    pointOut(next);
    setView(view);
    sync();
  }

  function showTracking() {
    const tracking = walk?.walker.tracking ?? true;
    trackCar.setAttribute('aria-pressed', String(tracking));
    host?.trackingChanged(isWalking() && !tracking);
  }

  function selectHeading(mode) {
    headingMode = mode;
    for (const [name, button] of Object.entries(headingModes)) button.setAttribute('aria-pressed', String(name === mode));
    paint(true);
  }

  function rotate(dx, dy) {
    if (isWalking()) {
      walk?.turn(dx, dy);
      showTracking();
      refresh();
      return;
    }
    if (isFlying()) {
      steerDrone();
      drone.yaw += dx;
      drone.pitch = Math.max(.15, Math.min(1.45, drone.pitch + dy));
      refresh();
      if (frame === undefined) sync();
      return;
    }
    if (isViewing()) {
      // The side that is nearest goes with the finger.
      viewed.turn = Math.atan2(Math.sin(viewed.turn - dx), Math.cos(viewed.turn - dx));
      viewed.rise = Math.max(.03, Math.min(1.3, viewed.rise + dy));
      refresh();
      return;
    }
    if (isSeated()) {
      returning = false;
      look.yaw = Math.max(-2.9, Math.min(2.9, look.yaw + dx));
      look.pitch = Math.max(-.35, Math.min(.75, look.pitch - dy));
      refresh();
      return;
    }
    orbit.yaw += dx;
    orbit.pitch = Math.max(.12, Math.min(1.42, orbit.pitch + dy));
    refresh();
  }

  // Where a garage cannot be drawn, the colors of the video surround the course instead.
  function buildBackdrop() {
    backdrop?.dispose?.();
    // A road at night or a track of earth is laid along the drive itself. Where it cannot be laid, the garage is kept.
    const laid = replayLaidPlaces[backdropChoice.value];
    const place = floor && laid ? laid.lay(course) : null;
    const room = laid ? 'loft' : backdropChoice.value;
    // On the floor of a garage lies the course as it was filmed, or a printed mat in its place. It is kept from room to room.
    const mat = floor && !place && floorChoice?.value === 'track' && Object.hasOwn(replayGarageStyles, room) ? printed ??= createReplayTrackMat(course) : null;
    backdrop = place ?? (floor && (createReplayGarage(course, room, true, (mat ?? floor).covers, matName) ?? createReplayBackdrop(background)));
    if (mat && backdrop.room) backdrop.ground = mat;
    else rollUp();
    if (photoSheet) backdrop?.showOnScreen?.(photoSheet, 'photos');
    displayed = [];
    if (spot === 'display') leaveCar();
    forgetViewed();
    showDisplay();
  }
  function showBackdrop() {
    // Going on to the dirt the car raises dust, and coming off it, smoke again. Either can be chosen over after.
    const dusty = name => Boolean(replayLaidPlaces[name]?.dusty);
    if (rallySmoke && dusty(backdropChoice.value) !== dusty(shownBackdrop)) rallySmoke.checked = dusty(backdropChoice.value);
    shownBackdrop = backdropChoice.value;
    if (!floor) return;
    buildBackdrop();
    paint(true);
  }
  function setBackdrop(name) {
    const known = name === 'video' || Object.hasOwn(replayLaidPlaces, name) || Object.hasOwn(replayGarageStyles, name) ? name : 'loft';
    if (backdropChoice.value === known) return;
    backdropChoice.value = known;
    showBackdrop();
  }

  // What lies on the floor of the garages. The other places have a ground of their own, and keep the choice for later.
  function showFloor() {
    // A garage may stand in for a road that could not be laid. What is there now tells: a garage alone is a room.
    if (floorChoice.value !== 'track') rollUp();
    if (!floor || !backdrop?.room) return;
    buildBackdrop();
    paint(true);
  }
  function setFloor(name) {
    const known = name === 'track' ? name : 'video';
    if (!floorChoice || floorChoice.value === known) return;
    floorChoice.value = known;
    showFloor();
  }
  function rollUp() {
    printed?.dispose();
    printed = undefined;
  }

  const carModel = () => replayCarOf(carType.value, carKit.value, carWing.value);
  // The car as it comes, by which it is measured: another wing on it does not make the car larger or smaller.
  const measuredModel = () => replayCarOf(carType.value, carKit.value);

  function showCarType() {
    folding = null;
    tellFolding();
    if (!sizeChosen) setCarSize(null);
    if (!car) return;
    car.dispose();
    car = createReplayCar(carModel());
    // The colors were fitted to the outline of the previous shape.
    livery = undefined;
    realColor.disabled = !car;
    setUiText(realColorStatus, '');
    paint(true);
    applyLivery();
  }
  function setCarType(name) {
    const known = Object.hasOwn(replayCarTypes, name) && !name.endsWith('Stock') ? name : 'sedan';
    if (carType.value === known) return;
    carType.value = known;
    // Nobody chose to have them folded, so another car has them as its lights want them, and the FD3S as it had them.
    if (!lampsTold) setLifted(known !== 'fd3s' && carLights.checked, false);
    showCarType();
  }
  // With its aero, unless the car is asked for as it left the works.
  function setCarKit(name) {
    const known = name === 'stock' ? name : 'aero';
    if (carKit.value === known) return;
    carKit.value = known;
    showCarType();
  }

  // One that is not known is the car's own. What does not fit a type of car is kept for the next one it fits.
  function setCarWing(name) {
    const known = replayCarWings.includes(name) ? name : 'own';
    if (carWing.value === known) return;
    const before = carModel();
    carWing.value = known;
    if (carModel() !== before) showCarType();
  }

  // Read the colors only once someone asks for them, since that seeks through the source again.
  async function applyLivery() {
    const painted = car;
    if (!painted) return;
    painted.setLivery(realColor.checked && livery?.image ? livery.image : null);
    paint(true);
    if (!realColor.checked) {
      setUiText(realColorStatus, '');
      return;
    }
    if (!livery) {
      const reading = livery = { image: undefined };
      setUiText(realColorStatus, 'replayReadingColor');
      host?.liveryChanged('loading');
      try {
        reading.image = await readLivery?.(carModel()) ?? null;
      } catch (error) {
        if (livery === reading) console.warn('Could not read the car colors:', error);
        reading.image = null;
      }
      if (livery === reading && car === painted) applyLivery();
      return;
    }
    host?.liveryChanged(livery.image === undefined ? 'loading' : livery.image ? 'ready' : 'failed');
    setUiText(realColorStatus, livery.image === undefined ? 'replayReadingColor' : livery.image ? '' : 'replayNoColor');
  }

  // What the garage asks for by name: a place to go to, a seat to take, or the way back.
  function act(name) {
    if(!course) return;
    if (name === 'return') {
      // Done with what there was to do, the person is put back where they were watching from.
      const to = cameFrom;
      cameFrom = null;
      if (to?.seat) climbIn(to.seat);
      else if (to?.shown) viewAgain(to);
      else if (to) act(to.place);
      return;
    }
    // Whoever is sent from a place to something to do there comes back to the place after it.
    const leaving = name === 'bench' || name === 'laptop' || name === 'photos' ? placeNow() : null;
    cameFrom = null;
    if(name==='focusCar') {
      if (isWalking() && walk && !walk.walker.tracking) trackCar.onclick();
      return;
    }
    // Each car has its own round of seats: the rider of the chasing car does not change over to the car ahead.
    if(name==='next') return selectSeat(({onboard:'eyes',eyes:'road',road:'wheel',wheel:'rear',rear:'onboard',
      tandem:'tandemEyes',tandemEyes:'tandemRoad',tandemRoad:'tandemWheel',tandemWheel:'tandemRear',tandemRear:'tandem'})[seat]||'onboard');
    // Out of a seat is down beside the car, not back where the walker stood before getting in.
    if ((name==='back' || name==='walk') && view==='onboard') return climbOut();
    if (name === 'back' && isViewing()) return leaveCar();
    if(name==='back') return isWalking() ? host?.leave() : view === 'drone' ? landDrone() : walkAgain();
    if(name==='ride'||name==='tandem') return climbIn(name==='ride'?'onboard':'tandem');
    if(name==='orbit') return setView('orbit');
    if (name === 'bench') {
      // The pit mat is walked up to, and opens once the person is there.
      if (view === 'onboard') climbOut();
      else if (!isWalking()) walkAgain();
      const mat = roomNow()?.bench;
      cameFrom = leaving;
      return walk && mat ? goTo(mat.x, mat.z, 'bench') : usePlace('bench');
    }
    if (name === 'laptop' || name === 'photos') {
      // The laptop, too, is walked up to before it is read, and so is the wall of photos.
      if (view === 'onboard') climbOut();
      else if (!isWalking()) walkAgain();
      const there = roomNow()?.[name];
      cameFrom = leaving;
      return walk && there ? goTo(there.x, there.z, name) : usePlace(name);
    }
    // Someone on the sofa who is sent to it stays seated.
    if (name === 'sofa' && isOnSofa()) return;
    walkAgain();
    if(name!=='walk') usePlace(name);
  }
  // The smoke of one kind for this drive: white off the tires, or the dust of a rally. Each is worked out once, as
  // thick as the garage shows the drive's, and is the garage's own where that is of the kind.
  function smokeOf(kind) {
    const from = smokeSettings ?? roomSmokeSettings, usual = smoke ?? roomSmoke, dust = kind === 'dust';
    if (usual && Boolean(from?.dust) === dust) return usual;
    return (kindSmoke ??= {})[kind] ??= createReplaySmoke(course, { amount: from?.amount || 1, startAngle: from?.startAngle ?? 14, dust });
  }
  // The kind that the garage shows: dust where that is asked for, and else the one the drive has.
  const smokeKind = () => rallySmoke?.checked || (smokeSettings ?? roomSmokeSettings)?.dust ? 'dust' : 'white';
  const raisesDust = () => Boolean(replayLaidPlaces[backdropChoice.value]?.dusty);
  const smokeOn = usual => usual && smokeOf(smokeKind());
  function prepareModels() {
    if (floor === undefined) {
      floor = createReplayFloor(course, background);
      buildBackdrop();
    }
    if (!car) car = createReplayCar(carModel());
    if (smokeSettings && !smoke) {
      smoke = createReplaySmoke(course, smokeSettings);
    }
    // The garage has smoke whichever effect the video is made with: what it shows is the drive, not the effect.
    // Only what is drawn into a video keeps to the effect's own smoke.
    if (!smoke && roomSmokeSettings && !roomSmoke) roomSmoke = createReplaySmoke(course, roomSmokeSettings);
  }

  panel.ontoggle = () => {
    if (!panel.open) {
      cancelStart();
      // The replay's sound has nothing to show for it once the picture is put away.
      video.pause();
      stopDrawing();
      started=0;
      pointer = undefined;
      return;
    }
    if (!loadCourse || (host && stage.full && course && !host.entering())) return;
    if (course === undefined) course = loadCourse();
    context ??= canvas.getContext('2d');
    const available = Boolean(course && context);
    rotationComparison.hidden = true;
    if (available) prepareModels();
    if (available) setUiText(corrected, 'replayAfterReference');
    canvas.hidden = !available;
    play.disabled = !available;
    carSize.disabled = !available;
    carType.disabled = carKit.disabled = carWing.disabled = realColor.disabled = carLights.disabled = !available || !car;
    if (carPods) carPods.disabled = carLights.disabled;
    backdropChoice.disabled = !available || !floor;
    if (floorChoice) floorChoice.disabled = backdropChoice.disabled;
    for (const button of [...Object.values(views), ...Object.values(seatButtons), ...Object.values(spotButtons), trackCar, ...(getOut ? [getOut] : [])]) {
      button.disabled = !available;
    }
    if (!available) {
      seek.disabled = true;
      setUiText(status, 'replayUnavailable');
      return;
    }
    if (!sizeChosen) setCarSize(null);
    fitCanvas();
    sync();
    applyLivery();
  };

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitCanvas).observe(canvas);

  for (const [name, button] of Object.entries(views)) button.onclick = () => setView(name);
  for (const [name, button] of Object.entries(seatButtons)) button.onclick = () => selectSeat(name);
  if (chaseCar) chaseCar.onchange = () => paint(true);
  if (rallySmoke) rallySmoke.onchange = () => paint(true);
  if (getOut) getOut.onclick = climbOut;
  for (const [name, button] of Object.entries(spotButtons)) button.onclick = () => {
    if (view !== 'watch') view = 'watch';
    selectSpot(name);
  };
  trackCar.onclick = () => {
    if (!walk) return;
    walk.walker.tracking = !walk.walker.tracking;
    // Face the car at once, even while the video is paused.
    if (walk.walker.tracking) walk.step(1, [0, 0], driveTime());
    showTracking();
    paint(true);
  };
  for (const [name, button] of Object.entries(headingModes)) button.onclick = () => selectHeading(name);
  play.onclick = async () => {
    if (!course || !context) return;
    if (starting) {
      video.pause();
      cancelStart();
      sync();
      return;
    }
    if (status.dataset.message === 'replayPlayFailed') paint(true);
    if (!video.paused && !video.ended) {
      video.pause();
      sync();
      return;
    }
    const media = video;
    const rewind = media.ended || (media.duration > 0 && media.currentTime >= media.duration);
    let release, done, timer;
    const request = starting = {
      cancel() {
        if (timer !== undefined) clearTimeout(timer);
        if (done) media.removeEventListener('seeked', done);
        done?.();
        release?.();
      },
    };
    try {
      stopDrawing();
      if (rewind) {
        // Nothing is heard of the jump back to the start.
        const muted = media.muted;
        media.muted = true;
        release = () => { media.muted = muted; };
        media.currentTime = 0;
      }
      // Keep play() in the original tap for iOS, but wait for both playback
      // and seek completion before opening the audio path and drawing.
      const ready = media.play();
      if (media.seeking) {
        const sought = new Promise((resolve,reject) => {
          done = resolve;
          media.addEventListener('seeked', done, {once:true});
          timer = setTimeout(() => media.seeking ? reject(new Error('Replay seek timed out')) : resolve(), 5000);
        });
        await Promise.all([ready,sought]);
      } else await ready;
    } catch {
      if (starting === request && panel.open) {
        media.pause();
        status.dataset.message = 'replayPlayFailed';
        setUiText(status, 'replayPlayFailed');
      }
    } finally {
      if (starting === request) {
        cancelStart();
        sync();
      }
    }
  };
  seek.oninput = () => {
    if (!course || !Number.isFinite(video.duration)) return;
    video.currentTime = Number(seek.value);
    sync();
  };
  function updateCarSize() {
    bindUiText(carSizeValue, () => {
      const label = sizeChosen ? `${carSize.value}%` : uiText('replayAutoCarSize', carSize.value);
      carSizeValue.textContent = label;
      carSize.setAttribute('aria-valuetext', label);
    });
    paint(true);
  }
  carSize.oninput = () => {
    sizeChosen = true;
    updateCarSize();
  };
  function carScaleFor(drive) {
    return sizeChosen ? Number(carSize.value) / 100 : drive?.carScaleOf?.(measuredModel()) ?? drive?.carScale ?? 1;
  }
  // Without a size the user chose, follow the one measured in the video.
  function setCarSize(percent) {
    sizeChosen = percent >= 50 && percent <= 150;
    carSize.value = String(sizeChosen ? percent : Math.round(carScaleFor(course) * 100));
    updateCarSize();
  }
  setCarSize(null);
  function setRealColor(chosen) {
    realColor.checked = chosen;
    applyLivery();
  }
  const isTurnable = () => isSeated() || isViewing() || isWalking() || isFlying() || (view === 'orbit' && orbit);
  canvas.onpointerdown = event => {
    if (event.button !== 0) return;
    destination=null;
    if (isOnPrompt(event)) {
      event.preventDefault();
      prompt.run();
      return;
    }
    if (!isTurnable()) return;
    if (usesStick() && !stick && !(isOnSofa() && shownAt(event))) {
      const { x, y, width, height } = touchAt(event);
      // One thumb walks from the lower left while the other looks around.
      if (x < width * (isWalking() ? .47 : .42) && y > height * (isWalking() ? .33 : .4)) {
        // Pushing off is how to get up from the sofa.
        if (isOnSofa()) walkAgain();
        stick = { start:touchAt(event), id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
        canvas.setPointerCapture(event.pointerId);
        paint(true);
        return;
      }
    }
    if (pointer) return;
    returning = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, from: [event.clientX, event.clientY], at: performance.now(), moved: false };
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (stick?.id === event.pointerId) {
      const [alongX, alongY] = movedBy(event, stick);
      const dx = alongX / 34, dy = alongY / 34, size = Math.max(1, Math.hypot(dx, dy));
      stick.dx = dx / size;
      stick.dy = dy / size;
      if (frame === undefined) sync();
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    // A finger that only taps the car must not turn the drone away from it.
    if (!pointer.moved && Math.hypot(event.clientX - pointer.from[0], event.clientY - pointer.from[1]) < 7) return;
    const [dx, dy] = movedBy(event, pointer);
    pointer = { ...pointer, x: event.clientX, y: event.clientY, moved: true };
    // Every view turns the way the finger goes, as in a game.
    rotate(dx * .012, dy * .012);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = event => {
    if (stick?.id === event.pointerId) {
      const tapped=event.type==='pointerup' && Math.hypot(...movedBy(event,stick))<7;
      stick = undefined;
      if(tapped) floorTap(event);
      paint(true);
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    const tapped = event.type === 'pointerup' && !pointer.moved && performance.now() - pointer.at < 450;
    pointer = undefined;
    if(tapped && isWalking()) floorTap(event);
    else if (tapped && isViewing()) {
      const part = shownAt(event, 'part')?.part;
      if (part) refitShown(part);
      else leaveCar();
    }
    else if (tapped && isOnSofa() && shownAt(event)) viewCar(shownAt(event).shown);
    if (tapped && isFlying()) tapDrone(event);
    releaseLook();
  };
  canvas.onkeydown = event => {
    const key = event.key.toLowerCase();
    if ((key === 'enter' || key === 'e') && !event.metaKey && !event.ctrlKey) {
      const action = actionNow();
      if (action) {
        event.preventDefault();
        action.run();
      }
      return;
    }
    if (!isTurnable()) return;
    if (isWalking()) {
      if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key) || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      keys.add(key);
      sync();
      return;
    }
    const arrows = { ArrowLeft: [-.14, 0], ArrowRight: [.14, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] };
    if (!arrows[event.key]) return;
    event.preventDefault();
    rotate(...arrows[event.key]);
  };
  canvas.onkeyup = event => {
    keys.delete(event.key.toLowerCase());
    if (event.key.startsWith('Arrow') && !pointer) releaseLook();
  };
  canvas.onblur = () => {
    keys.clear();
    if (!pointer) releaseLook();
  };

  // Without a palette it has the color read from the drive, or a plain gray before a drive is read. `plain` leaves the
  // filmed car's picture off. A car of one's `own` is drawn as it stands on its stand, with its headlamps `folded` away.
  // Answers whether there was anything to draw it with.
  function previewCar(surface, palette, turn = 0, size = 1, plain = false, picture = null, own = null, folded = Boolean(own)) {
    if (!car && !own) car = createReplayCar(carModel());
    if (!car && !own && !course) return false;
    const drawn = own ?? car;
    const ctx = surface.getContext('2d');
    ctx.clearRect(0,0,surface.width,surface.height);
    const yaw = 2.19, pitch = .3, focal = surface.width * 1.38;
    const camera = aimedReplayCamera(null,-Math.cos(yaw)*2.02,.78,-Math.sin(yaw)*2.02,yaw,pitch,0,focal);
    // The mat lies square to the camera. It is laid in strips, each nearly flat on the screen.
    if (globalThis.document?.createElement && ctx.setTransform) {
      if (!pitMat) {
        pitMat = document.createElement('canvas');
        Object.assign(pitMat, { width: 1056, height: 700 });
        const pen = pitMat.getContext('2d');
        pen.scale(2, 2);
        paintReplayPitMat(pen, 528, 350, matName);
      }
      const wide = .72, deep = .48, strips = 40, sh = pitMat.height / strips;
      const at = (u, v) => {
        const [x, y, z] = camera.camera(-u * Math.sin(yaw) + v * Math.cos(yaw), 0, u * Math.cos(yaw) + v * Math.sin(yaw));
        return [surface.width / 2 + focal * x / z, surface.height / 2 - focal * y / z];
      };
      for (let i = 0; i < strips; i++) {
        const far = deep - 2 * deep * i / strips, near = deep - 2 * deep * (i + 1) / strips;
        const [cx, cy] = at(0, far), [rx, ry] = at(wide, far), [nx, ny] = at(0, near);
        const a = (rx - cx) / (pitMat.width / 2), b = (ry - cy) / (pitMat.width / 2), c = (nx - cx) / sh, d = (ny - cy) / sh;
        ctx.setTransform(a, b, c, d, cx - a * pitMat.width / 2, cy - b * pitMat.width / 2);
        ctx.drawImage(pitMat, 0, i * sh, pitMat.width, sh, 0, 0, pitMat.width, sh + .6);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    const color = palette ?? course?.paint ?? replayUnreadPaint;
    const cos = Math.cos(turn) * size, sin = Math.sin(turn) * size;
    // The picture of a filmed car is put on for this drawing alone. The garage's car goes on as it was.
    const worn = drawn?.livery;
    if (picture) drawn?.setLivery(picture);
    const shown = drawn?.paint(ctx, ([x, y, z]) => camera.camera(x * cos - z * sin, y * size, x * sin + z * cos), {
      focal, near:.03, reach:10, heading:turn, paint:color[4], steer:-.18, distance:0,
      open:false, hidden:false, roll:0, pitch:0, smoke:[], light:[1,1,1], lit:carLights.checked, racing:color.racing, plain:plain && !picture, raised: folded ? Number(standsUp(color, drawn?.model)) : foldingNow().raised,
    });
    if (picture) drawn?.setLivery(worn);
    if (!shown) {
      drawDriveReplay(ctx,{ ...course,points:[{t:0,x:0,z:0,heading:turn}],paint:color },0,'placed',{
        orbit:{eye:[camera.eyeX,camera.eyeHeight,camera.eyeZ],yaw,pitch,tilt:0,lens:1.38},
        floor:{paint:()=>true}
      });
    }
    return true;
  }

  return {
    get duration() { return course?.duration ?? 0; },
    // The smoke the garage shows now, for a movie to start with the same: 'white' or 'dust'.
    get smokeKind() { return smokeKind(); },
    async prepareShift(selection, filmed = true) {
      course = loadCourse();
      if (!course) return false;
      prepareModels();
      if (!car || !course.duration) return false;
      // The direct effect has its own defaults. Leave garage paint and size untouched.
      const model = carModel();
      const scale = fitShiftScale(course, selection, measuredModel()) * .95;
      // The filmed car's picture is read only where it is shown: reading it seeks through the video again.
      if (filmed) car.setLivery(await readLivery(model));
      // One take from the camera that filmed it, in the video's own surroundings, so that the place never changes.
      return { scale, tour: true, surroundings: 'video' };
    },
    shiftTime(index, count, footage) { return replayShiftShotTime(course, index, count, footage); },
    shiftShot(time, count, footage) { return replayShiftShot(course, time, count, footage); },
    drawShiftTo(target, time, original, options = {}) {
      // `footage: false` leaves the original video out: the whole movie is 3D, in the garage.
      const solid = options.footage === false;
      if (!course || (!original && !solid)) return null;
      const { width, height } = target.canvas;
      const shift = solid ? replaySolidAt(course, time) : replayShiftAt(course, time);
      const pose = replayPoseAt(course, time);
      const scale = options.scale ?? Number(carSize.value) / 100;
      // White smoke unless the dust of a rally is asked for.
      const puffs = options.compare || options.smoke === false ? null : smokeOf(options.smoke === 'dust' ? 'dust' : 'white');
      // One camera for each shot. "tour" is the drone's one take.
      const count = options.cameras?.length || 3, index = replayShiftShot(course, time, count, !solid);
      const shot = options.tour ? 'tour' : options.cameras?.[index];
      if (options.compare) Object.assign(shift, { mix: .5, lift: 0, orbit: 0 });
      else if (shot === 'tour') {
        // As the only camera between the footage it leaves the circling lens and comes back. Otherwise it is cut to.
        const part = options.tour || (count === 1 && !solid) ? null
          : { ...replayShiftShotSpan(course, index, count, !solid), solid };
        const key = part ? `${part.start} ${part.span} ${solid}` : '';
        shift.plan = (tours ??= {})[key] ??= planShiftTour(course, driveSlides(course), part);
        shift.tour = replayTourAt(shift.plan, time);
      }
      // `place` has the 3D leave the floor that was filmed for the place chosen around the garage's drive, and come back to
      // it. From its first sign to its last, a moment the car was lost shows no footage: that would tear the place away.
      const place = options.place && !solid && !options.compare && backdrop && backdropChoice.value !== 'video' ? replayPlaceAt(course, time) : 0;
      if (pose.gap && !solid && !place) shift.mix = 0;
      if (shift.mix && shot === 'analysis' && !options.compare && typeof paintAnalysisFrame === 'function') {
        // The screen of the analysis as a camera of its own: the numbers of the drive with two views of it.
        if (filmData?.course !== course) {
          const data = analyzeDrive(course), laps = findDriveLaps(data);
          filmData = { course, state: { data, laps, overlay: overlayDriveLaps(data, laps) }, kept: {} };
        }
        paintAnalysisFrame(target, width, height, filmData.state, Math.max(0, Math.min(course.duration, time)), filmData.kept,
          (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }),
          { drone: (pen, at) => this.drawDroneTo(pen, at, scale), seat: (pen, at) => this.drawSeatTo(pen, at, scale) },
          globalThis.uiText ?? (key => key));
      } else if (shift.mix) {
        const between = options.glide && !options.compare && !options.tour ? replayGlideAt(course, time, count, !solid) : null;
        const room = between && roomNow();
        // Where the lens of one of the cameras is at `moment`, and the view it draws the car as. The broadcast stays with
        // the camera it has where the flight leaves it or reaches it, so that no cut of its own falls into the flight.
        const eyeOf = (at, moment) => {
          const name = options.cameras?.[at], size = Math.max(width, height * 1.1);
          let lens, view = 'placed';
          if (Object.hasOwn(replayShiftSeats, name)) view = name;
          else if (name === 'monitor' || name === 'sofa') {
            const set = name === 'sofa' ? replaySofaAt(course, moment, room, { yaw: 0, pitch: 0 })
              : replayBroadcastAt(course, shots ??= planReplayShots(course), moment, room, at === between.from ? between.start : between.end);
            if (!set.view) return { ...set, view };
            view = set.view;
          } else {
            const circling = { ...(solid ? replaySolidAt(course, moment) : replayShiftAt(course, moment)), lift: 1 };
            if (name === 'tour') {
              // The drone's take ends with its shot, and the lens waits there.
              const part = { ...replayShiftShotSpan(course, at, count, !solid), solid };
              const plan = (tours ??= {})[`${part.start} ${part.span} ${solid}`] ??= planShiftTour(course, driveSlides(course), part);
              circling.tour = replayTourAt(plan, Math.max(part.start, Math.min(part.start + part.span - 1e-6, moment)));
            }
            lens = replayShiftCamera(course, moment, width, height, circling, scale);
          }
          lens ??= replayCameraAt(course, moment, view, null, scale, { yaw: 0, pitch: 0 }, width, height, car?.cabinRise);
          return { view, eye: [lens.eyeX, lens.eyeHeight, lens.eyeZ], yaw: lens.yaw, pitch: lens.pitch, tilt: lens.tilt, lens: lens.focal / size };
        };
        const endsAt = moment => [eyeOf(between.from, moment), eyeOf(between.to, moment)];
        // The screen of the analysis is no place a lens could fly to or from: it is cut to as ever.
        const flying = between && [between.from, between.to].every(at => options.cameras?.[at] !== 'analysis');
        const mounted = !flying && !options.compare && Object.hasOwn(replayShiftSeats, shot);
        let placed, dress;
        if (flying) {
          // Which way round the lens goes is settled where it would have cut, and followed from there to this moment, so
          // that a picture is the same whether the movie was played up to it or not.
          const ends = endsAt(time), way = replayGlideMoments(course, between.middle, time).reduce((kept, moment) =>
            replayGlideTurns(...endsAt(moment), replayPoseAt(course, moment), kept), null);
          placed = mixReplayEyes(...ends, between.weight, pose, replayGlideTurns(...ends, pose, way));
          dress = replayGlideDress(ends, placed, between.weight, scale);
        } else if (mounted) {
          placed = { view: shot };
        } else if (!options.compare && shot === 'monitor') {
          placed = replayBroadcastAt(course, shots ??= planReplayShots(course), time, roomNow());
        } else if (!options.compare && shot === 'sofa') {
          placed = replaySofaAt(course, time, roomNow(), { yaw: 0, pitch: 0 });
        }
        const filmed = !solid && (!placed || options.surroundings === 'video') && background?.p
          ? (shiftBackdrop ??= createReplayBackdrop(background)) : null;
        const paint = options.compare ? shiftComparePaint : 'paint' in options ? options.paint : bodyPaint;
        // `there` draws the chosen place, where the car is as it is in a video that is 3D alone.
        const draw = (pen, view, eye, there = place === 1) => drawDriveReplay(pen, paint ? { ...course, paint } : course, time, view, {
          shift: placed ? null : shift, orbit: placed, floor: ((there || !filmed && (placed || solid)) ? backdrop?.ground : null) ?? floor, car, carScale: scale,
          look: mounted ? { yaw: 0, pitch: 0 } : null,
          // The lamps as they are set in the garage, in a video that is 3D alone. Where the footage leads into the
          // 3D they stay off: the car that was filmed had none, and would seem another car as it changes. In a chosen place
          // they shine, and so come up with it, when the change of the cars is long over.
          smoke: shift.mix === 1 ? there && puffs && raisesDust() ? smokeOf('dust') : puffs : null, lights: carLights.checked && (solid || there) && !options.compare, flown: true,
          // Lamps that fold away are part of the shape that was chosen, as its wing is, and stand as they were left throughout.
          raised: !options.compare && isRaised() ? 1 : 0,
          meter: true,
          // Laid over the footage, the car must not look like the car under it: its own color, without the filmed picture.
          plain: Boolean(options.compare || options.plain),
          dimmed: solid || there || options.compare || options.plain ? null : replayShiftDimmed(car?.filmed, shift.lift),
          // Between the footage the car keeps the gloss it has there, under the lamps of a room.
          air: filmed && !there && !options.compare ? replayFilmedAir : null,
          backdrop: there ? backdrop : filmed ?? (placed || solid ? backdrop : null),
          ...eye,
        });
        // A second picture of this moment. It covers the whole sheet, so nothing of the last one is left to wipe off.
        const second = () => {
          glideSheet ??= document.createElement('canvas');
          if (glideSheet.width !== width || glideSheet.height !== height) Object.assign(glideSheet, { width, height });
          return glideSheet.getContext('2d');
        };
        if (!dress) {
          const view = placed ? placed.view ?? 'placed' : 'shift';
          draw(target, view);
          if (place > 0 && place < 1) {
            // Both pictures have the car at the same spot, so that it stays whole while the place around it changes.
            const pen = second(), [x, y, z] = replayShiftCamera(course, time, width, height, shift, scale).camera(pose.x, 0, pose.z);
            const focal = groundFocalLength(width, height);
            draw(pen, view, null, true);
            spreadReplayPlace(pen, width / 2 + x * focal / z, height / 2 - y * focal / z, place);
            target.drawImage(glideSheet, 0, 0);
          }
        } else {
          draw(target, dress.view, { eye: placed });
          if (dress.over) {
            // The car as the camera ahead shows it, from the same eye, comes over the car as the one behind showed it.
            draw(second(), dress.over, { eye: placed });
            target.save();
            target.globalAlpha = dress.share;
            target.drawImage(glideSheet, 0, 0);
            target.restore();
          }
        }
      }
      if (shift.mix < 1) {
        target.save();
        target.globalAlpha = 1 - shift.mix;
        target.drawImage(original, 0, 0, width, height);
        target.restore();
        if (car && puffs) paintShiftSmoke(target, course, car, puffs, time, scale);
      }
      // Crop the already-composited image so both outlines magnify identically.
      if (options.compare && !pose.gap) {
        const camera = replaySourceCamera(course, width, height);
        const [x,y,z] = camera(pose.x, 0, pose.z);
        const focal = groundFocalLength(width, height);
        const zoom = Math.min(3, Math.max(1, .52 * Math.min(width,height) * z / focal));
        const w = width/zoom, h = height/zoom;
        const left = Math.max(0, Math.min(width-w, (width-w)/2 + x*focal/z));
        const top = Math.max(0, Math.min(height-h, (height-h)/2 - y*focal/z));
        if (zoom > 1) target.drawImage(target.canvas, left, top, w, h, 0, 0, width, height);
      }
      return { gap: pose.gap && !place };
    },
    // Called when the picture starts or stops filling the screen, or is turned on its side there.
    fit(shown) {
      stage = shown;
      fitCanvas();
    },
    setCourse(load, sourceBackground, smokeEffect = null, loadLivery = null, roomSmokeEffect = null) {
      cancelStart();
      stopDrawing();
      started = 0;
      folding = null;
      floor?.dispose();
      rollUp();
      car?.dispose();
      backdrop?.dispose?.();
      forgetViewed();
      displayAsked++;
      displayed = [];
      // A canvas of no size gives its memory back at once.
      if (glideSheet) glideSheet.width = glideSheet.height = 0;
      glideSheet = undefined;
      floor = backdrop = car = smoke = roomSmoke = kindSmoke = undefined;
      smokeSettings = smokeEffect;
      roomSmokeSettings = roomSmokeEffect;
      readLivery = loadLivery;
      livery = undefined;
      setUiText(realColorStatus, '');
      shiftBackdrop = undefined;
      background = sourceBackground;
      loadCourse = load;
      course = orbit = renderedAt = waitingFeed = shots = cinema = tours = walk = drone = standing = prompt = glide = shownPlace = shownEye = undefined;
      cameFrom = null;
      if (!sizeChosen) setCarSize(null);
      panel.open = false;
      status.dataset.message = '';
      setUiText(status, '');
      rotationComparison.hidden = true;
      selectHeading('points');
      selectSeat('onboard');
      // Every visit starts on the sofa, watching the car on the mat.
      selectSpot('sofa');
      showTracking();
      setView('watch');
    },
    setCarSize,
    // The photos of the kept drives, as addresses of pictures, for the frames on the garage's wall.
    async setPhotos(addresses) {
      const asked = photosAsked = addresses;
      // Bare frames are what the wall starts with.
      if (!addresses.length && !photoSheet) return;
      const pictures = await Promise.all(addresses.map(savedPhotoAddress).map(address => address && new Promise(resolve => {
        const picture = new Image();
        picture.onload = () => resolve(picture);
        picture.onerror = () => resolve(null);
        picture.src = address;
      })));
      if (asked !== photosAsked) return;
      photoSheet ??= Object.assign(document.createElement('canvas'), { width: 1000, height: 280 });
      paintGaragePhotos(photoSheet.getContext('2d'), pictures);
      backdrop?.showOnScreen?.(photoSheet, 'photos');
      if (course) paint(true);
    },
    attach(garage) {
      host = garage;
    },
    // The kept cars changed: the stand follows at once.
    showDisplay,
    // Settled once the kept cars stand on their stand, which a movie waits for: it may be the first to need the room.
    displayReady() {
      if (course) prepareModels();
      return displayReady;
    },
    act,
    // Watches from one place, by its name on the garage's map, where nobody is there to go to it: 'walk' is on foot where one
    // gets up from the sofa, with the eyes on the car. It is a cut, without a way there, and the drone is in the air already.
    settle(place) {
      if (!course) return;
      cameFrom = null;
      walk = glide = shownPlace = shownEye = undefined;
      // Nothing of the picture from the place before stays under the first one from here.
      ghostFresh = false;
      if (place === 'drone') {
        drone = { ...launchDrone(replayPoseAt(course, driveTime()).heading - .7), rise: 1 };
        pointOut('walk');
        return setView('drone');
      }
      pointOut(place === 'monitor' ? 'broadcast' : place);
      setView('watch');
    },
    // When the film of the drive is cut, in seconds of it, as the garage stands now.
    filmCuts() {
      if (!course) return [];
      prepareModels();
      return cinemaNow(roomNow()).slice(1).map(({ start }) => start);
    },
    // The drive as it is shown, for whoever reads its numbers.
    get course() { return course; },
    // The view from the driver's seat at a moment of the drive, drawn small for the laptop's screen.
    drawSeatTo(target, time, scale = Number(carSize.value) / 100) {
      if (!course || !car) return false;
      // Without the car around it: on a screen this small the cabin would hide most of the way ahead.
      drawDriveReplay(target, bodyPaint ? { ...course, paint: bodyPaint } : course, time, 'road', {
        floor: backdrop?.ground ?? floor, backdrop, car, smoke: smokeOn(smoke ?? roomSmoke), carScale: scale, lights: carLights.checked, raised: isRaised() ? 1 : 0,
        look: { yaw: 0, pitch: 0 }, meter: false, loadMeter: true,
      });
      return true;
    },
    // The drive seen from the drone at a moment of it: from above and to one side, where the line and the slide read
    // best. It hangs where the drone of a movie hangs.
    drawDroneTo(target, time, scale = Number(carSize.value) / 100) {
      if (!course || !car) return false;
      const placed = replayDroneAt(course, time, roomNow(), { yaw: -.85, pitch: 1.06, distance: 5.4, chase: 0 });
      drawDriveReplay(target, bodyPaint ? { ...course, paint: bodyPaint } : course, time, 'placed', {
        floor: backdrop?.ground ?? floor, backdrop, car, smoke: smokeOn(smoke ?? roomSmoke), carScale: scale, lights: carLights.checked, raised: isRaised() ? 1 : 0,
        chased: isChased(), parked: parkedNow(), orbit: placed, look: null, meter: false, flown: true,
      });
      return true;
    },
    // The whole drive in the place that was chosen around it, for its photo, with the car at its widest slide. Answers how
    // a point of the floor falls on the picture. Over the floor of the video there is nothing that the video does not
    // show better.
    drawPlaceTo(target) {
      if (!course?.points.length || !car || !backdrop || backdropChoice.value === 'video') return null;
      const { width, height } = target.canvas, whole = replayWholeAt(course, roomNow(), height / width), focal = width * whole.lens;
      const widest = course.points.reduce((most, point) => Math.abs(point.drift ?? 0) > Math.abs(most.drift ?? 0) ? point : most);
      drawDriveReplay(target, bodyPaint ? { ...course, paint: bodyPaint } : course, widest.t, 'placed', {
        floor: backdrop.ground ?? floor, backdrop, car, carScale: Number(carSize.value) / 100, lights: carLights.checked, raised: isRaised() ? 1 : 0,
        parked: roomNow().park ?? null, orbit: whole, look: null, meter: false, flown: true,
      });
      const { camera } = aimedReplayCamera(null, ...whole.eye, whole.yaw, whole.pitch, 0, focal);
      return point => {
        const [across, up, deep] = camera(point.x, 0, point.z);
        return deep > .1 ? [width / 2 + across * focal / deep, height / 2 - up * focal / deep] : null;
      };
    },
    setPaint(palette) {
      bodyPaint = palette;
      tellFolding();
      paint(true);
    },
    // The car on its pit mat. `turn` is how far it has come round, and `size` its size beside the mat.
    // The car as the 3D effect lays it over the frame it was chosen in, before any drive is read: where the car was
    // found, through the lens of the tilt, at the slider's share of the fitted size. Clear around the car.
    previewShiftCar(surface, selection, projection, sourceWidth, sourceHeight, share = 1) {
      const seen = projection ? selection?.groundRectangle : selection?.detectedRectangle;
      if (!seen || !(seen.length > 0) || !Number.isFinite(seen.heading)) return false;
      if (!car) car = createReplayCar(carModel());
      const ctx = surface.getContext('2d');
      const { width, height } = surface;
      ctx.clearRect(0, 0, width, height);
      const { shape, time = 0 } = selection, heading = seen.heading;
      const still = {
        points: [{ t: time, x: 0, z: 0, heading }], origin: { x: seen.x, y: seen.y }, carLength: seen.length, projection,
        sourceWidth, sourceHeight, carScale: 1, breadth: Math.max(.29, Math.min(.68, shape.breadth / shape.length || .46)),
      };
      let camera;
      try {
        camera = replaySourceCamera(still, width, height);
      } catch {
        return false;
      }
      const scale = fitShiftScale(still, selection, measuredModel()) * .95 * share;
      const wide = replayBreadthScale(still), cos = Math.cos(heading), sin = Math.sin(heading);
      return Boolean(car.paint(ctx, ([along, up, across]) =>
        camera((cos * along - sin * across * wide) * scale, up * scale, (sin * along + cos * across * wide) * scale), {
        focal: groundFocalLength(width, height), near: .12, reach: 34, heading, paint: shiftComparePaint[2], steer: 0,
        distance: 0, open: false, hidden: false, roll: 0, pitch: 0, smoke: [], light: [1, 1, 1], lit: false, plain: true,
      }));
    },
    previewCar,
    // The model of the car as it is chosen now, with its kit and wing.
    get shownModel() { return carModel(); },
    setCarType,
    setCarKit,
    setCarWing,
    showCarType,
    setRealColor,
    // Whether the car has the colors it was filmed in, where it is to wear them.
    get dressed() { return !realColor.checked || livery?.image !== undefined; },
    setBackdrop,
    setFloor,
    showFloor,
    // The mat on the garage's floor and under the car in the pit. The places outdoors have none.
    setPitMat(name) {
      const known = Object.hasOwn(replayPitMats, name) ? name : 'echo';
      if (matName === known) return;
      matName = known;
      pitMat = null;
      if (!floor || !backdrop?.showMat) return;
      backdrop.showMat(known);
      paint(true);
    },
    showBackdrop,
    setDroneReadings(shown) {
      droneReadings = shown;
      paint(true);
    },
    setLights(chosen) {
      carLights.checked = chosen;
      if (!carModel().pods) folding = null;
      tellFolding();
      paint(true);
    },
    // The headlamps of a car that folds them away: as they were left, turned from outside, or by the driver at the switch.
    setPods(up, told) {
      setLifted(up, told);
      paint(true);
    },
    get lampsTold() { return lampsTold; },
    foldLamps,
    wearLamps,
    keepLamps,
    switchLights,
    standsUp,
    // Headlamps that are switched on come up. Switched off they stay as they are. In a car without any it is remembered for the
    // next one that has them.
    liftForLights() {
      touched++;
      if (!carModel().pods) rememberLight();
      else if (carLights.checked && !lifted) return foldLamps(true);
      else {
        lampsTold = true;
        beforeUp = null;
      }
      paint(true);
    },
    carScaleFor,
    isCarSizeChosen: () => sizeChosen,
    sync,
  };
}
