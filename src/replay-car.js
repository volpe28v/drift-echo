const replayCarBeltline = .205;
// The kinds of stuff on a car, as scripts/car-mesh.mjs packs them into the meshes.
// `amber` is an indicator, `reflector` red that never shines by itself, and `bare` paint without the drawing of the panels
// on it: a wing or a raised lid would show the lines of what lies under it.
const replayCarStuff = { paint: 0, trim: 1, glass: 2, plate: 3, headlight: 4, taillight: 5, tire: 6, rim: 7, amber: 8, reflector: 9, bare: 10, dark: 11, gear: 12 };
// The sun stays fixed in the course so highlights travel across the body as the car turns.
const replaySun = [.42, .80, .43];

// The body rolls and pitches on its wheels about a point this high over the ground, in car lengths.
const replayLeanPivot = .05;

// The turn of a body that rolls and pitches, as the nine numbers of a matrix, column after column. Places are told in
// car lengths along, up and across.
function replayLeanMatrix(roll = 0, pitch = 0) {
  const rollCos = Math.cos(roll), rollSin = Math.sin(roll), pitchCos = Math.cos(pitch), pitchSin = Math.sin(pitch);
  return [pitchCos, rollCos * pitchSin, -rollSin * pitchSin, -pitchSin, rollCos * pitchCos, -rollSin * pitchCos, 0, rollSin, rollCos];
}

// A place in a car carried with its body as the body leans: the same turn about the same point as the body itself is
// drawn with, so that what is drawn apart from it, as the cabin is, stays one with it.
function replayLeaned([along, up, across], roll = 0, pitch = 0) {
  const m = replayLeanMatrix(roll, pitch), high = up - replayLeanPivot;
  return [m[0] * along + m[3] * high + m[6] * across, m[1] * along + m[4] * high + m[7] * across + replayLeanPivot,
    m[2] * along + m[5] * high + m[8] * across];
}

