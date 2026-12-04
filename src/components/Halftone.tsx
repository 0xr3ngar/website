'use client';

import { useEffect, useRef } from 'react';
import { setPageSwallower } from '../lib/swallow';

// The site background: the "moon haze" gradient printed as a halftone, with
// a black hole in it.
//
// Cream dots sit on dark paper. Where the dots are big they merge into solid
// cream, where they are small the paper shows through. Every page has one
// element marked with `data-haze`, called the plate. The dots are solid
// behind the plate, so dark text can sit on it, and they shrink to nothing
// as they get further away from it.
//
//   data-haze="home"   the plate crosses the screen, with the black hole in
//                      the haze above it. The home page and the list of
//                      writings look like this.
//   data-haze="strip"  the plate is a thin bar at the top of a post and the
//                      fade below it is short. There is no black hole: a
//                      post is read inside it.
//
// Opening a post makes the black hole swallow the whole screen. Leaving a
// post lets the screen go again. Between the one-screen pages the text
// slides across the screen; the plate, the haze and the hole stay where
// they are. See lib/swallow.ts.

const VERTEX_SHADER = `
attribute vec2 aPosition;

void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 uSize;      // canvas size in CSS pixels
uniform float uRatio;    // device pixels per CSS pixel
uniform float uTime;     // seconds
uniform float uCell;     // distance between dots in CSS pixels
uniform vec4 uBand;      // plate top, plate bottom, fade length above, fade length below (CSS px)
uniform vec3 uHole;      // black hole centre x, centre y, radius of the dark shadow (CSS px). radius 0 = no hole
uniform float uSwallow;  // 0 at rest .. 1 the hole has consumed the whole screen
uniform vec4 uPostBar;   // the bar of a post that is opening: top, bottom, fade length below, how far it has appeared (0 to 1)
uniform vec3 uPointer;   // x, y, strength
uniform float uHover;    // the pointer is over the hole: 0 far away .. 1 on it
uniform float uSpin;     // extra seconds on the disc's clock, given by the pointer over the hole
uniform vec4 uFollow[5]; // the beads chasing the cursor: x, y, size 0..1, unused

const vec3 SLATE = vec3(0.227, 0.251, 0.306);  // #3A404E, paper at the top
const vec3 CREAM = vec3(0.886, 0.847, 0.780);  // #E2D8C7, the only ink
const vec3 NAVY = vec3(0.137, 0.157, 0.212);   // #232836, paper at the bottom

const float GRID_ANGLE = 0.7853982;
const float GRAIN = 0.05;

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    vec2 blend = f * f * (3.0 - 2.0 * f);
    float a = hash(cell);
    float b = hash(cell + vec2(1.0, 0.0));
    float c = hash(cell + vec2(0.0, 1.0));
    float d = hash(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
}

float cloud(vec2 p) {
    float total = 0.0;
    total += noise(p) * 0.55;
    total += noise(p * 2.1 + 17.0) * 0.30;
    total += noise(p * 4.3 + 41.0) * 0.15;
    return total;
}

// A plate and the haze around it, with no hole. 0 = bare paper, 1 = solid cream.
//   band: plate top, plate bottom, fade length above, fade length below
float bandTone(vec2 p, vec4 band) {
    float above = band.x - p.y;
    float below = p.y - band.y;
    bool insidePlate = above <= 0.0 && below <= 0.0;
    if (insidePlate) return 1.0;

    vec2 hazePoint = vec2(p.x * 0.0021 + uTime * 0.014, p.y * 0.006 - uTime * 0.005);
    float stretch = 1.0 + (cloud(hazePoint) - 0.5) * 1.5;

    float tone;
    if (above > 0.0) {
        tone = pow(clamp(1.0 - above * stretch / max(band.z, 1.0), 0.0, 1.0), 0.7);
    } else {
        tone = pow(clamp(1.0 - below * stretch / max(band.w, 1.0), 0.0, 1.0), 1.32);
    }

    vec2 toPointer = (p - uPointer.xy) / 170.0;
    float glow = uPointer.z * exp(-dot(toPointer, toPointer));
    tone += glow * 0.55 * sqrt(tone) * (1.0 - tone);
    return clamp(tone, 0.0, 1.0);
}

// The plate and the haze of the page that is showing.
float hazeTone(vec2 p) {
    return bandTone(p, uBand);
}

// ── The black hole ──
// "Gargantua": a thin accretion disc seen almost edge-on around a black hole.
// The pointer over it feeds it: the disc races and flares, and the dots
// around it lean in.
//
// warpLattice(p): where the dot lattice is looked up for pixel p. At rest it is
//   the straight print grid. During the swallow the dots themselves fall toward
//   the hole and spiral around it, so every dot is stretched into a streak.
//
// sceneTone(q): the final tone of the halftone cell whose centre is q (in
//   lattice space): 0 = bare paper, 1 = solid cream.

const float TILT = 0.09;      // disc flattening at rest: 0 = a line, 1 = seen face-on
const float DISC_IN = 1.2;    // inner edge of the disc, in shadow radii
const float DISC_OUT = 5.6;   // outer edge of the disc at rest, in shadow radii
const float SPIN = 0.5;       // orbit speed, radians per second at one shadow radius

vec2 turn(vec2 v, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// Where the hole is and how strong it is for the current uSwallow.
//   centre: centre of the shadow on screen
//   shadow: radius of the dark shadow
//   pull:   how far the dot lattice is dragged inward (a radius, always < shadow)
//   twist:  how far the lattice is wound around the hole, in radians
void holeState(out vec2 centre, out float shadow, out float pull, out float twist) {
    float s = clamp(uSwallow, 0.0, 1.0);

    // The hole dives from its resting place toward the middle of the page.
    vec2 target = mix(uHole.xy, uSize * 0.5, 0.7);
    centre = mix(uHole.xy, target, smoothstep(0.0, 0.8, s));

    // At s = 1 the shadow must reach past the farthest corner of the screen.
    vec2 farCorner = max(centre, uSize - centre);
    float reach = length(farCorner) * 1.05 + 4.0 * uCell;
    float grow = s * s * (0.35 + 0.65 * s);
    shadow = uHole.z + (reach - uHole.z) * grow;

    // A pointer over the hole feeds it: the dots around it lean in and
    // wind a little, a whisper of the swallow.
    pull = shadow * 0.9 * smoothstep(0.0, 0.25, s) + shadow * 0.14 * uHover;
    twist = 3.2 * smoothstep(0.0, 0.7, s) + uHover;
}

// How far the lattice is wound around the hole at distance r from its centre.
float windAngle(float r, float shadow, float twist) {
    float x = max(r, shadow) / (shadow * 1.8 + 1.0);
    return twist / (1.0 + x * x);
}

vec2 warpLattice(vec2 p) {
    if (uSwallow <= 0.0 && uHover <= 0.0) return p;

    vec2 centre;
    float shadow;
    float pull;
    float twist;
    holeState(centre, shadow, pull, twist);

    vec2 d = p - centre;
    float r = max(length(d), 0.001);
    float edge = shadow + pull * pull / max(shadow, 0.001);

    // Outside the shadow a dot seen at radius r started out at radius r + pull^2 / r.
    // Inside the shadow the lattice is only scaled, so the two parts meet at the edge.
    float latticeRadius;
    if (r < shadow) latticeRadius = r * edge / max(shadow, 0.001);
    else latticeRadius = r + pull * pull / r;

    vec2 direction = turn(d / r, windAngle(r, shadow, twist));
    return centre + direction * latticeRadius;
}

// Brightness of the disc, the lensed arcs and the photon ring.
//   d:     offset from the hole centre in shadow radii (y points down)
//   tilt:  disc flattening, TILT at rest .. 1 when the hole faces the viewer
//   outer: outer edge of the disc in shadow radii
//   clock: seconds, drives the orbit
//   cells: shadow radius measured in halftone cells
//   lanes: 0..1 spiral pattern shared with the page around the hole
//   frontFade: 0 at rest .. 1 when the band in front of the shadow is gone
float discGlow(vec2 d, float tilt, float outer, float clock, float cells, float lanes, float frontFade) {
    float rc = length(d);
    float face = (tilt - TILT) / (1.0 - TILT);

    // Below the centre line we see the near half of the disc, a flat ellipse that
    // passes in front of the shadow. Above it we see the far half, and close to
    // the hole its light is bent upward into an arc over the shadow.
    // The bending is strongest straight above the hole, so the arc is a thick
    // hump on top and thins out where it meets the disc at the sides.
    float squash = tilt;
    float lens = 0.0;
    if (d.y < 0.0) {
        float upness = -d.y / max(rc, 0.001);
        float lensWidth = mix(0.25, 0.7, upness * upness);
        lens = clamp(exp((1.0 - rc) / lensWidth), 0.0, 1.0);
        squash = mix(tilt, 1.0, lens);
    }
    vec2 onDisc = vec2(d.x, d.y / squash);
    float rho = max(length(onDisc), 0.001);
    vec2 around = onDisc / rho;

    float innerEdge = smoothstep(DISC_IN - 0.15, DISC_IN + 0.15, rho);
    float outerEdge = 1.0 - smoothstep(outer * 0.5, outer, rho);
    float body = innerEdge * outerEdge;

    // Doppler beaming: the left side comes toward the viewer and is brighter.
    float approaching = -around.x;
    float beam = mix(0.6, 1.2, smoothstep(-1.0, 0.4, approaching));
    beam = mix(beam, 1.0, max(face * 0.6, lens * 0.5));

    // Orbiting matter: two neighbouring rings, each turning as a rigid body,
    // the inner one faster. Blending them avoids a pattern that shears forever.
    float ring = rho * 1.2;
    float ringA = floor(ring);
    float ringB = ringA + 1.0;
    float blend = smoothstep(0.0, 1.0, fract(ring));
    float speedA = SPIN * pow((ringA + 0.5) / 1.2, -1.5);
    float speedB = SPIN * pow((ringB + 0.5) / 1.2, -1.5);
    float clumpsA = noise(turn(around, clock * speedA) * (1.6 + 0.5 * ringA) + ringA * 13.7);
    float clumpsB = noise(turn(around, clock * speedB) * (1.6 + 0.5 * ringB) + ringB * 13.7);
    float clumps = smoothstep(0.2, 0.8, mix(clumpsA, clumpsB, blend));

    float disc = body * beam * (0.25 + 0.95 * clumps);

    // Seen face-on (during the swallow) the disc is cut into spiral arms, and the
    // part of it that crossed in front of the shadow is the first thing to fall in.
    disc *= mix(1.0, smoothstep(0.35, 0.65, lanes), face);
    disc *= mix(1.0, smoothstep(0.9, 1.15, rc), frontFade);

    // Photon ring hugging the shadow, and the thinner arc under it.
    float ringWidth = max(0.07, 0.7 / max(cells, 1.0));
    float ringOffset = (rc - 1.04) / ringWidth;
    float photon = exp(-ringOffset * ringOffset) * (0.9 + 0.45 * uHover);
    float under = 0.0;
    if (d.y > 0.0) under = smoothstep(1.0, 1.06, rc) * (1.0 - smoothstep(1.08, 1.3, rc)) * 0.6;

    return max(disc, max(photon, under) * mix(beam, 1.0, 0.4));
}

float sceneTone(vec2 q) {
    float s = clamp(uSwallow, 0.0, 1.0);

    vec2 centre;
    float shadow;
    float pull;
    float twist;
    holeState(centre, shadow, pull, twist);

    // Step 1: undo warpLattice to find where this dot is on the screen.
    vec2 dq = q - centre;
    float latticeRadius = max(length(dq), 0.001);
    float edge = shadow + pull * pull / max(shadow, 0.001);
    float r;
    if (latticeRadius < edge) r = latticeRadius * shadow / max(edge, 0.001);
    else r = 0.5 * (latticeRadius + sqrt(max(latticeRadius * latticeRadius - 4.0 * pull * pull, 0.0)));
    vec2 direction = turn(dq / latticeRadius, -windAngle(r, shadow, twist));

    bool inPlate = q.y >= uBand.x && q.y <= uBand.y;

    // Step 2: the page. Each dot keeps the tone of the place it started from (q),
    // so the haze and the plate are dragged along with the lattice. At rest the
    // haze near the hole is looked up closer to the hole, which bends it.
    float outsidePlate = clamp(max(uBand.x - q.y, q.y - uBand.y) / 40.0, 0.0, 1.0);
    float bend = shadow * shadow * 0.8 / max(r, shadow * 0.5 + 0.001);
    bend *= outsidePlate * (1.0 - smoothstep(0.0, 0.3, s));
    float tone = hazeTone(q - direction * bend);

    if (shadow > 0.5) {
        vec2 d = direction * r / shadow;
        float rc = r / shadow;
        float tilt = mix(TILT, 1.0, smoothstep(0.1, 0.7, s));
        float face = (tilt - TILT) / (1.0 - TILT);
        float outer = mix(DISC_OUT, 2.4, smoothstep(0.1, 0.7, s));
        float clock = uTime + uSpin + 14.0 * s * s;

        // Step 3: the hole drains the page around it. At rest that is a soft dark
        // pocket for the disc to glow in. During the swallow only thin spiral lanes
        // of the page survive close to the hole, and right at the shadow nothing does.
        vec2 pocket = vec2(d.x / mix(3.8, 1.0, face), d.y / mix(0.9, 1.0, face));
        float near = 1.0 - smoothstep(1.0, 1.0 + mix(1.3, 0.9, s), length(pocket));
        float winding = 2.2 * log(max(rc, 0.05)) + uTime * 0.08 + 3.0 * s;
        // The lanes only show during the swallow, so at rest they are not worked out.
        float lanes = 0.5;
        if (s > 0.0) lanes = noise(turn(direction, winding) * 2.4 + rc * 0.6 + 31.0);
        float torn = smoothstep(near * 1.1 - 0.25, near * 1.1 + 0.05, lanes);
        float drain = mix(1.0 - near, torn, smoothstep(0.0, 0.3, s));

        // Close to the plate the haze is left alone at rest. It then melts into
        // the plate as it does everywhere else, instead of stopping at a hard line.
        float fromPlate = max(uBand.x - q.y, q.y - uBand.y);
        float untouched = 1.0 - smoothstep(0.0, max(uBand.z, 1.0) * 0.24, fromPlate);
        untouched *= 1.0 - smoothstep(0.0, 0.15, s);
        drain = mix(drain, 1.0, untouched);

        if (rc < 1.0) drain = 0.0;
        tone *= drain;

        // Step 4: the glowing disc on top.
        float flare = 1.0 + 0.6 * sin(3.1415927 * s) + 0.85 * uHover;
        // Past its outer edge the disc gives no light, so it is skipped there.
        float glow = 0.0;
        if (rc < outer) glow = discGlow(d, tilt, outer, clock, shadow / uCell, lanes, smoothstep(0.1, 0.35, s)) * flare;
        tone = max(tone, glow);
    }

    // At rest the plate is always solid, the text sits on it.
    if (inPlate) tone = mix(tone, 1.0, 1.0 - smoothstep(0.0, 0.12, s));

    // The last moment of the swallow leaves nothing but paper.
    tone *= 1.0 - smoothstep(0.9, 0.99, s);
    return clamp(tone, 0.0, 1.0);
}
// ── End of the black hole ──

// The beads chasing the cursor, printed as grid dots. Each bead lights the
// cell it is over, with a little bleed into its neighbours, and each bead
// further down the tail is smaller.
//   f: x, y, size 0..1, unused
float followBoost(vec2 p) {
    float total = 0.0;
    for (int i = 0; i < 5; i++) {
        vec4 f = uFollow[i];
        float size = f.z * (1.0 - float(i) * 0.18);
        vec2 d = p - f.xy;
        float dist2 = dot(d, d);
        total += size * exp(-dist2 / (uCell * uCell * 2.56));
    }
    return min(total, 1.0);
}

float dotRadius(float tone) {
    float radius = sqrt(tone / 3.1415927);
    return radius * (1.0 + 0.29 * smoothstep(0.55, 1.0, tone));
}

void main() {
    vec2 p = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;

    vec2 q = warpLattice(p);
    float c = cos(GRID_ANGLE);
    float s = sin(GRID_ANGLE);
    vec2 grid = vec2(c * q.x - s * q.y, s * q.x + c * q.y) / uCell;
    vec2 cellCenter = floor(grid) + 0.5;
    vec2 centerOnScreen = vec2(c * cellCenter.x + s * cellCenter.y, -s * cellCenter.x + c * cellCenter.y) * uCell;

    float tone = clamp(sceneTone(centerOnScreen), 0.0, 1.0);

    // The beads chasing the cursor. On the dark paper they light the dots
    // up, on the cream plate they dim them. They only live while the screen
    // is not being swallowed.
    float fxGate = 1.0 - smoothstep(0.0, 0.3, uSwallow);
    if (fxGate > 0.001) {
        float plateMask = smoothstep(uBand.x - 3.0, uBand.x + 3.0, centerOnScreen.y)
            * (1.0 - smoothstep(uBand.y - 3.0, uBand.y + 3.0, centerOnScreen.y));
        float fx = followBoost(centerOnScreen) * fxGate;
        tone += fx * mix(1.2 * (1.0 - tone), -0.5 * tone, plateMask);
        tone = clamp(tone, 0.0, 1.0);
    }

    float radius = dotRadius(tone);
    float soft = 0.75 / (uCell * uRatio);
    float ink = 1.0 - smoothstep(radius - soft, radius + soft, length(grid - cellCenter));
    if (tone < 0.004) ink = 0.0;

    float paperStart = uBand.x - uBand.z;
    float paperEnd = uBand.y + uBand.w;
    float paperMix = clamp((p.y - paperStart) / max(paperEnd - paperStart, 1.0), 0.0, 1.0);

    // A post is opening. Its bar appears on the paper while the black hole
    // is still covering the screen. It is printed on the straight grid, the
    // same way it is drawn once the post is open, so nothing jumps then.
    if (uPostBar.w > 0.0) {
        vec4 bar = vec4(uPostBar.x, uPostBar.y, 0.0, uPostBar.z);
        vec2 barGrid = vec2(c * p.x - s * p.y, s * p.x + c * p.y) / uCell;
        vec2 barCell = floor(barGrid) + 0.5;
        vec2 barCenter = vec2(c * barCell.x + s * barCell.y, -s * barCell.x + c * barCell.y) * uCell;
        float barTone = bandTone(barCenter, bar) * uPostBar.w;
        float barRadius = dotRadius(barTone);
        float barInk = 1.0 - smoothstep(barRadius - soft, barRadius + soft, length(barGrid - barCell));
        if (barTone < 0.004) barInk = 0.0;
        ink = max(ink, barInk);

        float barPaperMix = clamp((p.y - bar.x) / max(bar.y + bar.w - bar.x, 1.0), 0.0, 1.0);
        paperMix = mix(paperMix, barPaperMix, uPostBar.w);
    }

    // A covered screen is plain navy, the paper colour of a post, so the
    // colour does not jump when a post opens or closes.
    vec3 paper = mix(mix(SLATE, NAVY, paperMix), NAVY, smoothstep(0.4, 1.0, uSwallow));

    vec3 color = mix(paper, CREAM, ink);
    color += (hash(gl_FragCoord.xy) - 0.5) * GRAIN;
    gl_FragColor = vec4(color, 1.0);
}
`;

