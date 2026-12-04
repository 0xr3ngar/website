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

// Where the black hole is and how big it is. Both GL programs use this, so
// the splats of the disc and the dots of the page always agree.
const HOLE_STATE = `
const float TILT = 0.09;      // how much of the disc's face we see at rest: 0 = edge on, 1 = face on
const float DISC_OUT = 5.6;   // outer edge of the disc at rest, in shadow radii

vec2 turn(vec2 v, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// Where the hole is and how strong it is for the current uSwallow.
//   centre: centre of the shadow on screen
//   shadow: radius of the dark shadow
//   pull:   how far the page is dragged inward (a radius, always < shadow)
//   twist:  how far the page is wound around the hole, in radians
void holeState(out vec2 centre, out float shadow, out float pull, out float twist) {
    float s = clamp(uSwallow, 0.0, 1.0);

    // The hole dives from its resting place toward the middle of the page.
    vec2 target = mix(uHole.xy, uSize * 0.5, 0.7);
    centre = mix(uHole.xy, target, smoothstep(0.0, 0.8, s));

    // At s = 1 the shadow must reach past the farthest corner of the screen.
    vec2 farCorner = max(centre, uSize - centre);
    float reach = length(farCorner) * 1.05 + 10.0 * uCell;
    float grow = s * s * (0.35 + 0.65 * s);
    shadow = uHole.z + (reach - uHole.z) * grow;

    pull = shadow * 0.9 * smoothstep(0.0, 0.25, s);
    twist = 3.2 * smoothstep(0.0, 0.7, s);
}

// How far the page is wound around the hole at distance r from its centre.
float windAngle(float r, float shadow, float twist) {
    float x = max(r, shadow) / (shadow * 1.8 + 1.0);
    return twist / (1.0 + x * x);
}

// During the swallow the page is dragged into the hole. This is where a
// point of the page shows up on the screen once it has been dragged.
//   q: the point of the page, where it would be without the hole
vec2 draggedOnScreen(vec2 q, vec2 centre, float shadow, float pull, float twist) {
    vec2 dq = q - centre;
    float pageRadius = max(length(dq), 0.001);
    float edge = shadow + pull * pull / max(shadow, 0.001);
    float r;
    if (pageRadius < edge) r = pageRadius * shadow / max(edge, 0.001);
    else r = 0.5 * (pageRadius + sqrt(max(pageRadius * pageRadius - 4.0 * pull * pull, 0.0)));
    vec2 direction = turn(dq / pageRadius, -windAngle(r, shadow, twist));
    return centre + direction * r;
}
`;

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
uniform vec3 uWisps;     // how far the haze reaches, as a share of its length: on average, how much the wisps change that, and at most
uniform vec3 uStripWisps; // the same for the haze under the bar of a post
uniform sampler2D uSplats; // the disc, drawn as splats: brightness in the red channel
uniform float uDiscDetail; // how much of uSplats the disc was drawn in, 0 to 1 across and down
uniform float uAppear;    // the disc fades in when the site first loads: 0 not there yet .. 1 fully there
uniform sampler2D uHaze;   // the haze's wisps, drawn as splats: thicker in green, thinner in blue

const vec3 SLATE = vec3(0.227, 0.251, 0.306);  // #3A404E, paper at the top
const vec3 CREAM = vec3(0.886, 0.847, 0.780);  // #E2D8C7, the only ink
const vec3 NAVY = vec3(0.137, 0.157, 0.212);   // #232836, paper at the bottom

const float GRID_ANGLE = 0.7853982;
const float SPLAT_GAIN = 4.5;   // how quickly the splats of the disc add up to solid cream
const float HAZE_ABOVE = 1.0;   // how quickly the haze above a plate thins out: higher is sooner
const float HAZE_BELOW = 1.32;  // the same below a plate
const float LENSING = 2.0;      // how strongly the hole bends the page around it (the Einstein radius squared, in shadow radii)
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

// The haze's wisps at a point of the page (where it is at rest), from their
// splat picture: 0.5 on average, more where the haze reaches further, less
// where it is thinner.
float wispsAt(vec2 p) {
    vec4 picture = texture2D(uHaze, vec2(p.x / uSize.x, 1.0 - p.y / uSize.y));
    return 0.5 + picture.g - picture.b;
}

// A plate and the haze around it, with no hole. 0 = bare paper, 1 = solid cream.
//   p:     the point of the page
//   band:  plate top, plate bottom, fade length above, fade length below
//   wisps: the haze's wisps there, see wispsAt()
//   shape: how the wisps change the haze, see uWisps
float bandTone(vec2 p, vec4 band, float wisps, vec3 shape) {
    float above = band.x - p.y;
    float below = p.y - band.y;
    bool insidePlate = above <= 0.0 && below <= 0.0;
    if (insidePlate) return 1.0;

    // The wisps make the haze reach further in some places and less far in
    // others, so its edge is wavy instead of a straight line.
    float reach = clamp(shape.x + (wisps - 0.5) * shape.y, 0.25, shape.z);

    float tone;
    if (above > 0.0) {
        tone = pow(clamp(1.0 - above / max(band.z * reach, 1.0), 0.0, 1.0), HAZE_ABOVE);
    } else {
        tone = pow(clamp(1.0 - below / max(band.w * reach, 1.0), 0.0, 1.0), HAZE_BELOW);
    }

    vec2 toPointer = (p - uPointer.xy) / 170.0;
    float glow = uPointer.z * exp(-dot(toPointer, toPointer));
    tone += glow * 0.55 * sqrt(tone) * (1.0 - tone);
    return clamp(tone, 0.0, 1.0);
}

// ── The black hole ──
// "Gargantua": a thin accretion disc seen almost edge-on around a black hole.
// The disc itself is drawn by a second program, as splats (see
// SPLAT_VERTEX_SHADER). This part prints it with the dots, darkens the
// shadow and drags the page around the hole.
// The pointer over it makes the disc spin faster.
//
// The dots always stay on their straight grid. During the swallow it is the
// page that is dragged through them, into the hole.
//
// pageUnderneath(p): which point of the page shows at point p of the screen.
//   At rest that is p itself. During the swallow it is a point further out,
//   wound around the hole, because the page has been dragged in.
//
// sceneTone(q): the tone of point q of the page, as it shows on the screen:
//   0 = bare paper, 1 = solid cream.

${HOLE_STATE}