const replayCarVertexShader = `
  attribute vec3 position;
  attribute vec3 normal;
  attribute float material;
  uniform vec4 projection;
  uniform vec3 origin;
  uniform mat3 axes;
  uniform float positionScale;
  uniform vec3 center;
  uniform float mirror;
  uniform vec2 steer;
  uniform vec2 spin;
  uniform vec2 camber;
  uniform mat3 lean;
  varying vec3 at;
  varying vec3 facing;
  varying float kind;
  varying vec3 panel;
  varying vec3 outward;
  vec3 place(vec3 p) {
    p.z *= mirror;
    p = vec3(spin.x * p.x + spin.y * p.y, spin.x * p.y - spin.y * p.x, p.z);
    // The top of a wheel leans in toward the car.
    p = vec3(p.x, camber.x * p.y + camber.y * mirror * p.z, camber.x * p.z - camber.y * mirror * p.y);
    return vec3(steer.x * p.x - steer.y * p.z, p.y, steer.y * p.x + steer.x * p.z);
  }
  // Over zero for lamps that come up out of the bonnet: made for the right side, they have the colors of the side they are on.
  uniform float podded;
  void main() {
    const vec3 pivot = vec3(0., ${replayLeanPivot.toFixed(3)}, 0.);
    at = lean * (place(position / positionScale) + center - pivot) + pivot;
    facing = lean * place(normal);
    kind = material;
    vec3 side = vec3(1., 1., podded > .5 ? mirror : 1.);
    panel = position / positionScale * side;
    outward = normal * side;
    vec3 camera = origin + axes * at;
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

const replayCarFragmentShader = `
  precision highp float;
  uniform vec3 paint;
  uniform vec3 eye;
  uniform vec3 sun;
  uniform float ceiling;
  uniform sampler2D livery;
  uniform float liveried;
  uniform vec3 liveryReach;
  uniform vec2 liverySplit;
  // A racing livery in place of the filmed one, and the color of the rims that goes with it.
  uniform float racing;
  uniform vec3 wheels;
  // Whether the wing is being drawn, apart from the body.
  uniform float winged;
  // The wing: a place on the side that has its color alone, and how far out the plates at its ends stand.
  uniform vec3 plates;
  uniform sampler2D details;
  uniform float detailed;
  // How far down its sheet the drawing of the ends begins.
  uniform float detailEnds;
  uniform vec3 light;
  uniform float lit;
  uniform vec2 dimmed;
  uniform float glitter;
  uniform float depth;
  uniform vec3 headlamp;
  uniform float lensed;
  // While the lamps of the bonnet are up, over one for those lamps themselves, and over two where the photos the car wears had them up: the edges of the lid that has left it, each as a line on the car seen from above.
  uniform float raised;
  uniform vec3 lid[5];
  // How they turn from where they lie folded to where they stood in the photos, and how far they go with it.
  uniform vec4 stood;
  uniform vec3 taillamp;
  // How far apart the two bulbs of a tail lamp are, halved, and how large.
  uniform vec2 bulbs;
  // How dark the glass is that the headlights and the tail lamps lie behind, until they are lit.
  uniform vec2 smoked;
  // How far out the rim and the tire go, and from where on the rim is bright.
  uniform vec3 hoop;
  uniform vec2 turn;
  uniform vec2 spot;
  uniform vec3 airSky;
  uniform vec3 airHorizon;
  uniform vec3 airGround;
  uniform vec3 airLamps;
  uniform vec3 airRows;
  varying vec3 at;
  varying vec3 facing;
  varying float kind;
  varying vec3 panel;
  varying vec3 outward;
  ${replayStuffNames(replayCarStuff)}
  bool is(float stuff) { return abs(kind - stuff) < .5; }
  // Whether this is the skin of the bonnet where a lid has come up out of it. What is left there is a dark hole.
  bool uncovered() {
    if (raised < .5 || raised > 1.5 || !(is(STUFF_PAINT) || is(STUFF_DARK)) || outward.y < .3) return false;
    for (int i = 0; i < 5; i++) if (dot(lid[i], vec3(panel.x, abs(panel.z), 1.)) < 0.) return false;
    return true;
  }
  // A part of the picture of a racing livery: how far down it begins, and how tall it is.
  vec4 racingAt(float along, float down, vec2 part) {
    const float tall = ${replayRacingSheet.height.toFixed(1)};
    return texture2D(livery, vec2(along, (part.x + clamp(down * part.y, .5, part.y - .5)) / tall));
  }
  vec4 racingOver() {
    return racingAt(panel.x / liveryReach.x + .5, panel.z / liveryReach.y + .5, vec2(${replayRacingSheet.over.map(value => value.toFixed(1))}));
  }
  // What the photos have on the walls of a lamp that was up in them, wherever it stands now.
  vec3 stoodColor(vec3 n) {
    vec3 p = vec3(stood.x * panel.x + stood.y * panel.y + stood.z, stood.x * panel.y - stood.y * panel.x + stood.w, panel.z);
    float ahead = stood.x * n.x + stood.y * n.y, down = 1. - p.y / liveryReach.z, across = p.z / liveryReach.y + .5;
    vec3 side = racingAt(p.x / liveryReach.x + .5, down, p.z > 0. ? vec2(${replayRacingSheet.side.map(value => value.toFixed(1))}) : vec2(${replayRacingSheet.other.map(value => value.toFixed(1))})).rgb;
    vec3 end = racingAt(ahead > 0. ? (1. - across) * .5 : .5 + across * .5, down, vec2(${replayRacingSheet.ends.map(value => value.toFixed(1))})).rgb;
    return mix(side, end, smoothstep(.60, .72, abs(ahead)));
  }
  vec3 racingColor() {
    vec3 n = normalize(outward);
    float along = panel.x / liveryReach.x + .5, across = panel.z / liveryReach.y + .5, down = 1. - panel.y / liveryReach.z;
    vec3 top = racingAt(along, across, vec2(${replayRacingSheet.top.map(value => value.toFixed(1))})).rgb;
    vec2 flank = panel.z > 0. ? vec2(${replayRacingSheet.side.map(value => value.toFixed(1))}) : vec2(${replayRacingSheet.other.map(value => value.toFixed(1))});
    // Skirts and lips are of one color, whatever line of the side runs on at their height.
    bool added = is(STUFF_GEAR);
    vec3 side = racingAt(along, added && panel.y < .07 ? .97 : down, flank).rgb;
    vec3 end = racingAt(n.x > 0. ? (1. - across) * .5 : .5 + across * .5, down, vec2(${replayRacingSheet.ends.map(value => value.toFixed(1))})).rgb;
    if (added || is(STUFF_BARE) || raised > 1.5) {
      vec4 over = racingOver();
      // The wing is painted by itself: what lies under it has a drawing of its own. Its plates have a logo on the outside,
      // and what stands between them must not show pieces of that, nor of the stripes of the body.
      if (winged > .5) {
        end = racingAt(plates.x / liveryReach.x + .5, 1. - plates.y / liveryReach.z, flank).rgb;
        if (abs(panel.z) < plates.z || (eye.z - at.z) * panel.z < 0.) side = end;
        top = mix(end, over.rgb, over.a);
      // A raised lid goes on with the bonnet.
      } else top = mix(added && raised < 1.5 ? side : top, over.rgb, panel.x < -.34 ? 0. : over.a);
      // Down its walls as well: what the side of the car has at their height would not go with it.
      if (raised > 2.5) top = mix(stoodColor(n), top, smoothstep(.38, .86, n.y));
      if (raised > 1.5) return pow(top, vec3(2.2));
    }
    return pow(mix(mix(side, end, smoothstep(.60, .72, abs(n.x))), top, smoothstep(.38, .86, n.y) * smoothstep(.07, .10, panel.y)), vec3(2.2));
  }
  vec3 liveryColor() {
    if (racing > .5) return racingColor();
    float along = panel.x / liveryReach.x + .5;
    vec2 edge = vec2(.5, liverySplit.y - .5);
    float above = clamp((panel.z / liveryReach.y + .5) * liverySplit.x, edge.x, liverySplit.x - .5);
    float beside = clamp(liverySplit.x + (1. - panel.y / liveryReach.z) * (liverySplit.y - liverySplit.x), liverySplit.x + .5, edge.y);
    vec3 top = texture2D(livery, vec2(along, above / liverySplit.y)).rgb;
    vec3 side = texture2D(livery, vec2(along, beside / liverySplit.y)).rgb;
    return pow(raised > 1.5 ? top : mix(side, top, smoothstep(.38, .86, normalize(outward).y)), vec3(2.2));
  }
  // The drawing on the panels, taken from above, from the side or from an end, whichever the panel faces.
  vec3 detail() {
    const float scale = ${(1 / liveryReach.along).toFixed(5)};
    vec3 n = abs(normalize(outward));
    vec2 along = vec2(panel.x * scale + .5, 0.);
    float down = (liveryReach.z - panel.y) * scale;
    vec3 top = texture2D(details, along + vec2(0., min(abs(panel.z) * scale, .247))).rgb;
    vec3 side = texture2D(details, along + vec2(0., ${(replayDetailSheet.side / replayDetailSheet.size).toFixed(5)} + down)).rgb;
    vec3 end = texture2D(details, vec2((outward.x > 0. ? .25 : .75) + panel.z * scale * .96, detailEnds + down)).rgb;
    return mix(mix(side, top, smoothstep(.55, .68, n.y)), end, smoothstep(.62, .74, n.x));
  }
  // How much of a lamp a ray meets.
  float lamps(vec3 ray, float blur) {
    float up = ray.y;
    if (up <= .08) return 0.;
    vec2 way = vec2(turn.x * ray.x - turn.y * ray.z, turn.y * ray.x + turn.x * ray.z);
    vec2 cell = abs(fract((spot + way * airRows.y / up) / airRows.x) - .5) * airRows.x;
    float soft = .10 + blur * 2. + .10 / up;
    return (1. - smoothstep(.16, .16 + soft, cell.y)) * (1. - smoothstep(.62, .62 + soft, cell.x)) * smoothstep(.08, .4, up);
  }
  // What a panel mirrors: the sky down to the horizon, the ground under it, the sun, and the lamps hung over the course.
  // The lamps stay where they are in the course, so their light runs along the body as the car goes by and turns.
  vec3 surroundings(vec3 ray, float blur) {
    float up = ray.y;
    vec3 sky = mix(airHorizon, airSky, smoothstep(.0, .55, up));
    vec3 seen = mix(airGround * (1. - .5 * smoothstep(-.5, 0., up)), sky, smoothstep(-.03 - blur, .03 + blur, up));
    seen += vec3(1., .94, .82) * airRows.z * (.5 * smoothstep(.86, 1., dot(ray, sun)) + 5. * smoothstep(.985 - blur * .1, .998, dot(ray, sun)));
    return seen + airLamps * lamps(ray, blur);
  }
  void main() {
    // Seen from inside, the body is open above its belt. That is a line on the body, which leans with it: told by the
    // height over the road it would run up and down whatever stands about as high. Lamps up on the bonnet are left whole.
    if (panel.y > ceiling && panel.x < .34) discard;
    vec3 view = normalize(eye - at);
    vec3 n = normalize(facing);
    if (dot(n, view) < 0.) n = -n;
    float straight = max(0., dot(n, view));
    vec3 base = paint, glow = vec3(0.);
    // How much a surface mirrors seen straight on and at a grazing angle, and how blurred.
    float mirror = .085, graze = .66, blur = .02, gloss = 90., shine = .5, open = 1.;
    // The filmed car's own colors go over whatever is paint, also where this type of car is black. Openings stay dark.
    bool black = is(STUFF_DARK) || is(STUFF_GEAR), pictured = liveried > .5 && (is(STUFF_PAINT) || is(STUFF_BARE) || black);
    bool body = !uncovered() && (is(STUFF_PAINT) || is(STUFF_BARE) || pictured);
    if (body) {
      if (pictured) base = liveryColor() * 1.12;
      // Metal in the paint: brighter where it faces the eye, deeper where the panel turns away.
      base *= mix(.80, 1.12, straight * straight);
      base += .05 * base * straight;
      if (detailed > .5 && is(STUFF_PAINT)) {
        vec3 drawn = detail();
        base *= 1. - drawn.r;
        base += drawn.b * (.12 + base * .7);
        open = 1. - drawn.g * .85;
        mirror *= 1. - drawn.r;
        graze *= 1. - drawn.r;
      }
    }
    else if (is(STUFF_RIM)) {
      // The rim is polished at its lip and falls into the dark toward the brake.
      float lip = smoothstep(hoop.z, hoop.z + .005, length(panel.xy));
      base = mix(vec3(.20, .205, .22), vec3(.56), lip) * wheels;
      open = smoothstep(.008, .024, panel.z);
      gloss = 40.; shine = .8; mirror = .42; graze = .4; blur = .12;
    }
    else if (is(STUFF_TIRE)) {
      float r = length(panel.xy);
      base = vec3(.013) + .010 * smoothstep(.0015, .0, abs(r - mix(hoop.x, hoop.y, .58))) + .008 * step(mix(hoop.x, hoop.y, .931), r) * step(.4, fract(panel.z * 160.));
      gloss = 10.; shine = .05; mirror = .0; graze = .05; blur = .3;
    }
    else if (is(STUFF_HEADLIGHT) || is(STUFF_TAILLIGHT)) {
      // Lamps are glass over a dark housing: a bright ring around each bulb, and nothing but reflections beside it.
      bool head = is(STUFF_HEADLIGHT);
      vec3 lamp = head ? headlamp : taillamp;
      vec2 off = vec2(abs(panel.z) - lamp.z, panel.y - lamp.y);
      vec2 round = head ? vec2(.017, .0095) : bulbs;
      vec2 bulb = vec2(abs(off.x) - round.x, off.y);
      // Bulbs of no size are lines of light: every face of the lamp shines as a whole.
      float whole = step(round.y, 0.), r = length(bulb), ring = (1. - whole) * smoothstep(.0045, .0, abs(r - round.y)), core = (1. - whole) * (1. - smoothstep(.004, .0085, r));
      if (head && lensed > .5) {
        // Every face is a lens or a line of light of its own, in a housing that stays dark.
        base = vec3(.20, .21, .23) * (1. - smoked.x);
        glow = lit > .5 ? vec3(1., .97, .90) * 1.6 : vec3(.05) * (1. - smoked.x);
      } else if (head) {
        base = mix(vec3(.10, .105, .115), vec3(.75), max(ring, core * .55));
        if (panel.x > 0.) glow = lit > .5 ? vec3(1., .97, .90) * (.55 + 2.2 * core + ring) : vec3(.10) * core;
      } else {
        base = vec3(.34, .008, .008) * (.6 + .8 * ring) * (1. - smoked.y);
        glow = vec3(1., .05, .035) * (lit > .5 ? .55 + .75 * whole + 1.5 * ring + .9 * core : (.10 + .10 * ring) * (1. - smoked.y));
      }
      mirror = .09; graze = .7; blur = .0;
    }
    else if (is(STUFF_AMBER)) { base = vec3(.62, .17, .012); gloss = 120.; mirror = .07; graze = .6; }
    else if (is(STUFF_REFLECTOR)) { base = vec3(.30, .008, .008); gloss = 120.; mirror = .08; graze = .6; }
    else if (is(STUFF_PLATE)) { base = vec3(.42); shine = .1; mirror = .0; graze = .1; }
    else if (is(STUFF_GLASS)) {
      // Smoked glass, a little lighter low down where the cabin shows.
      base = vec3(.010, .013, .016) + vec3(.018, .019, .02) * (1. - smoothstep(.17, .26, panel.y));
      gloss = 220.; shine = 1.; mirror = .10; graze = .85; blur = .0;
      vec3 way = normalize(outward);
      if (racing > .5 && way.x > .1 && abs(way.z) < .5) { vec4 band = racingOver(); base = mix(base, pow(band.rgb, vec3(2.2)), band.a); }
    }
    else { base = vec3(.018, .019, .021); gloss = 24.; shine = .16; mirror = .02; graze = .28; blur = .16; }

    float direct = max(0., dot(n, sun));
    // The ground throws its light up under the body, and close to it the body shuts out the sky.
    // A painted panel in the shade still tells its color: a picture taken of the car is worn as it is.
    vec3 ambient = mix(vec3(.18, .155, .135), vec3(.50, .54, .60), n.y * .5 + .5) + (body ? vec3(.15, .15, .15) : vec3(0.));
    float low = mix(.35, 1., smoothstep(.015, .15, at.y));
    vec3 color = base * (ambient * low * open + direct * vec3(1.05, .98, .88));
    float highlight = shine * pow(max(0., dot(n, normalize(sun + view))), gloss) * step(.0001, direct) * open;
    vec3 shade = pow(body ? mix(light, max(light, vec3(1.)), .3) : light, vec3(2.2));
    color = (color + highlight * airRows.z * .6) * shade;
    float fresnel = pow(1. - straight, 4.);
    // A glossy car mirrors the lamps of a dim room nearly as brightly as those of a bright one.
    vec3 shown = pow(color, vec3(1. / 2.2));
    color = pow(max(vec3(0.), mix(vec3(dot(shown, vec3(.30, .59, .11))), shown, dimmed.y) * dimmed.x), vec3(2.2));
    vec3 ray = reflect(-view, n);
    if (body && depth > 0.) {
      // The flakes in the paint throw the light of the lamps back in its own color, and leave the rest deeper.
      // White and silver have none: with them they would look like chrome.
      float strongest = max(base.r, max(base.g, base.b)), flakes = glitter * smoothstep(.45, .8, 1. - min(base.r, min(base.g, base.b)) / max(strongest, .001));
      // Where no lamps hang, the sun does it.
      float bright = airLamps.g > 0. ? lamps(ray, .45) : .45 * smoothstep(.1, .95, dot(ray, sun));
      color *= mix(1., .50 + 2.3 * bright, flakes);
      float worn = max(0., depth - glitter);
      mirror *= (1. + .25 * glitter + .65 * flakes) * (1. - .5 * worn);
      graze *= 1. - .3 * worn;
      // The panels are flatter than those of the real car, and a sharp picture of a lamp would show it.
      blur += .06 * depth + .10 * worn;
    } else if (depth > 0.) {
      // Small windows stay black under the same lamps. What little they mirror is at their rims.
      mirror *= 1. - depth * .8;
    }
    // Lamps are mirrored as bright as they are, however dark the paint was filmed.
    color += surroundings(ray, blur) * (mirror + graze * fresnel) * low * open * mix(dimmed.x, 1., body ? glitter : 0.);
    // Bright panels roll off instead of burning out, so a white body keeps its shape.
    color = color * (1. + color * .16) / (1. + color * .50);
    if (depth > 0.) {
      // A camera in a room keeps the lamps bright and lets the shade fall away.
      float tone = pow(dot(min(color, vec3(1.)), vec3(.30, .59, .11)), 1. / 2.2);
      // A white car is near the top already: its shade is what gives it a shape. In a dim place it is still white.
      float white = body ? smoothstep(.35, .65, min(base.r, min(base.g, base.b))) : 0.;
      tone /= mix(1., clamp(dot(light, vec3(.30, .59, .11)), .35, 1.), white);
      color *= pow(mix(1., mix(body ? .86 : .66, mix(1.10, 1., white), smoothstep(mix(.12, .50, white), mix(.72, .97, white), tone)), depth), 2.2);
    }
    color += glow;
    gl_FragColor = vec4(pow(min(color, vec3(1.)), vec3(1. / 2.2)), 1.);
  }