type Layout = 'home' | 'strip';

// Where the plate is on screen and how far the dots fade around it, in CSS pixels.
interface Band {
    top: number;
    bottom: number;
    fadeUp: number;
    fadeDown: number;
}

// Where the black hole is on screen, in CSS pixels. Radius 0 means no hole.
interface Hole {
    x: number;
    y: number;
    radius: number;
}

const MAX_PIXEL_RATIO = 2;
const INTRO_MS = 1800;     // dots grow out of the plate when the site first loads
const SWALLOW_MS = 1100;   // the black hole covers the screen
const SWALLOW_SWITCH = 0.75;  // the page changes this far into the swallow, so the post is ready when the screen is covered
const POST_BAR_MS = 250;   // the bar of the post appears on the paper while the screen is still being covered
const POST_TEXT_AT = 0.88; // the text of the post starts to fade in this far into the swallow
const RELEASE_MS = 1400;   // the black hole uncovers the page again. Keep "appear-late" in the CSS as long.
const SLIDE_OUT_MS = 260;  // the old text slides off the plate. Keep "slide-out" in the CSS as long.
const SLIDE_IN_MS = 440;   // the new text slides in. Keep "slide-in" in the CSS as long.
const BAR_MS = 320;        // the bar at the top of a post folds away or grows back
const NEW_PAGE_WAIT_MS = 1500;  // longest wait for a new page before the screen is uncovered anyway
const REST_FRAME_MS = 30;   // at rest the picture is redrawn about 30 times a second
const STRIP_FADE = 2.2;    // fade below a strip, as a multiple of the strip height