vec2 pageUnderneath(vec2 p) {
    if (uSwallow <= 0.0) return p;

    vec2 centre;
    float shadow;
    float pull;
    float twist;
    holeState(centre, shadow, pull, twist);

    vec2 d = p - centre;
    float r = max(length(d), 0.001);
    float edge = shadow + pull * pull / max(shadow, 0.001);

    // Outside the shadow a point seen at radius r started out at radius r + pull^2 / r.
    // Inside the shadow the page is only scaled, so the two parts meet at the edge.
    float pageRadius;
    if (r < shadow) pageRadius = r * edge / max(shadow, 0.001);
    else pageRadius = r + pull * pull / r;

    vec2 direction = turn(d / r, windAngle(r, shadow, twist));
    return centre + direction * pageRadius;
}

// The photon ring: a thin bright circle of light that orbits right at the
// edge of the shadow. The side of the disc that comes toward us lights it more.
//   d:     offset from the hole centre in shadow radii (y points down)
//   cells: shadow radius measured in halftone cells
float photonRing(vec2 d, float cells) {
    float rc = length(d);
    float ringWidth = max(0.06, 1.5 / max(cells, 1.0));
    float ringOffset = (rc - 1.03) / ringWidth;
    float leftSide = smoothstep(-1.0, 1.0, -d.x / max(rc, 0.001));
    return exp(-ringOffset * ringOffset) * mix(0.3, 0.6, leftSide);
}

// The light of the disc at a point on the screen: the splat picture plus
// the photon ring.
float discLight(vec2 onScreen, vec2 centre, float shadow) {
    float s = clamp(uSwallow, 0.0, 1.0);
    vec2 d = (onScreen - centre) / shadow;
    vec2 inPicture = clamp(vec2(onScreen.x / uSize.x, 1.0 - onScreen.y / uSize.y), 0.0, 1.0) * uDiscDetail;
    float splats = texture2D(uSplats, inPicture).r;
    float glow = 1.0 - exp(-SPLAT_GAIN * splats);
    // At rest the near side of the disc passes in front of the shadow. Once
    // the swallow is under way that part has fallen in, so the shadow is dark.
    if (length(d) < 1.0) glow *= 1.0 - smoothstep(0.1, 0.35, s);
    float flare = 1.0 + 0.6 * sin(3.1415927 * s);
    return max(glow, photonRing(d, shadow / uCell) * flare * uAppear);
}

float sceneTone(vec2 q) {
    float s = clamp(uSwallow, 0.0, 1.0);

    vec2 centre;
    float shadow;
    float pull;
    float twist;
    holeState(centre, shadow, pull, twist);

    // Step 1: undo pageUnderneath to find where this point shows on the screen.
    vec2 onScreen = draggedOnScreen(q, centre, shadow, pull, twist);
    float r = max(length(onScreen - centre), 0.001);
    vec2 direction = (onScreen - centre) / r;

    // Step 2: the page. Each dot keeps the tone of the place it started from (q),
    // so the haze and the plate are dragged into the hole.
    //
    // At rest the hole's gravity bends the light of the page around it, the
    // way a lens does: each dot shows the page from a little closer to the
    // hole than where the dot is. The top edge of the plate dips into a
    // curve under the hole and the haze bends into arcs around it.
    float bend = LENSING * shadow * shadow / max(r, shadow);
    bend = min(bend, 0.8 * r) * (1.0 - smoothstep(0.0, 0.3, s));
    vec2 seen = q - direction * bend;
    bool inPlate = seen.y >= uBand.x && seen.y <= uBand.y;
    float tone = bandTone(seen, uBand, wispsAt(seen), uWisps);

    if (shadow > 0.5) {
        vec2 d = direction * r / shadow;
        float rc = r / shadow;
        float tilt = mix(TILT, 1.0, smoothstep(0.1, 0.7, s));
        float face = (tilt - TILT) / (1.0 - TILT);

        // Step 3: the hole drains the page around it. At rest that is a soft dark
        // pocket for the disc to glow in. During the swallow only thin spiral lanes
        // of the page survive close to the hole, and right at the shadow nothing does.
        vec2 pocket = vec2(d.x / mix(3.8, 1.0, face), d.y / mix(1.5, 1.0, face));
        float near = 1.0 - smoothstep(1.0, 1.0 + mix(1.3, 0.9, s), length(pocket));
        float winding = 2.2 * log(max(rc, 0.05)) + uTime * 0.08 + 3.0 * s;
        // The lanes only show during the swallow, so at rest they are not worked out.
        float lanes = 0.5;
        if (s > 0.0) lanes = noise(turn(direction, winding) * 2.4 + rc * 0.6 + 31.0);
        float torn = smoothstep(near * 1.1 - 0.25, near * 1.1 + 0.05, lanes);
        float drain = mix(1.0 - near, torn, smoothstep(0.0, 0.3, s));

        // Close to the plate's (bent) edge the haze is left alone at rest. It
        // then melts into the plate along the curve instead of stopping at a
        // hard line.
        float fromPlate = max(uBand.x - seen.y, seen.y - uBand.y);
        float untouched = 1.0 - smoothstep(0.0, max(uBand.z, 1.0) * 0.3, fromPlate);
        untouched *= 1.0 - smoothstep(0.0, 0.15, s);
        drain = mix(drain, 1.0, untouched);

        if (rc < 1.0) drain = 0.0;
        tone *= drain;

        // Step 4: the glowing disc on top. It was drawn as splats into a
        // picture of its own (see SPLAT_VERTEX_SHADER), which is read here at
        // the spot on the screen where this dot sits.
        tone = max(tone, discLight(onScreen, centre, shadow));
    }

    // At rest the plate is always solid, the text sits on it.
    if (inPlate) tone = mix(tone, 1.0, 1.0 - smoothstep(0.0, 0.12, s));

    // The last moment of the swallow leaves nothing but paper.
    tone *= 1.0 - smoothstep(0.9, 0.99, s);
    return clamp(tone, 0.0, 1.0);
}
// ── End of the black hole ──

float dotRadius(float tone) {
    float radius = sqrt(tone / 3.1415927);
    return radius * (1.0 + 0.29 * smoothstep(0.55, 1.0, tone));
}