`;

// The light that the lamps throw on the floor: two warm beams ahead and a faint red one behind.
const replayBeamVertexShader = `
  attribute vec2 corner;
  uniform vec4 projection;
  uniform vec3 origin;
  uniform mat3 axes;
  varying vec2 at;
  void main() {
    at = corner;
    vec3 camera = origin + axes * vec3(corner.x, 0., corner.y);
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

const replayBeamFragmentShader = `
  precision highp float;
  uniform vec3 headlamp;
  uniform vec3 taillamp;
  // How much of the light ahead there is.
  uniform float bright;
  varying vec2 at;
  float beam(float side) {
    vec2 ray = at - vec2(headlamp.x, side * headlamp.z);
    float reach = length(ray);
    float turn = atan(ray.y, ray.x) - side * .05;
    float spread = exp(-pow(turn / .30, 2.)) + .30 * exp(-pow(turn / .62, 2.));
    return spread * smoothstep(.0, .9, reach) * pow(1. - smoothstep(.6, 4.2, reach), 1.3);
  }
  void main() {
    float ahead = bright * step(headlamp.x, at.x) * (beam(1.) + beam(-1.));
    vec2 behind = (at - vec2(taillamp.x - .10, 0.)) / vec2(.62, .46);
    float red = step(at.x, taillamp.x) * pow(max(0., 1. - dot(behind, behind)), 1.5);
    // Two beams add up where they cross, but never enough to wash out the markings.
    vec3 light = vec3(1., .95, .86) * .68 * (1. - exp(-ahead * 1.2)) + vec3(.34, .02, .01) * red;
    #ifdef TWICE
    // Half of the way to dividing by what the light leaves, as a share to add. Added twice, it comes to the same.
    light = inversesqrt(1. - light) - 1.;
    #endif
    gl_FragColor = vec4(light, 1.);
  }
`;

// The bloom around each lamp, drawn as a square that always faces the camera.
const replayHaloVertexShader = `
  attribute vec2 corner;
  uniform vec4 projection;
  uniform vec3 center;
  uniform float size;
  // Half of a lamp that is long, as it lies in the picture. The bloom goes all around it.
  uniform vec2 along;
  // How far it comes toward the camera, so that the body around the lamp does not cut the bloom.
  uniform float ahead;
  varying vec2 at;
  varying float reach;
  void main() {
    float middle = length(along);
    vec2 way = middle > .00001 ? along / middle : vec2(1., 0.), wide = vec2(corner.x * (size + middle), corner.y * size);
    at = wide / size;
    reach = middle / size;
    vec3 camera = center * (1. - min(.5, ahead * .6 / max(center.z, .01))) + vec3(way * wide.x + vec2(-way.y, way.x) * wide.y, 0.);
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

const replayHaloFragmentShader = `
  precision highp float;
  uniform vec4 glow;
  // How white the middle burns.
  uniform float hot;
  varying vec2 at;
  varying float reach;
  void main() {
    float away = length(vec2(max(0., abs(at.x) - reach), at.y));
    float core = hot * exp(-away * away * 130.), soft = .65 * exp(-away * away * 26.) + .35 * exp(-away * 4.5);
    float alpha = glow.a * (soft + core * (1. - soft)) * (1. - smoothstep(.55, 1., away));
    gl_FragColor = vec4(mix(glow.rgb, vec3(1., .96, .93), core) * alpha, alpha * (.8 + .2 * core));
  }
`;

const replayShadowVertexShader = `
  attribute vec2 corner;
  uniform vec4 projection;
  uniform vec3 origin;
  uniform mat3 axes;
  varying vec2 at;
  void main() {
    at = corner;
    vec3 camera = origin + axes * vec3(corner.x, .002, corner.y);
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

const replayShadowFragmentShader = `
  precision highp float;
  uniform vec2 offset;
  varying vec2 at;
  float outside(vec2 p, vec2 size, float corner) {
    vec2 d = abs(p) - size + corner;
    return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - corner;
  }
  void main() {
    float contact = 1. - smoothstep(-.05, .035, outside(at, vec2(.475, .20), .07));
    float shade = 1. - smoothstep(-.07, .10, outside(at - offset, vec2(.47, .19), .09));
    gl_FragColor = vec4(0., 0., 0., 1. - (1. - .52 * contact) * (1. - .34 * shade));
  }
`;

const replaySmokeVertexShader = `
  attribute vec4 cloud;
  attribute vec4 look;
  attribute float tint;
  uniform vec4 projection;
  uniform vec4 tail;
  varying vec2 at;
  varying vec3 puff;
  varying float dusty;
  varying float reddened;
  void main() {
    float away = distance(cloud.xyz, tail.xyz) / max(abs(tail.w), .001);
    reddened = step(.001, tail.w) * exp(-away * away * 3.2);
    at = look.xy;
    puff = vec3(look.z, look.w, cloud.w);
    dusty = tint;
    vec2 corner = cloud.xy + look.xy * vec2(1., .82) * cloud.w;
    gl_Position = vec4(corner * projection.xy, projection.z * cloud.z + projection.w, cloud.z);
  }
`;

const replaySmokeFragmentShader = `
  precision highp float;
  uniform vec3 light;
  varying vec2 at;
  varying vec3 puff;
  varying float dusty;
  varying float reddened;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
  float noise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
      mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), f.x), f.y);
  }
  void main() {
    float turn = puff.y * 6.28;
    vec2 p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at;
    vec2 place = p * 1.7 + puff.y * 37.;
    float billow = noise(place) * .6 + noise(place * 2.3) * .4;
    float edge = 1. - smoothstep(.15, 1., length(at) + (billow - .5) * .7);
    float alpha = min(1., puff.x * edge * (.7 + .6 * billow));
    // Shade the underside so white smoke still reads against a pale floor.
    float shade = clamp(.76 + .22 * at.y + .42 * (billow - .5), .45, 1.);
    vec3 color = mix(vec3(.98, .985, 1.), vec3(.86, .77, .64), dusty) * shade * light;
    color = mix(color, color * vec3(1.05, .42, .38), reddened * .75);
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

function replayPaintColor(color) {
  const channels = color[0] === '#' ? color.slice(1).match(/../g).map(pair => parseInt(pair, 16)) : color.match(/\d+/g);
  return channels.map(channel => (Number(channel) / 255) ** 2.2);
}

function createReplayCarProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Replay car shader failed:', gl.getProgramInfoLog(program));
    return null;
  }
  // Asking the graphics driver where a value goes is slow, and the answer never changes, so each is asked for once.
  const places = new Map();
  function found(kind, name, find) {
    const key = kind + name;
    if (!places.has(key)) places.set(key, find());
    return places.get(key);
  }
  return { program, at: name => found('u:', name, () => gl.getUniformLocation(program, name)),
    attributeAt: name => found('a:', name, () => gl.getAttribLocation(program, name)) };
}

// Find the lamps in the mesh, so that every type of car lights up in the right places.
function replayLamps(vertices, scale) {
  const data = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
  function middle(kind, end) {
    const total = [0, 0, 0, 0];
    let count = 0;
    for (let i = 0; i < vertices.length; i += 10) {
      const along = data.getInt16(i, true);
      if (vertices[i + 9] !== kind || along * end <= 0) continue;
      total[0] += along;
      total[1] += data.getInt16(i + 2, true);
      total[2] += Math.abs(data.getInt16(i + 4, true));
      total[3] += data.getInt16(i + 4, true) ** 2;
      count++;
    }
    return count ? { at: total.slice(0, 3).map(value => value / count / scale), half: Math.sqrt(Math.max(0, total[3] / count - (total[2] / count) ** 2)) / scale } : null;
  }
  // `half` is how far a tail lamp goes to each side of its middle.
  const head = middle(replayCarStuff.headlight, 1), tail = middle(replayCarStuff.taillight, -1);
  return { head: head?.at ?? [.45, .12, .15], lit: Boolean(head), tail: tail?.at ?? [-.49, .17, .14], half: tail?.half ?? 0 };
}

// Where the light of a car comes from while its lamps stand `raised` out of the bonnet, from 0 to 1: from where they lie folded away
// it goes over to the lenses as they come up. A car that has no other lamps ahead is dark there until they do: `bright` is how much
// of their light there is. The turn is about the back edge of the lids.
function replayRaisedLamps(lamps, model, raised) {
  if (!model.pods || (!raised && lamps.lit)) return lamps;
  if (!raised) return { ...lamps, bright: 0 };
  const bytes = Uint8Array.from(atob(model.pods.vertices), letter => letter.charCodeAt(0));
  const { head: [x, y, z] } = replayLamps(bytes, model.positionScale), { hinge: [along, up], up: turn } = model.pods;
  const c = Math.cos(turn * raised), s = Math.sin(turn * raised), to = [along + c * (x - along) - s * (y - up), up + s * (x - along) + c * (y - up), z];
  return lamps.lit ? { ...lamps, head: lamps.head.map((value, i) => value + (to[i] - value) * raised) } : { ...lamps, head: to, bright: raised };
}
// The edges of a lid as lines on the car seen from above, each with its inner side over nothing.
function replayLidEdges(lid) {
  const [x, z] = [0, 1].map(k => lid.reduce((sum, point) => sum + point[k] / lid.length, 0));
  return lid.flatMap(([a, b], i) => {
    const [c, d] = lid[(i + 1) % lid.length], n = [b - d, c - a], far = -(n[0] * a + n[1] * b), way = n[0] * x + n[1] * z + far < 0 ? -1 : 1;
    return [...n, far].map(value => value * way);
  });
}

// The wings to choose from: the one a car comes with, none, a blade whose ends turn up, a straight one, a bow and a lip.
const replayCarWings = ['own', 'none', 'gt3d', 'flat', 'hoop', 'duck'];
const replayCarNamed = type => Object.hasOwn(replayCarTypes, type) ? type : 'sedan';
// Those that fit a type of car.
function replayWingsFor(type) {
  const made = replayCarWingMeshes[replayCarNamed(type)] ?? {};
  return replayCarWings.filter(wing => wing === 'own' || wing === 'none' || Object.hasOwn(made, wing));
}

// A car in one of its two states, with its aero or as it left the works, and with the wing that was chosen. The same
// choice gives the same model, by which what was made for it is known again.
const replayWingedCars = new Map();
function replayCarOf(type, kit, wing = 'own') {
  const name = replayCarNamed(type), key = kit === 'stock' ? `${name}Stock` : name, own = replayCarTypes[key];
  if (wing === 'own' || !replayWingsFor(name).includes(wing) || (wing === 'none' && !own.wing)) return own;
  const chosen = `${key} ${wing}`;
  if (!replayWingedCars.has(chosen)) {
    const { slim, narrow, ...made } = replayCarWingMeshes[name] ?? {}, lying = wing === 'hoop' || wing === 'duck';
    replayWingedCars.set(chosen, { ...changeReplayWing(own, made[wing], kit !== 'stock' ? 1 : lying ? slim : narrow, lying), base: key });
  }
  return replayWingedCars.get(chosen);
}
// The name in `replayCarTypes` of the car that a model is, whatever wing it has.
const replayCarNameOf = model => model.base ?? Object.keys(replayCarTypes).find(name => replayCarTypes[name] === model);

// A car whose own wing, the last of its faces, gives way to another one, or to none.
function changeReplayWing(own, mesh, slim, plain) {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  const text = data => btoa(Array.from(new Uint8Array(data.buffer), value => String.fromCharCode(value)).join(''));
  const read = ({ vertices, indices }) => ({ vertices: bytes(vertices), order: new Uint16Array(bytes(indices).buffer) });
  const body = read(own.body), rest = body.order.subarray(0, own.wing ? own.wing.from * 3 : undefined);
  const from = rest.reduce((last, index) => Math.max(last, index), 0) + 1, kept = body.vertices.subarray(0, from * 10);
  const { wing: gone, ...model } = own;
  if (!mesh) return { ...model, body: { vertices: text(kept.slice()), indices: text(rest.slice()) } };
  const added = read(mesh), view = new DataView(added.vertices.buffer);
  for (let i = 4; i < added.vertices.length; i += 10) view.setInt16(i, Math.round(view.getInt16(i, true) * slim), true);
  const vertices = new Uint8Array(kept.length + added.vertices.length), order = new Uint16Array(rest.length + added.order.length);
  vertices.set(kept);
  vertices.set(added.vertices, kept.length);
  order.set(rest);
  order.set(added.order.map(index => index + from), rest.length);
  return { ...model, wing: { from: rest.length / 3, plain }, body: { vertices: text(vertices), indices: text(order) } };
}

function createReplayCar(model, antialias = true) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias, depth: true });
  if (!gl || gl.isContextLost()) return null;
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const car = createReplayCarProgram(gl, replayCarVertexShader, replayCarFragmentShader);
  const shadow = createReplayCarProgram(gl, replayShadowVertexShader, replayShadowFragmentShader);
  const smokeProgram = createReplayCarProgram(gl, replaySmokeVertexShader, replaySmokeFragmentShader);
  const beam = createReplayCarProgram(gl, replayBeamVertexShader, replayBeamFragmentShader);
  const halo = createReplayCarProgram(gl, replayHaloVertexShader, replayHaloFragmentShader);
  const band = createReplayCarProgram(gl, replayBandVertexShader, replayBandFragmentShader);
  if (!car || !shadow || !smokeProgram || !beam || !halo || !band) {
    release();
    return null;
  }
  const decode = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  function upload(target, data) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  }
  function createMesh({ vertices, indices }) {
    const order = decode(indices);
    return { vertices: upload(gl.ARRAY_BUFFER, decode(vertices)), indices: upload(gl.ELEMENT_ARRAY_BUFFER, order),
      count: order.length / 2 };
  }
  const bodyBytes = decode(model.body.vertices), bodyOrder = new Uint16Array(decode(model.body.indices).buffer);
  const rounded = roundReplayBody(bodyBytes, bodyOrder, model.shaped);
  const body = { vertices: upload(gl.ARRAY_BUFFER, rounded.vertices), indices: upload(gl.ELEMENT_ARRAY_BUFFER, rounded.order), count: rounded.order.length };
  // As they are rounded the faces of paint and glass become four each, and keep their order. The wing is the last of them.
  const wingFrom = model.wing ? bodyOrder.subarray(0, model.wing.from * 3).reduce((sum, index) => sum + ([replayCarStuff.paint, replayCarStuff.glass].includes(bodyBytes[index * 10 + 9]) ? 4 : 1), 0) : body.count;
  const wheel = createMesh(model.wheel), pods = model.pods ? createMesh(model.pods) : null;
  const ground = upload(gl.ARRAY_BUFFER, new Float32Array([-.75, -.5, .75, -.5, -.75, .5, .75, .5]));
  const beamGround = upload(gl.ARRAY_BUFFER, new Float32Array([-1.5, -2, 4.7, -2, -1.5, 2, 4.7, 2]));
  const square = upload(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const own = replayLamps(decode(model.body.vertices), model.positionScale), [folded, up] = [0, 1].map(raised => replayRaisedLamps(own, model, raised));
  const folds = model.pods ? model.pods.by ?? 'lever' : null;
  const lampsAt = raised => !raised ? folded : raised === 1 ? up : replayRaisedLamps(own, model, raised);
  const smokeVertices = gl.createBuffer(), bandVertices = gl.createBuffer();
  const livery = gl.createTexture();
  let filmed = null, liveried = false, pictured = null, dressed = null, cabin;
  // The racing liveries this car has worn, each drawn once when it is first asked for. Null for one that cannot be.
  const raced = {};
  // A car somebody made of their own is one of them, once its pictures are read. Only the last of those is held on to.
  // It can be given by its pictures too, as { views, light, mark }.
  function racingLivery(id) {
    const own = id?.views ? id : isOwnBody(id) ? ownBodies.worn(id) : null;
    if (!own && (!id || !Object.hasOwn(replayRacingDesigns, id))) return null;
    const name = own?.mark ?? id;
    if (raced[name] !== undefined) return raced[name];
    if (own) for (const old of Object.keys(raced)) if (isOwnBody(old.split('#')[0])) {
      gl.deleteTexture(raced[old]);
      delete raced[old];
    }
    const picture = own ? paintOwnBody(own, model) : paintRacingLivery(id, model);
    if (!picture) return raced[name] = null;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    texture.plates = picture.plates;
    texture.risen = Boolean(own && standsOwnUp(own, model));
    texture.rim = own ? picture.rim : replayRacingDesigns[id].rim;
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const slant = gl.getExtension('EXT_texture_filter_anisotropic');
    if (slant) gl.texParameterf(gl.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    picture.width = picture.height = 0;
    return raced[name] = texture;
  }
  const pictureReach = liveryReachOf(model), detailSheet = replayDetailSheetOf(model);
  const liverySplit = [liveryTop.height, liveryTop.height + liverySide.height];
  const details = gl.createTexture(), drawing = paintReplayCarDetails(model);
  if (drawing) {
    gl.bindTexture(gl.TEXTURE_2D, details);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawing);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // Panels are mostly seen at a slant, where the gaps would blur away.
    const slant = gl.getExtension('EXT_texture_filter_anisotropic');
    if (slant) gl.texParameterf(gl.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    drawing.width = drawing.height = 0;
  }
  const { front, rear } = model.axles;
  const wheels = [[front, 1], [front, -1], [rear, 1], [rear, -1]];
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function attribute(shader, name, size, type, normalized, stride, offset) {
    const location = shader.attributeAt(name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, type, normalized, stride, offset);
  }
  function drawMesh(mesh, center, mirror, steer, spin, camber = 0, wingFrom = mesh.count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    attribute(car, 'position', 3, gl.SHORT, false, 10, 0);
    attribute(car, 'normal', 3, gl.BYTE, true, 10, 6);
    attribute(car, 'material', 1, gl.UNSIGNED_BYTE, false, 10, 9);
    gl.uniform3fv(car.at('center'), center);
    gl.uniform1f(car.at('mirror'), mirror);
    gl.uniform2f(car.at('steer'), Math.cos(steer), Math.sin(steer));
    gl.uniform2f(car.at('spin'), Math.cos(spin), Math.sin(spin));
    gl.uniform2f(car.at('camber'), Math.cos(camber), Math.sin(camber));
    gl.uniform1f(car.at('winged'), 0);
    gl.drawElements(gl.TRIANGLES, wingFrom, gl.UNSIGNED_SHORT, 0);
    if (wingFrom === mesh.count) return;
    gl.uniform1f(car.at('winged'), 1);
    gl.drawElements(gl.TRIANGLES, mesh.count - wingFrom, gl.UNSIGNED_SHORT, wingFrom * 2);
  }

  // Overlapping clouds are the slowest part to draw. Without the car they are soft enough for half the size.
  // Use one size within a frame, because resizing the canvas stalls playback.
  let viewportWidth, viewportHeight;
  function startPicture({ width, height }, hidden) {
    const detail = hidden ? .5 : 1;
    const w = Math.ceil(width * detail), h = Math.ceil(height * detail);
    // Keep one backing store when beams, smoke and the other car share a frame.
    // A small picture, as the mirror in the cockpit or the monitor in the garage has, uses a corner of what is there: made
    // anew for it and back again many times a second, the canvas would cost far more than what is drawn.
    const small = height <= 160;
    if (small ? canvas.width < width : canvas.width !== width) canvas.width = width;
    if (small ? canvas.height < height : canvas.height !== height) canvas.height = height;
    viewportWidth = w;
    viewportHeight = h;
    gl.viewport(0, canvas.height - h, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }
  function measure(carPoint) {
    const origin = carPoint([0, 0, 0]);
    return { origin, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => carPoint(axis).map((value, i) => value - origin[i])) };
  }
  function lens({ focal, near, reach }, width, height) {
    const far = reach * 2;
    return [2 * focal / width, 2 * focal / height, (far + near) / (far - near), -2 * far * near / (far - near)];
  }

  // Bands of light, as replayLightBand makes them. The body hides what lies beyond it.
  function drawBands(corners, projection, tint, burnt) {
    gl.useProgram(band.program);
    gl.uniform4fv(band.at('projection'), projection);
    gl.uniform3fv(band.at('tint'), tint);
    gl.uniform3fv(band.at('burnt'), burnt);
    gl.bindBuffer(gl.ARRAY_BUFFER, bandVertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.DYNAMIC_DRAW);
    attribute(band, 'place', 3, gl.FLOAT, false, 20, 0);
    attribute(band, 'shine', 2, gl.FLOAT, false, 20, 12);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, corners.length / 5);
    gl.depthMask(true);
  }

  // `dark` is how much the lamps glow over their edges: none of it leaves them as small as they are for a lens on the car itself.
  // `open` is how far up headlamps are that fold away. Only then do they dazzle.
  function drawHalos(lampPoint, size, eye, projection, lamps, dark, open, mirrored) {
    gl.useProgram(halo.program);
    gl.uniform4fv(halo.at('projection'), projection);
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    attribute(halo, 'corner', 2, gl.FLOAT, false, 8, 0);
    gl.depthMask(false);
    const grown = (by, most) => 1 + (most - 1) * by, { head, tail, strength: red, hot, ember, along: length } = replayGlow;
    for (const [place, end, radius, color, strength, by] of [[lamps.head, 1, .30 * grown(dark * open, head), [1, .95, .82], .95 * (lamps.bright ?? 1), dark * open],
      [lamps.tail, -1, .20 * grown(dark, tail), [1, .16, .10], .8 * grown(dark, red), dark]]) {
      if (strength) for (const side of [-1, 1]) {
        const lamp = [place[0], place[1], place[2] * side];
        const ray = eye.map((value, i) => value - lamp[i]);
        // A lamp dazzles whoever it points at and fades to nothing seen from the side.
        const toward = Math.max(0, end * ray[0] / Math.hypot(...ray));
        if (toward < .02) continue;
        // Far away the car gets smaller, and its glow no smaller than can be seen.
        const center = lampPoint(lamp), reach = Math.max(radius * size * (.55 + .45 * toward), by && replayGlow.least * Math.min(1, by * 1.5) * 2 * Math.max(0, center[2]) / projection[1]);
        const long = end < 0 ? lamps.half * dark * length : 0, along = long ? lampPoint([lamp[0], lamp[1], lamp[2] + long]).map((value, i) => value - center[i]) : [0, 0];
        gl.uniform3fv(halo.at('center'), center);
        gl.uniform1f(halo.at('size'), reach);
        gl.uniform1f(halo.at('ahead'), reach);
        gl.uniform2f(halo.at('along'), along[0], along[1]);
        gl.uniform1f(halo.at('hot'), (end > 0 ? hot : ember) * by);
        gl.uniform4f(halo.at('glow'), ...color, strength * toward ** 1.2);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const shown = mirrored && by ? mirrored(lamp) : 0;
        if (!shown) continue;
        // In a wet road it stands on its head, drawn out toward the eye.
        const low = lampPoint([lamp[0], -lamp[1], lamp[2]]), down = lampPoint([lamp[0], -lamp[1] - .16, lamp[2]]);
        gl.uniform3fv(halo.at('center'), low);
        gl.uniform1f(halo.at('size'), reach * .7);
        gl.uniform1f(halo.at('ahead'), 0);
        gl.uniform2f(halo.at('along'), down[0] - low[0], down[1] - low[1]);
        gl.uniform1f(halo.at('hot'), 0);
        gl.uniform4f(halo.at('glow'), ...color, strength * replayGlow.wet * by * toward * shown);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    gl.depthMask(true);
  }

  function drawSmoke(smoke, projection, light, tail) {
    if (!smoke.length) return;
    const data = [];
    for (const { x, y, z, size, alpha, seed, dust } of smoke) {
      const corner = (u, v) => data.push(x, y, z, size, u, v, alpha, seed, dust);
      corner(-1, -1); corner(1, -1); corner(1, 1);
      corner(-1, -1); corner(1, 1); corner(-1, 1);
    }
    gl.useProgram(smokeProgram.program);
    gl.uniform4fv(smokeProgram.at('projection'), projection);
    gl.uniform3fv(smokeProgram.at('light'), light);
    gl.uniform4fv(smokeProgram.at('tail'), tail);
    gl.bindBuffer(gl.ARRAY_BUFFER, smokeVertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    attribute(smokeProgram, 'cloud', 4, gl.FLOAT, false, 36, 0);
    attribute(smokeProgram, 'look', 4, gl.FLOAT, false, 36, 16);
    attribute(smokeProgram, 'tint', 1, gl.FLOAT, false, 36, 32);
    // The car hides smoke behind it, while overlapping clouds blend with each other.
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, smoke.length * 6);
    gl.depthMask(true);
  }

  return {
    model,
    // Where the lamps are, for a place that throws their light on its floor by itself, and where they are while they stand up.
    lamps: folded, lampsAt,
    // The switch in it for headlamps that come up out of the bonnet. Null where they do not.
    folds,
    // How much higher than in other cars the cabin stands in this one, in car lengths.
    cabinRise: model.cabinRise ?? 0,
    // Pass null to return to the plain paint.
    // How bright and how vivid the car was filmed, next to its paint here.
    get filmed() { return liveried ? filmed : null; },
    get livery() { return dressed; },
    setLivery(image) {
      liveried = Boolean(image);
      filmed = image?.filmed ?? null;
      dressed = image ?? null;
      // The last picture stays in the graphics memory, so that it can be taken off and put on again for every drawing.
      if (!image || image === pictured || gl.isContextLost()) return;
      pictured = image;
      gl.bindTexture(gl.TEXTURE_2D, livery);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.pixels);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, size, gl.LINEAR);
    },
    // Brighten the floor already in the picture. Dividing by the light keeps the markings on it, unlike painting over them.
    paintBeams(ctx, carPoint, view) {
      if (gl.isContextLost()) return;
      const { width, height } = ctx.canvas;
      const lamps = lampsAt(view.raised ?? 0);
      startPicture(ctx.canvas, view.hidden);
      const { origin, axes } = measure(carPoint);
      gl.useProgram(beam.program);
      gl.uniform4fv(beam.at('projection'), lens(view, width, height));
      gl.uniform3fv(beam.at('origin'), origin);
      gl.uniformMatrix3fv(beam.at('axes'), false, axes.flat());
      gl.uniform3fv(beam.at('headlamp'), lamps.head);
      gl.uniform3fv(beam.at('taillamp'), lamps.tail);
      gl.uniform1f(beam.at('bright'), lamps.bright ?? 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, beamGround);
      attribute(beam, 'corner', 2, gl.FLOAT, false, 8, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.save();
      ctx.globalCompositeOperation = 'color-dodge';
      ctx.drawImage(canvas, 0, 0, viewportWidth, viewportHeight, 0, 0, width, height);
      ctx.restore();
    },
    // Two cars of one picture share its canvas, for a single copy: the first one drawn is `held` back, and the second goes
    // `onto` it. `plain` leaves the filmed car's picture off the body for this one drawing, and shows the paint alone.
    // `dark` is how much its lamps glow over their edges, and `streaks` what its tail lamps leave behind, as replayStreaksOf tells it.
    // `mirrored` tells how much of a lamp at a place in the car the ground shows. Without it none of it is wet.
    // `racing` names a racing livery to wear instead of either. `raised` is how far headlamps that fold away are up, from 0 to 1.
    paint(ctx, carPoint, { focal, near, reach, heading, paint, steer, distance, open, hidden, roll, pitch, smoke, light, lit, plain = false, racing = null, dimmed = null, place = [0, 0], air = replayOpenAir, held = false, onto = false, raised = 0, dark = 0, mirrored = null, streaks = null }) {
      if (gl.isContextLost()) return false;
      if (hidden && !smoke.length) return true;
      const { width, height } = ctx.canvas, lamps = lampsAt(raised);
      if (!onto) startPicture(ctx.canvas, hidden);
      const { origin, axes } = measure(carPoint);
      // Light the car in its own coordinates, where the panels and their normals stay fixed.
      const eye = axes.map(axis => -axis.reduce((sum, value, i) => sum + value * origin[i], 0) /
        axis.reduce((sum, value) => sum + value * value, 0));
      const cos = Math.cos(heading), sin = Math.sin(heading);
      const length = Math.hypot(...replaySun);
      const sun = [cos * replaySun[0] + sin * replaySun[2], replaySun[1], cos * replaySun[2] - sin * replaySun[0]]
        .map(value => value / length);
      const projection = lens({ focal, near, reach }, width, height);
      const size = Math.hypot(...axes[0]);
      // Where the red light starts, and how far it reaches into the smoke.
      const tail = [...carPoint([lamps.tail[0] - .12, lamps.tail[1], 0]), lit ? .85 * size : 0];
      for (const { program, at } of [shadow, car]) {
        gl.useProgram(program);
        gl.uniform4fv(at('projection'), projection);
        gl.uniform3fv(at('origin'), origin);
        gl.uniformMatrix3fv(at('axes'), false, axes.flat());
      }

      if (hidden) {
        drawSmoke(smoke, projection, light, tail);
        ctx.drawImage(canvas, 0, 0, viewportWidth, viewportHeight, 0, 0, width, height);
        return true;
      }

      gl.useProgram(shadow.program);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, ground);
      attribute(shadow, 'corner', 2, gl.FLOAT, false, 8, 0);
      gl.uniform2f(shadow.at('offset'), -sun[0] * .13, -sun[2] * .13);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);

      const worn = racingLivery(racing);
      gl.useProgram(car.program);
      gl.uniform1f(car.at('positionScale'), model.positionScale);
      gl.uniform3fv(car.at('eye'), eye);
      gl.uniform3fv(car.at('sun'), sun);
      gl.uniform3fv(car.at('light'), light);
      gl.uniform1f(car.at('glitter'), air.gloss ?? 0);
      gl.uniform1f(car.at('depth'), air.depth ?? 0);
      gl.uniform2f(car.at('dimmed'), dimmed?.light ?? 1, dimmed?.vivid ?? 1);
      gl.uniform3fv(car.at('paint'), replayPaintColor(paint));
      gl.uniform1i(car.at('livery'), 0);
      gl.uniform1f(car.at('lit'), lit ? 1 : 0);
      gl.uniform1f(car.at('liveried'), worn || (liveried && !plain) ? 1 : 0);
      gl.uniform1f(car.at('racing'), worn ? 1 : 0);
      gl.uniform3fv(car.at('wheels'), worn?.rim ?? model.rimColor ?? [1, 1, 1]);
      gl.uniform3fv(car.at('plates'), worn?.plates ?? [0, 0, 2]);
      gl.uniform3f(car.at('liveryReach'), pictureReach.along, pictureReach.across, pictureReach.up);
      gl.uniform2f(car.at('liverySplit'), ...liverySplit);
      gl.uniform1i(car.at('details'), 1);
      gl.uniform1f(car.at('detailed'), drawing ? 1 : 0);
      gl.uniform1f(car.at('detailEnds'), detailSheet.ends / detailSheet.size);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, details);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worn ?? livery);
      gl.uniform3fv(car.at('headlamp'), lamps.head);
      gl.uniform3fv(car.at('taillamp'), lamps.tail);
      gl.uniform1f(car.at('lensed'), model.lensed ? 1 : 0);
      gl.uniform2fv(car.at('bulbs'), model.bulbs ?? [.017, .0095]);
      gl.uniform2fv(car.at('smoked'), model.smoked ?? [0, 0]);
      gl.uniform2f(car.at('turn'), cos, sin);
      gl.uniform2fv(car.at('spot'), place);
      for (const [name, value] of [['airSky', air.sky], ['airHorizon', air.horizon], ['airGround', air.ground], ['airLamps', air.lamps],
        ['airRows', [air.every, air.high, air.sun]]]) gl.uniform3fv(car.at(name), value);
      gl.uniform1f(car.at('ceiling'), open ? model.beltline ?? replayCarBeltline : 2);
      gl.uniform3f(car.at('hoop'), model.rim ?? .0375, model.wheelRadius, model.rim ? 0 : .0375);
      gl.uniformMatrix3fv(car.at('lean'), false, replayLeanMatrix(roll, pitch));
      const standing = Boolean(pods && raised > 0);
      gl.uniform1f(car.at('raised'), standing ? 1 : 0);
      if (standing) gl.uniform3fv(car.at('lid[0]'), replayLidEdges(model.lids[0]));
      drawMesh(body, [0, 0, 0], 1, 0, 0, 0, wingFrom);
      if (standing) {
        // They turn about the back edge of their lids, and keep the colors of where they lay.
        const { hinge: [along, high], up: most } = model.pods, turn = -most * raised;
        const shifted = turn => [along - Math.cos(turn) * along - Math.sin(turn) * high, high - Math.cos(turn) * high + Math.sin(turn) * along];
        gl.uniform1f(car.at('raised'), worn?.risen ? 3 : 2);
        gl.uniform1f(car.at('podded'), 1);
        gl.uniform4f(car.at('stood'), Math.cos(-most), Math.sin(-most), ...shifted(-most));
        for (const side of [1, -1]) drawMesh(pods, [...shifted(turn), 0], side, 0, turn);
        gl.uniform1f(car.at('raised'), 0);
        gl.uniform1f(car.at('podded'), 0);
      }
      // The wheels stay flat on the ground.
      gl.uniformMatrix3fv(car.at('lean'), false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      const spin = distance / model.wheelRadius % (2 * Math.PI);
      for (const [along, side] of wheels) {
        drawMesh(wheel, [along, model.wheelRadius, side * model.track], side, along === front ? steer : 0, spin,
          model.camber?.[along === front ? 'front' : 'rear']);
      }
      if (lit) {
        const shining = model.pods ? raised : 1, beams = replayAirBeamsOf(carPoint, size, lamps, replayGlow.air * Math.max(0, dark * 2 - 1) * shining);
        if (beams.length) drawBands(beams, projection, [.92, .94, 1], [1, .97, .9]);
        // They go with the body as it leans, as far as they glow at all.
        drawHalos(dark ? point => carPoint(replayLeaned(point, roll, pitch)) : carPoint, size, eye, projection, lamps, dark, shining, mirrored);
      }
      const red = [[1, .10, .06], [1, .10 + .52 * replayGlow.burn, .06 + .44 * replayGlow.burn]];
      if (lit && streaks?.below.length) drawBands(streaks.below, projection, ...red);
      drawSmoke(smoke, projection, light, tail);
      // The smoke of the slide hangs right where the streaks are, and lights up with them instead of hiding them.
      if (lit && streaks) drawBands(streaks.above, projection, ...red);
      if (!held) ctx.drawImage(canvas, 0, 0);
      return true;
    },
    // Where the picture in the mirror of the cabin is to be drawn before the cabin is. Null without a cabin.
    get mirror() {
      if (gl.isContextLost()) return null;
      if (cabin === undefined) cabin = createReplayCabin(gl);
      return cabin?.mirror ?? null;
    },
    // The inside of the car around a camera in it, laid over what is seen through its windows. `carPoint` takes places
    // in the body as it leans. It is made when it is first looked at. Seen with the driver's `own` eyes it has no helmet in it.
    // What is nearer to the camera than `near` car lengths is not drawn.
    paintCabin(ctx, carPoint, { focal, scale, driver, dial, paint, light, air = replayOpenAir, place, heading, sun, own = false, near = .012 }) {
      if (gl.isContextLost()) return false;
      if (cabin === undefined) cabin = createReplayCabin(gl);
      if (!cabin) return false;
      const { width, height } = ctx.canvas;
      startPicture(ctx.canvas, false);
      const { origin, axes } = measure(carPoint);
      const eye = axes.map(axis => -axis.reduce((sum, value, i) => sum + value * origin[i], 0) / axis.reduce((sum, value) => sum + value * value, 0));
      cabin.draw({ projection: lens({ focal, near: near * scale, reach: scale }, width, height), origin, axes, eye, driver, dial,
        paint: replayPaintColor(paint), light, air, place, heading, sun, own, folds: folds ?? replayLightSwitch });
      // The camera is set for the dim cabin, so what is outside comes out brighter, and its lights burn out.
      ctx.save();
      ctx.globalCompositeOperation = 'color-dodge';
      ctx.fillStyle = 'rgb(54,54,54)';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      ctx.drawImage(canvas, 0, 0);
      return true;
    },
    dispose: release,
  };
}