// Where the hole rests and how big its dark shadow is, in CSS pixels.
//   band:   { top, bottom, fadeUp, fadeDown } of the cream plate
//   layout: 'home' (plate across the middle, fadeUp is the height of the haze above it)
//           or 'strip' (cream bar at the top of a blog page, fadeUp is 0)
// Return radius 0 for "no hole at rest on this layout".
function placeHole(band: Band, layout: Layout, width: number, height: number): Hole {
    // Blog pages have no room for a hole at rest. The swallow still opens from this point.
    // On a page that is scrolled down the bar is off screen, so the point stays near the top of the window.
    if (layout === 'strip') return { x: width * 0.7, y: Math.max(band.bottom + 70, 70), radius: 0 };

    const radius = Math.min(band.fadeUp * 0.27, width * 0.15);
    let x = width * 0.7;
    if (width < 700) x = width * 0.5;
    return { x, y: band.top - band.fadeUp * 0.53, radius };
}

function readLayout(): Layout {
    const plate = document.querySelector('[data-haze]');
    return plate?.getAttribute('data-haze') === 'strip' ? 'strip' : 'home';
}

function readBand(): Band | null {
    const plate = document.querySelector('[data-haze]');
    if (!plate) return null;

    const rect = plate.getBoundingClientRect();
    if (readLayout() === 'strip') {
        return { top: rect.top, bottom: rect.bottom, fadeUp: 0, fadeDown: rect.height * STRIP_FADE };
    }

    return {
        top: rect.top,
        bottom: rect.bottom,
        fadeUp: rect.top,
        fadeDown: window.innerHeight - rect.bottom,
    };
}