void main() {
    vec2 p = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;

    // The dot this pixel belongs to, on the straight grid.
    float c = cos(GRID_ANGLE);
    float s = sin(GRID_ANGLE);
    vec2 grid = vec2(c * p.x - s * p.y, s * p.x + c * p.y) / uCell;
    vec2 cellCenter = floor(grid) + 0.5;
    vec2 centerOnScreen = vec2(c * cellCenter.x + s * cellCenter.y, -s * cellCenter.x + c * cellCenter.y) * uCell;

    float tone = clamp(sceneTone(pageUnderneath(centerOnScreen)), 0.0, 1.0);
    float radius = dotRadius(tone);
    float soft = 0.75 / (uCell * uRatio);
    float ink = 1.0 - smoothstep(radius - soft, radius + soft, length(grid - cellCenter));
    // A dot smaller than its soft edge would cover more paper than its
    // tone asks for, so it is made fainter instead.
    ink *= min(1.0, (radius / soft) * (radius / soft));
    if (tone < 0.004) ink = 0.0;

    float paperStart = uBand.x - uBand.z;
    float paperEnd = uBand.y + uBand.w;
    float paperMix = clamp((p.y - paperStart) / max(paperEnd - paperStart, 1.0), 0.0, 1.0);

    // A covered screen is plain navy, the paper colour of a post, so the
    // colour does not jump when a post opens or closes.
    vec3 paper = mix(mix(SLATE, NAVY, paperMix), NAVY, smoothstep(0.4, 1.0, uSwallow));

    // A post is opening. Its bar appears on the paper while the black hole
    // is still covering the screen, printed exactly the way it is drawn once
    // the post is open (the same haze and the same paper), so nothing jumps
    // when the post takes over.
    if (uPostBar.w > 0.0) {
        vec4 bar = vec4(uPostBar.x, uPostBar.y, 0.0, uPostBar.z);
        float barTone = bandTone(centerOnScreen, bar, wispsAt(centerOnScreen), uStripWisps) * uPostBar.w;
        float barRadius = dotRadius(barTone);
        float barInk = 1.0 - smoothstep(barRadius - soft, barRadius + soft, length(grid - cellCenter));
        barInk *= min(1.0, (barRadius / soft) * (barRadius / soft));
        if (barTone < 0.004) barInk = 0.0;
        ink = max(ink, barInk);

        float barPaperMix = clamp((p.y - bar.x) / max(bar.y + bar.w - bar.x, 1.0), 0.0, 1.0);
        paper = mix(paper, mix(SLATE, NAVY, barPaperMix), uPostBar.w);
    }

    vec3 color = mix(paper, CREAM, ink);
    color += (hash(gl_FragCoord.xy) - 0.5) * GRAIN;
    gl_FragColor = vec4(color, 1.0);
}
`;

// ── The disc, as Gaussian splats ──
//
// The accretion disc is a couple of thousand glowing strands of gas. Each
// strand is a Gaussian splat stretched along a short piece of its orbit:
// bright in the middle, fading to nothing at its ends and edges. They orbit
// the hole, the inner ones faster. Each strand is bent by the hole's gravity
// before it is drawn: the far side of the disc shows up as an arc over the
// shadow, and a second, thinner image of it hugs the shadow from below. The
// bending can stretch a strand a lot, so a strand is drawn as a ribbon that
// follows its bent path instead of as one straight ellipse. The side of the
// disc that comes toward us is brighter (Doppler beaming).
//
// The splats are added up into a small picture of their own. The dot program
// above reads that picture and prints it with the same halftone dots as the
// rest of the page. Every splat is blurred by about half a dot first, so even
// the thinnest arc prints as a soft row of dots instead of a jagged line.
//
// Distances inside this program are in units of M, the mass of the hole. The
// shadow has a radius of 3 * sqrt(3) M, and the inner edge of the disc is at 6 M.

const SPLAT_VERTEX_SHADER = `
precision highp float;

attribute vec4 aOrbit;   // radius (M), angle of the strand's middle at time 0 (radians), brightness, height above the disc (M)
attribute vec2 aShape;   // length of the strand (radians of orbit, from end to end), width across it (M, one standard deviation)
attribute vec2 aCorner;  // where this vertex is on the ribbon: along it from -1 (start) to 1 (end), across it -1 or 1

uniform vec2 uSize;      // canvas size in CSS pixels
uniform float uCell;     // distance between dots in CSS pixels
uniform vec3 uHole;      // black hole centre x, centre y, radius of the dark shadow (CSS px)
uniform float uSwallow;  // 0 at rest .. 1 the hole has consumed the whole screen
uniform float uTime;     // seconds
uniform float uSpin;     // extra seconds on the disc's clock, given by the pointer over the hole
uniform float uImage;    // 0: the light that comes straight to us. 1: the light that went around the hole.
uniform float uTexel;    // size of one pixel of the disc's picture, in CSS pixels
uniform float uAppear;   // the disc fades in when the site first loads: 0 not there yet .. 1 fully there

varying vec2 vSpot;      // where this pixel is on the ribbon, in standard deviations along and across it
varying float vBright;   // brightness of the strand at this point

${HOLE_STATE}

const float PI = 3.1415927;
const float SHADOW_M = 5.1961524;  // radius of the shadow, in M
const float INNER_EDGE = 6.0;      // innermost orbit of the disc, in M
const float ORBIT_SPEED = 0.35;    // radians per second at the inner edge: one turn in about 18 seconds
const float BEAMING = 0.6;         // 0: both sides equally bright, 1: full Doppler beaming
const float BLUR = 0.45;           // every strand is blurred by this many dots, so thin arcs print smoothly

// Where a point of the disc shows up on the sky, bent by the hole.
//   position:  the point, in M, with the hole at the middle
//   toViewer:  unit direction from the hole to us
//   screenUp:  unit direction that is "up" on the screen
//   around:    false for the direct image, true for the image whose light
//              went around the far side of the hole
// Returns the point on the sky in M, x to the right and y up.
//
// The direct image uses Beloborodov's formula for bent light,
//   1 - cos(alpha) = (1 - cos(psi)) * (1 - 2M / r),
// where psi is the angle between the point and us, seen from the hole, and
// alpha is the angle at which the light leaves the point. The light then
// passes the hole at a distance b = r * sin(alpha) / sqrt(1 - 2M / r).
// The second image is squeezed into a thin band just outside the shadow,
// on the opposite side of the hole.
vec2 skyPosition(vec3 position, vec3 toViewer, vec3 screenUp, bool around) {
    float radius = length(position);
    float cosPsi = dot(position, toViewer) / radius;

    // The direction on the sky from the hole to the point.
    vec3 sideways = position - dot(position, toViewer) * toViewer;
    vec2 direction = vec2(sideways.x, dot(sideways, screenUp));
    float length2 = dot(direction, direction);
    if (length2 > 0.000001) direction /= sqrt(length2);
    else direction = vec2(0.0, 1.0);

    float gravity = 1.0 - 2.0 / radius;
    if (!around) {
        float cosAlpha = 1.0 - (1.0 - cosPsi) * gravity;
        float sinAlpha = sqrt(max(1.0 - cosAlpha * cosAlpha, 0.0));
        return direction * radius * sinAlpha / sqrt(gravity);
    }

    float psiAround = 2.0 * PI - acos(clamp(cosPsi, -1.0, 1.0));
    float b = SHADOW_M + 1.5 * exp(-(psiAround - PI) * 1.4) * (1.0 - 3.0 / radius);
    return -direction * b;
}

void main() {
    float s = clamp(uSwallow, 0.0, 1.0);

    vec2 centre;
    float shadow;
    float pull;
    float twist;
    holeState(centre, shadow, pull, twist);
    float pixelsPerM = shadow / SHADOW_M;

    // How we see the disc. At rest it is almost edge on. During the swallow
    // it tips toward us, shrinks, falls inward and spins up.
    float tilt = mix(TILT, 1.0, smoothstep(0.1, 0.7, s));
    float face = (tilt - TILT) / (1.0 - TILT);
    float outer = mix(DISC_OUT, 2.4, smoothstep(0.1, 0.7, s)) * SHADOW_M;
    float clock = uTime + uSpin + 14.0 * s * s;
    float flare = 1.0 + 0.6 * sin(PI * s);

    vec3 toViewer = vec3(0.0, tilt, sqrt(1.0 - tilt * tilt));
    vec3 screenUp = vec3(0.0, sqrt(1.0 - tilt * tilt), -tilt);

    // Where this point of the strand is now. Inner orbits are faster
    // (Kepler's third law).
    float radius = INNER_EDGE + (aOrbit.x - INNER_EDGE) * (1.0 - 0.45 * smoothstep(0.05, 0.8, s));
    float middleAngle = aOrbit.y - ORBIT_SPEED * pow(radius / INNER_EDGE, -1.5) * clock;
    float angle = middleAngle + aCorner.x * 0.5 * aShape.x;
    vec3 outward = vec3(cos(angle), 0.0, sin(angle));
    vec3 along = vec3(sin(angle), 0.0, -cos(angle));
    vec3 lift = vec3(0.0, aOrbit.w, 0.0);
    vec3 position = radius * outward + lift;

    // Where it shows up on the sky, and which way the ribbon runs there.
    bool around = uImage > 0.5;
    vec2 sky = skyPosition(position, toViewer, screenUp, around);
    float stepAngle = max(0.03 * aShape.x, 0.002);
    vec3 ahead = radius * vec3(cos(angle + stepAngle), 0.0, sin(angle + stepAngle)) + lift;
    vec2 tangent = skyPosition(ahead, toViewer, screenUp, around) - sky;
    float tangentLength = length(tangent);
    if (tangentLength > 0.000001) tangent /= tangentLength;
    else tangent = vec2(1.0, 0.0);
    vec2 normal = vec2(-tangent.y, tangent.x);

    // How wide the strand looks across the ribbon: take a small step
    // outward and see how far it moves across. Then blur it.
    float stepOut = 0.04 * radius;
    vec2 outwardOnSky = (skyPosition(position + outward * stepOut, toViewer, screenUp, around) - sky) / stepOut;
    float sharpWidth = abs(dot(outwardOnSky, normal)) * aShape.y * pixelsPerM;
    // Never thinner than about a pixel of the picture either, or it would flicker.
    float blur = max(BLUR * uCell, 0.6 * uTexel);
    float width = sqrt(sharpWidth * sharpWidth + blur * blur);

    // The blur spreads the same light over a wider band, so it gets dimmer.
    float dimming = sharpWidth / width;

    // Doppler beaming: gas coming toward us looks brighter, gas moving away
    // looks dimmer. speed is the orbital speed as a fraction of light speed.
    float speed = sqrt(1.0 / (radius - 2.0));
    float lorentz = 1.0 / sqrt(1.0 - speed * speed);
    float shift = sqrt(1.0 - 2.0 / radius) / (lorentz * (1.0 - speed * dot(along, toViewer)));
    float beam = mix(1.0, shift * shift * shift, BEAMING);

    float brightness = aOrbit.z * beam * flare * dimming * uAppear;

    // The image that went around the hole is fainter, except behind the
    // hole, where both images line up.
    if (around) {
        float psiAround = 2.0 * PI - acos(clamp(dot(position, toViewer) / length(position), -1.0, 1.0));
        brightness *= 0.35 + 0.65 * exp(-(psiAround - PI) * 2.0);
    }

    // The disc fades out at its outer edge.
    brightness *= 1.0 - smoothstep(outer * 0.55, outer, radius);

    // During the swallow: seen face on, the disc breaks into two spiral
    // arms, and the gas in front of the shadow is the first to fall in.
    float arms = 0.5 + 0.5 * cos(2.0 * angle + 6.0 * log(radius));
    brightness *= mix(1.0, smoothstep(0.15, 0.85, arms), face);
    bool inFrontOfShadow = position.z > 0.0 && length(sky) < 1.15 * SHADOW_M;
    if (inFrontOfShadow) brightness *= 1.0 - smoothstep(0.1, 0.35, s);

    vBright = brightness;
    vSpot = aCorner * 3.0;

    // A strand too faint to see is not drawn at all.
    if (shadow < 0.5 || brightness < 0.002) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    // Move this vertex out to the ribbon's edge, three standard deviations
    // from its middle line. Then to the screen (y down) and to clip space.
    vec2 point = sky * pixelsPerM + aCorner.y * 3.0 * width * normal;
    vec2 onScreen = centre + vec2(point.x, -point.y);
    gl_Position = vec4(onScreen.x / uSize.x * 2.0 - 1.0, 1.0 - onScreen.y / uSize.y * 2.0, 0.0, 1.0);
}
`;

const SPLAT_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vSpot;
varying float vBright;

const float SPLAT_SCALE = 0.35;   // keeps the sum of many splats inside the 0..1 a picture can hold

void main() {
    float falloff = exp(-0.5 * dot(vSpot, vSpot));
    gl_FragColor = vec4(vBright * falloff * SPLAT_SCALE, 0.0, 0.0, 1.0);
}
`;

// ── The haze, as Gaussian splats ──
//
// The wavy edge of the haze comes from a couple of hundred large, soft
// splats that drift slowly across the screen, each wandering and fading in
// and out on its own, so the haze idles. They are added up in a small
// picture of their own: splats that push the haze further out into its green
// channel, splats that pull it back into its blue channel. They are so soft
// that a picture with one pixel for every 8 CSS pixels holds them fine, and
// that keeps them cheap. The picture always shows the page at rest: during
// the swallow the dot program reads it at the spot the page was dragged from.