// The bar of a post, if a post is in the document.
function readPostBar(): Band | null {
    const bar = document.querySelector('[data-haze="strip"]');
    if (!bar) return null;

    const rect = bar.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, fadeUp: 0, fadeDown: rect.height * STRIP_FADE };
}

function mix(from: number, to: number, amount: number) {
    return from + (to - from) * amount;
}

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value));
}

// Starts slow, speeds up, ends slow.
function ease(amount: number) {
    return amount * amount * (3 - 2 * amount);
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) return null;

    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;

    return shader;
}

function createProgram(gl: WebGLRenderingContext) {
    const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vertexShader || !fragmentShader || !program) return null;

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

    return program;
}

export function Halftone() {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // Without WebGL the page keeps its plain CSS background.
        const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
        if (!gl) return;
        // The dot grid needs exact numbers. A graphics chip that cannot do
        // them would draw a broken picture, so it gets the plain background too.
        const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
        if (!precision || precision.precision === 0) return;
        const program = createProgram(gl);
        if (!program) return;
        gl.useProgram(program);

        // One big triangle that covers the whole canvas.
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, 'aPosition');
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

        const uSize = gl.getUniformLocation(program, 'uSize');
        const uRatio = gl.getUniformLocation(program, 'uRatio');
        const uTime = gl.getUniformLocation(program, 'uTime');
        const uCell = gl.getUniformLocation(program, 'uCell');
        const uBand = gl.getUniformLocation(program, 'uBand');
        const uHole = gl.getUniformLocation(program, 'uHole');
        const uSwallow = gl.getUniformLocation(program, 'uSwallow');
        const uPostBar = gl.getUniformLocation(program, 'uPostBar');
        const uPointer = gl.getUniformLocation(program, 'uPointer');
        const uHover = gl.getUniformLocation(program, 'uHover');
        const uSpin = gl.getUniformLocation(program, 'uSpin');
        const uFollow = gl.getUniformLocation(program, 'uFollow');

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        let band: Band = readBand() ?? { top: -2, bottom: -1, fadeUp: 0, fadeDown: 0 };
        let lastLayout = readLayout();
        let startTime = -1;
        let lastDrawn = '';
        let lastPaint = 0;
        let isPainting = false;
        let isLoaded = false;

        // What the black hole is doing to the screen.
        //   rest:    nothing
        //   swallow: growing until it covers the screen (a post is opening)
        //   fold:    the bar of a post folds away (a post is closing)
        //   covered: the screen is covered while the page changes
        //   release: shrinking back to its place (a post was closed)
        let step: 'rest' | 'swallow' | 'fold' | 'covered' | 'release' = 'rest';
        let stepStart = 0;

        // Tells the link that the page can change now.
        let whenCovered: (() => void) | null = null;

        // Between the one-screen pages the text slides across the screen:
        // which way it goes, the timer that drives it, and whether the
        // current change of the page is a slide.
        let slideDirection: 'forward' | 'back' = 'forward';
        let slideTimer = 0;
        let slideOut = false;

        // While a link of ours changes the page: whether the new page is a
        // post, and whether it is in the document yet. The watcher below
        // notices the moment the page's elements are replaced.
        let newPageIsPost = false;
        let isAwaitingNewPage = false;
        let awaitedSince = 0;
        let newPageIsInDocument = false;
        const pageWatcher = new MutationObserver(() => {
            newPageIsInDocument = true;
        });

        // When the bar of an opening post started to appear. -1 when it has not.
        let postBarStart = -1;


        // How much of the bar at the top of a post is showing, 0 to 1.
        let barFrom = 1;
        let barTo = 1;
        let barStart = 0;

        const startBar = (from: number, to: number) => {
            barFrom = from;
            barTo = to;
            barStart = performance.now();
        };

        const pageCanChange = () => {
            whenCovered?.();
            whenCovered = null;
        };

        setPageSwallower({
            cover: (opensPost: boolean) => {
                // No animation for people who asked for less motion.
                if (reducedMotion) return Promise.resolve();

                const now = performance.now();

                // The hole may still be shrinking after a post was closed.
                // How much of the screen it covers right now, 0 to 1.
                let covered = 0;
                if (step === 'release') covered = 1 - clamp01((now - stepStart) / RELEASE_MS);

                document.documentElement.classList.remove('releasing');

                const content = document.querySelector('.content');
                newPageIsInDocument = false;
                if (content) pageWatcher.observe(content, { childList: true, subtree: true });

                const isStrip = readLayout() === 'strip';
                const screenIsBeingCovered = step === 'swallow' || step === 'fold' || step === 'covered';

                // Between the one-screen pages the text slides across the
                // screen. The plate is the same shape on all of them, so the
                // cream band and the hole above it stay exactly where they are.
                const slides = !isStrip && !opensPost && !screenIsBeingCovered;
                if (slides) {
                    // Going home from the list of writings slides the other way.
                    slideDirection = document.querySelector('.plate-list') !== null ? 'back' : 'forward';
                    slideOut = true;
                    const root = document.documentElement;
                    root.classList.remove('slide-out-forward', 'slide-out-back', 'slide-in-forward', 'slide-in-back');
                    root.classList.add(`slide-out-${slideDirection}`);
                    window.clearTimeout(slideTimer);
                    slideTimer = window.setTimeout(pageCanChange, SLIDE_OUT_MS);
                    return new Promise<void>((resolve) => {
                        whenCovered = resolve;
                    });
                }

                document.documentElement.classList.add('swallowed');

                if (isStrip) {
                    // A post has no black hole on screen. Below its bar it is
                    // bare paper already, the same as a covered screen, so
                    // only the bar has to go.
                    step = 'fold';
                    stepStart = now;
                    startBar(1, 0);
                } else if (opensPost) {
                    // Carry on from where the hole is, so it does not jump.
                    step = 'swallow';
                    stepStart = now - covered * SWALLOW_MS;
                } else if (step === 'covered') {
                    // A click while the screen was already being covered: the
                    // page changes behind it, and the screen is let go after.
                    window.clearTimeout(slideTimer);
                    slideTimer = window.setTimeout(pageCanChange, 150);
                }
                // Any other step still in flight ('swallow' or 'fold') lets
                // the page change on its own when it finishes.

                return new Promise<void>((resolve) => {
                    whenCovered = resolve;
                });
            },
            uncover: (isPost: boolean) => {
                const root = document.documentElement;

                // After a slide the new page is already in the document, so
                // its text is let straight in from the other side.
                if (slideOut) {
                    slideOut = false;
                    window.clearTimeout(slideTimer);
                    root.classList.remove('swallowed', 'slide-out-forward', 'slide-out-back');
                    root.classList.add(`slide-in-${slideDirection}`);
                    slideTimer = window.setTimeout(() => {
                        root.classList.remove('slide-in-forward', 'slide-in-back');
                    }, SLIDE_IN_MS);
                    return;
                }

                if (reducedMotion) {
                    root.classList.remove('swallowed');
                    return;
                }

                // The new page may take a moment to appear in the document.
                // The drawing loop below shows it as soon as it is there.
                newPageIsPost = isPost;
                isAwaitingNewPage = true;
                awaitedSince = performance.now();
            },
        });

        // Shows a post that was just opened. We are inside the black hole
        // now: the post appears on the bare paper and its bar grows in.
        const showPost = (barIsThere: boolean) => {
            step = 'rest';
            if (barIsThere) startBar(1, 1);
            else startBar(0, 1);
            document.documentElement.classList.remove('swallowed');
        };

        // Shows the page a post was closed to. The hole starts out covering
        // the screen and shrinks to its place. The text waits for it, see
        // "releasing" in the CSS.
        const releasePage = (now: number) => {
            step = 'release';
            stepStart = now;
            startBar(1, 1);
            document.documentElement.classList.add('releasing');
            document.documentElement.classList.remove('swallowed');
        };

        // The pointer, smoothed so the glow trails behind it.
        const pointer = { x: 0, y: 0, strength: 0 };
        const pointerTarget = { x: 0, y: 0, strength: 0 };

        // The pointer over the hole feeds it: how much (0 to 1, smoothed)
        // and the extra seconds of spin it has given the disc.
        let hover = 0;
        let spin = 0;
        let lastTime = 0;

        // The beads that chase the cursor. Each eases toward it with its
        // own lag, so they trail behind like a little comet, and they
        // dissolve when the cursor rests.
        const FOLLOWER_LAG_MS = [40, 80, 130, 190, 260];
        const followers = FOLLOWER_LAG_MS.map(() => ({ x: 0, y: 0 }));
        let followStrength = 0;
        let lastPointerMove = 0;

        const onPointerMove = (event: PointerEvent) => {
            pointerTarget.x = event.clientX;
            pointerTarget.y = event.clientY;
            pointerTarget.strength = 1;
            lastPointerMove = performance.now();
            // A fresh cursor: the beads start where it is, not at the corner.
            if (followStrength < 0.01) {
                followers.forEach((bead) => {
                    bead.x = event.clientX;
                    bead.y = event.clientY;
                });
            }
        };
        const onPointerLeave = () => {
            pointerTarget.strength = 0;
        };
        // A finger that lifts off the screen is gone. A mouse button that is
        // let go is still there.
        const onPointerUp = (event: PointerEvent) => {
            if (event.pointerType !== 'mouse') pointerTarget.strength = 0;
        };

        if (!reducedMotion) {
            window.addEventListener('pointermove', onPointerMove, { passive: true });
            window.addEventListener('pointerup', onPointerUp);
            document.documentElement.addEventListener('pointerleave', onPointerLeave);
        }

        let frameId = 0;

        const drawFrame = (now: number) => {
            frameId = requestAnimationFrame(drawFrame);
            if (startTime < 0) startTime = now;

            // Keep the drawing size the same as the size on screen.
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
            const pixelWidth = Math.round(width * ratio);
            const pixelHeight = Math.round(height * ratio);
            if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
                canvas.width = pixelWidth;
                canvas.height = pixelHeight;
                gl.viewport(0, 0, pixelWidth, pixelHeight);
            }

            // While the screen is being covered the old page is what gets
            // swallowed, even if the new page is in the document already.
            const layout = step === 'swallow' ? lastLayout : readLayout();
            const measured = readBand();

            // The text only rises into place when the site first loads. After
            // that the transitions bring it in. See "loaded" in the CSS.
            if (!isLoaded && now - startTime > INTRO_MS) {
                isLoaded = true;
                document.documentElement.classList.add('loaded');
            }

            // The page changed without a link of ours, with the browser's
            // back button for example.
            const layoutChanged = layout !== lastLayout;
            if (layoutChanged && step === 'rest' && !reducedMotion) {
                if (layout === 'home') {
                    // Out of a post: cover the screen at once and let it go.
                    releasePage(now);
                } else {
                    // Into a post: its bar grows in.
                    startBar(0, 1);
                }
            }

            // A link of ours changed the page. Show the new page once it is
            // in the document. If it never arrives, stop waiting after a
            // while and show what is there.
            const newPageIsHere = newPageIsInDocument || now - awaitedSince > NEW_PAGE_WAIT_MS;

            // A post is opening and it is in the document already. Its bar
            // appears on the paper while the black hole finishes covering
            // the screen, and its text starts to fade in at the very end.
            // That way the screen is never empty.
            let postBarAmount = 0;
            let postBar: Band | null = null;
            const isCoveringForPost = (step === 'swallow' || step === 'covered') && newPageIsPost;
            if (isCoveringForPost && isAwaitingNewPage && newPageIsHere) {
                postBar = readPostBar();
            }
            if (postBar) {
                if (postBarStart < 0) postBarStart = now;
                postBarAmount = clamp01((now - postBarStart) / POST_BAR_MS);

                const textCanShow = step === 'covered' || now - stepStart >= SWALLOW_MS * POST_TEXT_AT;
                if (textCanShow) document.documentElement.classList.remove('swallowed');
            }

            const isStillCovering = step === 'swallow' || step === 'fold';
            const barIsStillAppearing = postBar !== null && postBarAmount < 1;
            if (isAwaitingNewPage && newPageIsHere && !isStillCovering && !barIsStillAppearing) {
                isAwaitingNewPage = false;
                pageWatcher.disconnect();
                postBarStart = -1;
                if (step === 'covered' && newPageIsPost) showPost(postBar !== null);
                else if (step === 'covered') releasePage(now);
                else document.documentElement.classList.remove('swallowed');
            }

            // How much of the screen the black hole has swallowed, 0 to 1.
            let swallow = 0;
            if (step === 'swallow') {
                swallow = clamp01((now - stepStart) / SWALLOW_MS);
                if (swallow >= SWALLOW_SWITCH) pageCanChange();
                if (swallow >= 1) step = 'covered';
            } else if (step === 'fold') {
                if (now - stepStart >= BAR_MS) {
                    step = 'covered';
                    pageCanChange();
                }
            } else if (step === 'release') {
                swallow = 1 - clamp01((now - stepStart) / RELEASE_MS);
                if (swallow <= 0) {
                    step = 'rest';
                    document.documentElement.classList.remove('releasing');
                }
            }
            if (step === 'covered') swallow = 1;

            // Follow the plate. While the screen is being covered it stays
            // where it was, so the old page is what gets swallowed.
            if (measured && step !== 'swallow') band = measured;
            lastLayout = layout;

            // On first load the dots grow outwards from the plate.
            const intro = reducedMotion ? 1 : ease(clamp01((now - startTime) / INTRO_MS));

            // The bar of a post can be folded away: it gets shorter, and its
            // fade with it.
            let bar = 1;
            if (layout === 'strip' && !reducedMotion) {
                bar = mix(barFrom, barTo, ease(clamp01((now - barStart) / BAR_MS)));
            }

            const shownBand: Band = {
                top: band.top,
                bottom: band.top + (band.bottom - band.top) * bar,
                fadeUp: band.fadeUp * intro,
                fadeDown: band.fadeDown * intro * bar,
            };

            const hole = placeHole(shownBand, layout, width, height);

            pointer.x = mix(pointer.x, pointerTarget.x, 0.14);
            pointer.y = mix(pointer.y, pointerTarget.y, 0.14);
            pointer.strength = mix(pointer.strength, pointerTarget.strength, 0.08);

            // The pointer over the hole feeds the black hole. While it is
            // fed the disc's clock runs faster, and the seconds it gained
            // stay when the pointer leaves, so the disc never jumps back.
            const dt = Math.min(0.05, lastTime > 0 ? (now - lastTime) / 1000 : 0);
            lastTime = now;
            const fromHole = Math.hypot(pointer.x - hole.x, pointer.y - hole.y);
            const overHole = pointer.strength * clamp01(1 - (fromHole - hole.radius) / (hole.radius * 2.6));
            hover = mix(hover, overHole, 0.12);
            spin += dt * hover * 8;

            // The beads chase the cursor and dissolve when it rests.
            const isChasing = pointerTarget.strength > 0 && now - lastPointerMove < 700;
            followStrength = mix(followStrength, isChasing ? 1 : 0, 1 - Math.exp(-(dt * 1000) / 250));
            FOLLOWER_LAG_MS.forEach((lag, i) => {
                const bead = followers[i];
                const k = 1 - Math.exp(-(dt * 1000) / lag);
                bead.x += (pointerTarget.x - bead.x) * k;
                bead.y += (pointerTarget.y - bead.y) * k;
            });

            // Skip the drawing when the picture would be the same as last time.
            const hazeIsOnScreen = shownBand.bottom + shownBand.fadeDown > 0;
            const isMoving = !reducedMotion && (hazeIsOnScreen || step !== 'rest');
            const drawn = `${pixelWidth} ${pixelHeight} ${shownBand.top} ${shownBand.bottom} ${shownBand.fadeUp} ${shownBand.fadeDown} ${swallow} ${postBarAmount} ${hover.toFixed(3)} ${spin.toFixed(2)} ${followStrength.toFixed(2)}`;
            if (!isMoving && drawn === lastDrawn) return;

            // At rest only the slow haze and the disc move. Every second
            // frame is enough for that and saves battery.
            const isAtRest = step === 'rest' && drawn === lastDrawn;
            if (isAtRest && now - lastPaint < REST_FRAME_MS) return;
            lastPaint = now;
            lastDrawn = drawn;

            gl.uniform2f(uSize, width, height);
            gl.uniform1f(uRatio, ratio);
            gl.uniform1f(uTime, reducedMotion ? 0 : now / 1000);
            gl.uniform1f(uCell, Math.min(11, Math.max(6.5, width / 150)));
            gl.uniform4f(uBand, shownBand.top, shownBand.bottom, shownBand.fadeUp, shownBand.fadeDown);
            gl.uniform3f(uHole, hole.x, hole.y, hole.radius);
            gl.uniform1f(uSwallow, swallow);
            if (postBar) gl.uniform4f(uPostBar, postBar.top, postBar.bottom, postBar.fadeDown, ease(postBarAmount));
            else gl.uniform4f(uPostBar, 0, 0, 0, 0);
            gl.uniform1f(uHover, hover);
            gl.uniform1f(uSpin, spin);
            const followData = new Float32Array(20);
            followers.forEach((f, i) => {
                followData.set([f.x, f.y, followStrength * (1 - i * 0.18), 0], i * 4);
            });
            gl.uniform4fv(uFollow, followData);
            gl.uniform3f(uPointer, pointer.x, pointer.y, pointer.strength);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            // Tells the CSS that the canvas now paints the background.
            if (!isPainting) {
                isPainting = true;
                document.documentElement.classList.add('gl');
            }
        };

        frameId = requestAnimationFrame(drawFrame);

        return () => {
            cancelAnimationFrame(frameId);
            window.clearTimeout(slideTimer);
            pageWatcher.disconnect();
            setPageSwallower(null);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            document.documentElement.removeEventListener('pointerleave', onPointerLeave);
            document.documentElement.classList.remove(
                'gl',
                'swallowed',
                'releasing',
                'loaded',
                'slide-out-forward',
                'slide-out-back',
                'slide-in-forward',
                'slide-in-back',
            );
        };
    }, []);

    return <canvas ref={canvasRef} className="halftone" aria-hidden="true" />;
}