const HAZE_VERTEX_SHADER = `
precision highp float;

attribute vec4 aCloud;   // x and y at time 0 (0 to 1 across the area they drift in), width and height (CSS px, one standard deviation)
attribute vec2 aPush;    // strength (above 0: more haze, below 0: less), drift speed (1 = normal)
attribute vec2 aCorner;  // which corner of the splat's square: -1 or 1 on each axis

uniform vec2 uSize;
uniform float uTime;

varying vec2 vSpot;
varying float vPush;

const vec2 DRIFT = vec2(4.0, -0.5);   // CSS pixels per second: to the right, a little upward
const float WANDER = 90.0;            // how far each splat wanders off its path, in CSS pixels
const float WANDER_SPEED = 0.16;      // how fast it wanders, in radians per second
const float TAU = 6.2831853;
const float MARGIN = 600.0;           // the splats drift in an area this much bigger than the screen on every side, so they never pop in

void main() {
    // Drift, and come back in on the other side.
    vec2 area = uSize + 2.0 * MARGIN;
    vec2 start = aCloud.xy * area;
    vec2 q = mod(start + DRIFT * aPush.y * uTime, area) - MARGIN;

    // Idle: each splat also wanders around its path on its own, and slowly
    // gets stronger and weaker. Every splat has its own timing, so together
    // they move in a pattern that never repeats.
    float phaseA = TAU * fract(aCloud.x * 91.7 + aCloud.y * 47.3);
    float phaseB = TAU * fract(aCloud.x * 13.1 + aCloud.y * 77.9);
    float phaseC = TAU * fract(aCloud.x * 57.3 + aCloud.y * 21.7);
    float t = uTime * WANDER_SPEED * aPush.y;
    q += WANDER * vec2(
        sin(t + phaseA) + 0.5 * sin(1.7 * t + phaseB),
        0.6 * (sin(0.8 * t + phaseB) + 0.5 * sin(2.3 * t + phaseC))
    );
    float breathe = 0.5 + 0.5 * sin(0.9 * t + phaseC);

    // The same number of splats covers a phone and a big screen, so on a
    // small screen each one counts for less.
    float density = (area.x * area.y) / ((1440.0 + 2.0 * MARGIN) * (900.0 + 2.0 * MARGIN));
    vPush = aPush.x * sqrt(density) * breathe;
    vSpot = aCorner * 3.0;

    vec2 corner = q + aCorner * 3.0 * aCloud.zw;
    gl_Position = vec4(corner.x / uSize.x * 2.0 - 1.0, 1.0 - corner.y / uSize.y * 2.0, 0.0, 1.0);
}
`;

const HAZE_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vSpot;
varying float vPush;

void main() {
    float falloff = exp(-0.5 * dot(vSpot, vSpot));
    gl_FragColor = vec4(0.0, max(vPush, 0.0) * falloff, max(-vPush, 0.0) * falloff, 1.0);
}
`;

// One soft splat of the haze.
interface HazeSplat {
    x: number;          // 0 to 1 across the area the haze drifts in
    y: number;          // 0 to 1 down it
    width: number;      // CSS px, one standard deviation
    height: number;     // CSS px, one standard deviation
    push: number;       // above 0: more haze, below 0: less
    speed: number;      // 1 = normal drift
}

const HAZE_SPLAT_COUNT = 260;
const HAZE_FLOATS_PER_VERTEX = 8;   // aCloud (4), aPush (2), aCorner (2)

function makeHazeSplats(): HazeSplat[] {
    const random = makeRandom(2203);
    const splats: HazeSplat[] = [];
    for (let i = 0; i < HAZE_SPLAT_COUNT; i++) {
        const size = 0.5 + random();
        splats.push({
            x: random(),
            y: random(),
            width: 150 * size,
            height: 52 * size * (0.7 + 0.6 * random()),
            push: (i % 2 === 0 ? 1 : -1) * (0.1 + 0.08 * random()),
            speed: 0.7 + 0.6 * random(),
        });
    }
    return splats;
}

const SQUARE_CORNERS = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
];

// Turns each haze splat into a square of 4 vertices and 2 triangles.
function makeHazeGeometry(splats: HazeSplat[]) {
    const vertices = new Float32Array(splats.length * 4 * HAZE_FLOATS_PER_VERTEX);
    const indices = new Uint16Array(splats.length * 6);

    for (let i = 0; i < splats.length; i++) {
        const splat = splats[i];
        for (let c = 0; c < 4; c++) {
            const at = (i * 4 + c) * HAZE_FLOATS_PER_VERTEX;
            vertices[at] = splat.x;
            vertices[at + 1] = splat.y;
            vertices[at + 2] = splat.width;
            vertices[at + 3] = splat.height;
            vertices[at + 4] = splat.push;
            vertices[at + 5] = splat.speed;
            vertices[at + 6] = SQUARE_CORNERS[c][0];
            vertices[at + 7] = SQUARE_CORNERS[c][1];
        }
        const first = i * 4;
        indices.set([first, first + 1, first + 2, first, first + 2, first + 3], i * 6);
    }

    return { vertices, indices };
}

// One strand of gas in the disc, before it is turned into vertices.
interface DiscStrand {
    radius: number;      // M
    angle: number;       // radians: where its middle is at time 0
    brightness: number;
    height: number;      // M above or below the middle of the disc
    arc: number;         // radians of orbit it covers, from end to end
    width: number;       // M across the orbit, one standard deviation
}

// A random number generator with a fixed seed (mulberry32), so the disc
// looks the same on every visit. Returns numbers from 0 to 1.
function makeRandom(seed: number) {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// How brightly the disc glows at a radius (M): brightest near the inner
// edge, fading outward, with two dark gaps like the rings of Saturn.
function discBrightness(radius: number) {
    const innerEdge = Math.min(1, Math.max(0, (radius - 6) / 1.2));
    const falloff = Math.pow(6 / radius, 1.5);
    const gapA = 1 - 0.7 * Math.exp(-(((radius - 11.5) / 0.9) ** 2));
    const gapB = 1 - 0.6 * Math.exp(-(((radius - 18) / 1.4) ** 2));
    return Math.sqrt(innerEdge) * falloff * gapA * gapB;
}

const STRAND_COUNT = 1400;     // bright strands of gas
const DUST_COUNT = 600;        // faint, wide strands that fill the gaps
const DISC_INNER = 6.2;        // M
const DISC_REACH = 27;         // M from the inner edge to the outer edge
const RIBBON_SEGMENTS = 8;     // straight pieces a strand is drawn with

function makeDiscStrands(): DiscStrand[] {
    const random = makeRandom(1307);
    const strands: DiscStrand[] = [];

    // A bell-shaped random number, mostly between -2 and 2.
    const randomNormal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

    for (let i = 0; i < STRAND_COUNT; i++) {
        const radius = DISC_INNER + DISC_REACH * Math.pow(random(), 1.7);
        strands.push({
            radius,
            angle: random() * Math.PI * 2,
            brightness: discBrightness(radius) * (0.3 + 1.4 * random() * random()),
            height: randomNormal() * 0.008 * radius,
            arc: (2.5 + 4 * random()) / radius,
            width: 0.12 + 0.3 * random(),
        });
    }

    for (let i = 0; i < DUST_COUNT; i++) {
        const radius = DISC_INNER + DISC_REACH * Math.pow(random(), 1.2);
        strands.push({
            radius,
            angle: random() * Math.PI * 2,
            brightness: discBrightness(radius) * 0.25,
            height: randomNormal() * 0.01 * radius,
            arc: (3 + 7 * random()) / radius,
            width: 0.4 + 0.5 * random(),
        });
    }

    return strands;
}

const FLOATS_PER_VERTEX = 8;   // aOrbit (4), aShape (2), aCorner (2)

// Turns each strand into a ribbon: RIBBON_SEGMENTS + 1 pairs of vertices
// from one end to the other, and two triangles between each pair.
function makeStrandGeometry(strands: DiscStrand[]) {
    const verticesPerStrand = (RIBBON_SEGMENTS + 1) * 2;
    const vertices = new Float32Array(strands.length * verticesPerStrand * FLOATS_PER_VERTEX);
    const indices = new Uint16Array(strands.length * RIBBON_SEGMENTS * 6);

    let vertex = 0;
    let index = 0;
    for (const strand of strands) {
        const first = vertex;
        for (let k = 0; k <= RIBBON_SEGMENTS; k++) {
            const alongRibbon = -1 + (2 * k) / RIBBON_SEGMENTS;
            for (const acrossRibbon of [-1, 1]) {
                const at = vertex * FLOATS_PER_VERTEX;
                vertices[at] = strand.radius;
                vertices[at + 1] = strand.angle;
                vertices[at + 2] = strand.brightness;
                vertices[at + 3] = strand.height;
                vertices[at + 4] = strand.arc;
                vertices[at + 5] = strand.width;
                vertices[at + 6] = alongRibbon;
                vertices[at + 7] = acrossRibbon;
                vertex++;
            }
        }

        for (let k = 0; k < RIBBON_SEGMENTS; k++) {
            const a = first + k * 2;
            indices.set([a, a + 1, a + 3, a, a + 3, a + 2], index);
            index += 6;
        }
    }

    return { vertices, indices };
}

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
const APPEAR_DELAY_MS = 150; // the disc starts to fade in this long after the first frame
const APPEAR_MS = 1600;    // and takes this long
const APPEAR_SPIN = 9;     // at first its gas turns this many times faster than normal
const SWALLOW_MS = 1100;   // the black hole covers the screen
const SWALLOW_SWITCH = 0.75;  // the page changes this far into the swallow, so the post is ready when the screen is covered
const POST_BAR_MS = 250;   // the bar of the post appears on the paper while the screen is still being covered
const POST_TEXT_AT = 0.88; // the text of the post starts to fade in this far into the swallow
const RELEASE_MS = 1400;   // the black hole uncovers the page again. Keep "appear-late" in the CSS as long.
const SLIDE_OUT_MS = 260;  // the old text slides off the plate. Keep "slide-out" in the CSS as long.
const SLIDE_IN_MS = 440;   // the new text slides in. Keep "slide-in" in the CSS as long.
const BAR_MS = 320;        // the bar at the top of a post folds away or grows back
const NEW_PAGE_WAIT_MS = 1500;  // longest wait for a new page before the screen is uncovered anyway
const HOVER_SPEED = 6;       // the disc spins this many times faster with the pointer on it
const REST_FRAME_MS = 30;   // at rest the picture is redrawn about 30 times a second
const STRIP_FADE = 2.2;     // fade below the bar of a post, as a multiple of the bar's height
const HOME_REACH = 0.5;     // on the home page the haze reaches about half of the way to the edge of the screen,
const HOME_WISPS = -1.6;    // and the wisps change that by this much (thicker wisps make it shorter there)
const STRIP_REACH = 0.62;   // under the bar of a post it reaches less far on average,
const STRIP_WISPS = 1.6;    // the wisps change that by this much,
const STRIP_LONGEST = 1.1;  // and it never reaches further than this, so it stays clear of the title

const DOT_PER_WIDTH = 375;  // the dots are 1/375 of the screen's width apart,
const DOT_MIN = 2.6;        // but no closer than this (CSS px)
const DOT_MAX = 4.4;        // and no further apart than this.
const DOT_MIN_DEVICE = 5;   // On a screen with big pixels they stay at least 5 of its pixels apart, or they would blur into grey.

const SPLAT_RESOLUTION = 0.75;  // the picture of the disc has 3 pixels for every 4 CSS pixels of the screen
const MIN_DISC_DETAIL = 0.15;   // during the swallow the disc's picture shrinks to no less than this
const HAZE_RESOLUTION = 0.125;  // the picture of the haze has 1 pixel for every 8 CSS pixels

// Where the hole rests and how big its dark shadow is, in CSS pixels.
//   band:   { top, bottom, fadeUp, fadeDown } of the cream plate
//   layout: 'home' (plate across the middle, fadeUp is the height of the haze above it)
//           or 'strip' (cream bar at the top of a blog page, fadeUp is 0)
// Return radius 0 for "no hole at rest on this layout".
function placeHole(band: Band, layout: Layout, width: number, height: number): Hole {
    // Blog pages have no room for a hole at rest. The swallow still opens from this point.
    // On a page that is scrolled down the bar is off screen, so the point stays near the top of the window.
    if (layout === 'strip') return { x: width * 0.7, y: Math.max(band.bottom + 70, 70), radius: 0 };

    // The bent light of the far side of the disc reaches about 2.5 shadow
    // radii above the middle, so the hole sits low enough for all of it to fit.
    const radius = Math.min(band.fadeUp * 0.22, width * 0.15);
    let x = width * 0.7;
    if (width < 700) x = width * 0.5;
    return { x, y: band.top - band.fadeUp * 0.4, radius };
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

// attributes: the program's attributes, in the order of their locations 0, 1, 2...
function createProgram(gl: WebGLRenderingContext, vertexSource: string, fragmentSource: string, attributes: string[]) {
    const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    if (!vertexShader || !fragmentShader || !program) return null;

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    for (let i = 0; i < attributes.length; i++) gl.bindAttribLocation(program, i, attributes[i]);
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
        const program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER, ['aPosition']);
        const splatProgram = createProgram(gl, SPLAT_VERTEX_SHADER, SPLAT_FRAGMENT_SHADER, ['aOrbit', 'aShape', 'aCorner']);
        const hazeProgram = createProgram(gl, HAZE_VERTEX_SHADER, HAZE_FRAGMENT_SHADER, ['aCloud', 'aPush', 'aCorner']);
        if (!program || !splatProgram || !hazeProgram) return;

        // One big triangle that covers the whole canvas.
        const screenTriangle = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, screenTriangle);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

        // The strands of the disc. They never change: the vertex shader moves them.
        const discStrands = makeDiscStrands();
        const splatGeometry = makeStrandGeometry(discStrands);
        const splatVertices = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, splatVertices);
        gl.bufferData(gl.ARRAY_BUFFER, splatGeometry.vertices, gl.STATIC_DRAW);
        const splatIndices = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, splatIndices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, splatGeometry.indices, gl.STATIC_DRAW);

        // The splats of the haze.
        const hazeGeometry = makeHazeGeometry(makeHazeSplats());
        const hazeVertices = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, hazeVertices);
        gl.bufferData(gl.ARRAY_BUFFER, hazeGeometry.vertices, gl.STATIC_DRAW);
        const hazeIndices = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hazeIndices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, hazeGeometry.indices, gl.STATIC_DRAW);

        // The picture the splats are added up in. It is a little smaller
        // than the screen: the dots that print it are much bigger than a pixel.
        const splatTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, splatTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const splatFramebuffer = gl.createFramebuffer();
        let splatWidth = 0;
        let splatHeight = 0;
        let discPictureIsEmpty = false;

        // The picture the haze's splats are added up in.
        const hazeTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, hazeTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const hazeFramebuffer = gl.createFramebuffer();
        let hazeWidth = 0;
        let hazeHeight = 0;

        // Looks up where each uniform of a program is.
        const uniformsOf = (target: WebGLProgram, names: string[]) => {
            const found: Record<string, WebGLUniformLocation | null> = {};
            for (const name of names) found[name] = gl.getUniformLocation(target, name);
            return found;
        };
        const dots = uniformsOf(program, [
            'uSize', 'uRatio', 'uTime', 'uCell', 'uBand', 'uHole', 'uSwallow',
            'uPostBar', 'uPointer', 'uWisps', 'uStripWisps', 'uSplats', 'uHaze', 'uDiscDetail', 'uAppear',
        ]);
        const disc = uniformsOf(splatProgram, [
            'uSize', 'uCell', 'uHole', 'uSwallow', 'uTime', 'uSpin', 'uImage', 'uTexel', 'uAppear',
        ]);
        const haze = uniformsOf(hazeProgram, ['uSize', 'uTime']);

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

        // The pointer over the hole makes the disc spin faster: how close it
        // is (0 to 1, smoothed) and the extra seconds of spin it has given.
        let hover = 0;
        let spin = 0;
        let lastTime = 0;

        const onPointerMove = (event: PointerEvent) => {
            pointerTarget.x = event.clientX;
            pointerTarget.y = event.clientY;
            pointerTarget.strength = 1;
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
                const root = document.documentElement;
                if (textCanShow && root.classList.contains('swallowed')) root.classList.remove('swallowed');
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

            // The hole is placed by the full haze, not the one still growing in,
            // so it is at its final place and size from the first frame.
            const hole = placeHole({ ...shownBand, fadeUp: band.fadeUp }, layout, width, height);

            // When the site first loads the disc fades in while its gas whirls
            // fast and slows down to its normal speed, as if it ignites.
            const appear = reducedMotion ? 1 : ease(clamp01((now - startTime - APPEAR_DELAY_MS) / APPEAR_MS));

            pointer.x = mix(pointer.x, pointerTarget.x, 0.14);
            pointer.y = mix(pointer.y, pointerTarget.y, 0.14);
            pointer.strength = mix(pointer.strength, pointerTarget.strength, 0.08);

            // While the pointer is over the hole the disc's clock runs up to
            // HOVER_SPEED times faster. The seconds it gained stay when the
            // pointer leaves, so the disc never jumps back.
            const dt = Math.min(0.05, lastTime > 0 ? (now - lastTime) / 1000 : 0);
            lastTime = now;
            const fromHole = Math.hypot(pointer.x - hole.x, pointer.y - hole.y);
            const overHole = pointer.strength * clamp01(1 - (fromHole - hole.radius) / (hole.radius * 2.6));
            hover = mix(hover, overHole, 0.12);
            spin += dt * hover * (HOVER_SPEED - 1);
            spin += dt * APPEAR_SPIN * (1 - appear) * (1 - appear);

            // Skip the drawing when the picture would be the same as last time.
            const hazeIsOnScreen = shownBand.bottom + shownBand.fadeDown > 0;
            const isMoving = !reducedMotion && (hazeIsOnScreen || step !== 'rest');
            const drawn = `${pixelWidth} ${pixelHeight} ${shownBand.top} ${shownBand.bottom} ${shownBand.fadeUp} ${shownBand.fadeDown} ${swallow} ${postBarAmount} ${hover.toFixed(3)} ${spin.toFixed(2)}`;
            if (!isMoving && drawn === lastDrawn) return;

            // At rest only the slow haze and the disc move. Every second
            // frame is enough for that and saves battery.
            const isAtRest = step === 'rest' && drawn === lastDrawn;
            if (isAtRest && now - lastPaint < REST_FRAME_MS) return;
            lastPaint = now;
            lastDrawn = drawn;

            const time = reducedMotion ? 0 : now / 1000;
            const cell = Math.max(DOT_MIN_DEVICE / ratio, Math.min(DOT_MAX, Math.max(DOT_MIN, width / DOT_PER_WIDTH)));

            // 1. The splats. They are added up in two pictures of their own:
            // the haze's in a small one, the disc's in a bigger one.
            const newHazeWidth = Math.max(1, Math.round(width * HAZE_RESOLUTION));
            const newHazeHeight = Math.max(1, Math.round(height * HAZE_RESOLUTION));
            if (newHazeWidth !== hazeWidth || newHazeHeight !== hazeHeight) {
                hazeWidth = newHazeWidth;
                hazeHeight = newHazeHeight;
                gl.bindTexture(gl.TEXTURE_2D, hazeTexture);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hazeWidth, hazeHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                gl.bindFramebuffer(gl.FRAMEBUFFER, hazeFramebuffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hazeTexture, 0);
            }
            const newSplatWidth = Math.max(1, Math.round(width * SPLAT_RESOLUTION));
            const newSplatHeight = Math.max(1, Math.round(height * SPLAT_RESOLUTION));
            if (newSplatWidth !== splatWidth || newSplatHeight !== splatHeight) {
                splatWidth = newSplatWidth;
                splatHeight = newSplatHeight;
                gl.bindTexture(gl.TEXTURE_2D, splatTexture);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, splatWidth, splatHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                gl.bindFramebuffer(gl.FRAMEBUFFER, splatFramebuffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, splatTexture, 0);
                discPictureIsEmpty = false;
            }

            // The splats add up where they overlap.
            gl.clearColor(0, 0, 0, 0);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.enableVertexAttribArray(0);
            gl.enableVertexAttribArray(1);
            gl.enableVertexAttribArray(2);

            // The haze's wisps, on every page.
            gl.bindFramebuffer(gl.FRAMEBUFFER, hazeFramebuffer);
            gl.viewport(0, 0, hazeWidth, hazeHeight);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(hazeProgram);
            gl.uniform2f(haze.uSize, width, height);
            gl.uniform1f(haze.uTime, time);
            gl.bindBuffer(gl.ARRAY_BUFFER, hazeVertices);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hazeIndices);
            const hazeStride = HAZE_FLOATS_PER_VERTEX * 4;
            gl.vertexAttribPointer(0, 4, gl.FLOAT, false, hazeStride, 0);
            gl.vertexAttribPointer(1, 2, gl.FLOAT, false, hazeStride, 16);
            gl.vertexAttribPointer(2, 2, gl.FLOAT, false, hazeStride, 24);
            gl.drawElements(gl.TRIANGLES, hazeGeometry.indices.length, gl.UNSIGNED_SHORT, 0);

            // The disc, when the hole is on screen. On a post there is no
            // hole, so its picture is emptied once and then left alone.
            const holeIsShowing = hole.radius > 0.5 || swallow > 0;
            if (holeIsShowing || !discPictureIsEmpty) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, splatFramebuffer);
                gl.viewport(0, 0, splatWidth, splatHeight);
                gl.clear(gl.COLOR_BUFFER_BIT);
                discPictureIsEmpty = !holeIsShowing;
            }
            // While the hole grows over the screen its splats get very big. A
            // big soft splat does not need a sharp picture, so the disc is
            // drawn into a smaller corner of its picture: the same look, far
            // fewer pixels to fill.
            const restRadius = Math.max(hole.radius, 1);
            const reach = Math.hypot(width, height);
            const grow = swallow * swallow * (0.35 + 0.65 * swallow);
            const shadowNow = restRadius + (reach - restRadius) * grow;
            const discDetail = Math.min(1, Math.max(MIN_DISC_DETAIL, (2 * restRadius) / shadowNow));

            if (holeIsShowing) {
                gl.viewport(0, 0, Math.max(1, Math.round(splatWidth * discDetail)), Math.max(1, Math.round(splatHeight * discDetail)));
                gl.useProgram(splatProgram);
                gl.uniform1f(disc.uTexel, 1 / (SPLAT_RESOLUTION * discDetail));
                gl.uniform1f(disc.uAppear, appear);
                gl.uniform2f(disc.uSize, width, height);
                gl.uniform1f(disc.uCell, cell);
                gl.uniform3f(disc.uHole, hole.x, hole.y, hole.radius);
                gl.uniform1f(disc.uSwallow, swallow);
                gl.uniform1f(disc.uTime, time);
                gl.uniform1f(disc.uSpin, spin);

                gl.bindBuffer(gl.ARRAY_BUFFER, splatVertices);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, splatIndices);
                const stride = FLOATS_PER_VERTEX * 4;
                gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, 0);
                gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 16);
                gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);

                // Once for the light that comes straight to us, once for the
                // light that went around the hole.
                gl.uniform1f(disc.uImage, 0);
                gl.drawElements(gl.TRIANGLES, splatGeometry.indices.length, gl.UNSIGNED_SHORT, 0);
                gl.uniform1f(disc.uImage, 1);
                gl.drawElements(gl.TRIANGLES, splatGeometry.indices.length, gl.UNSIGNED_SHORT, 0);
            }

            gl.disable(gl.BLEND);
            gl.disableVertexAttribArray(1);
            gl.disableVertexAttribArray(2);

            // 2. The page: print everything with dots, onto the canvas.
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, pixelWidth, pixelHeight);
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, screenTriangle);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, splatTexture);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, hazeTexture);
            gl.activeTexture(gl.TEXTURE0);

            gl.uniform2f(dots.uSize, width, height);
            gl.uniform1f(dots.uRatio, ratio);
            gl.uniform1f(dots.uTime, time);
            gl.uniform1f(dots.uCell, cell);
            gl.uniform4f(dots.uBand, shownBand.top, shownBand.bottom, shownBand.fadeUp, shownBand.fadeDown);
            gl.uniform3f(dots.uHole, hole.x, hole.y, hole.radius);
            gl.uniform1f(dots.uSwallow, swallow);
            if (postBar) gl.uniform4f(dots.uPostBar, postBar.top, postBar.bottom, postBar.fadeDown, ease(postBarAmount));
            else gl.uniform4f(dots.uPostBar, 0, 0, 0, 0);
            gl.uniform3f(dots.uPointer, pointer.x, pointer.y, pointer.strength);
            // Under the bar of a post the haze is short, so its wisps are made
            // stronger there to keep the edge as alive as on the home page.
            if (layout === 'strip') gl.uniform3f(dots.uWisps, STRIP_REACH, STRIP_WISPS, STRIP_LONGEST);
            else gl.uniform3f(dots.uWisps, HOME_REACH, HOME_WISPS, 10);
            gl.uniform3f(dots.uStripWisps, STRIP_REACH, STRIP_WISPS, STRIP_LONGEST);
            gl.uniform1i(dots.uSplats, 0);
            gl.uniform1f(dots.uDiscDetail, discDetail);
            gl.uniform1f(dots.uAppear, appear);
            gl.uniform1i(dots.uHaze, 1);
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
