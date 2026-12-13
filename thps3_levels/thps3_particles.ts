// THPS3's level particle systems as THUG2 particle objects (round LEFTOUT34).
//
// THPS3 keeps its particle systems in the level's .bsp (thps3.ts readParticleSystems: the world's Neversoft plugin
// 0x0294AF04) and makes them all when the level loads (THPS3.exe 0x0042E590), each a RenderWare particle atomic at its
// frame; its node array names each with an EnvironmentObject node of no geometry (Canada's
// Urban_Cabin_SmokeParticle01...). The level's scripts switch them on and off with SetParticleSysVisibility
// system="<name>" visible=<0/1> (0x00420170: the system of the name's checksum - 0x00430970 - added to or taken from
// the world's clump, 0x00500330: drawn or not).
//
// The particle plugin's motion (0x005244A0, the bounds of every particle it can draw; its setters 0x00523EE0..
// 0x00524080), in the system's own frame (x right, y up, z at): a particle of age t (0..life, emitted N per life in a
// loop) is at
//     ((u - 1/2) w, (v - 1/2) h, 0) + t S (dx, dy, 1 - dx^2 - dy^2) + f t^2 / 2
// u, v random (the emitter's w x h rectangle), dx, dy random in +-angle/90 (the cone), S the speed
// (speed + speed variation (1/4 .. 3/4), less spread falloff x the distance from the cone's axis), f the force; its
// size grows linearly from size to size x growth (its height x aspect), its colour goes from start to end.
//
// THUG2's particle object (game/commands/node_object_cfuncs.cpp spawn_effect_entity; objects/particle_component.cpp
// configure_from_data; render_pc/pc_particles.cpp) draws each particle on a quadratic path through Pos, MidPosition
// and EndPosition (UseMidPoint, MidPointPCT), spread about it by a box whose sides go quadratically through
// BoxDimsStart / Mid / End (each particle a random point of it), a camera-facing square of half side Start / Mid /
// EndRadius, its colour Start -> End RGB / Alpha (THUG2's alphas: 128 = opaque), EmitRate a second, each living
// Lifetime seconds. THPS3's mean particle (dx = dy = 0, the mean speed) moves on a parabola - exactly such a path; the
// cone and the speed variation spread the particles linearly with age - the boxes, in the world's axes (the frame's box
// turned into the world: the box about it). What THUG2's form can't say: the cone's round section (a box), the
// particles' height x aspect (the square's side is their mean), the spread falloff (the speed's spread). THUG2's PC
// renderer emits 3/4 of the rate it is given (pc_particles.cpp kBurstRateScale), as for its own particles.
//
// SetParticleSysVisibility is THUG2's Visible / Invisible name=<the node> (set_node_hidden: a particle object's hidden
// flag - drawn or not, as THPS3's): rewritten so in the scripts' sources (thps3_levels.ts rewriteParticleSwitches) before translation.

import type { QbFile, Statement } from "thug2-level-converter-core/level_port/qb.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { Name, Struct, Vector } from "thug2-level-converter-core/level_port/qb.ts";
import type { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { Tok as TokClass } from "thug2-level-converter-core/level_port/script_port.ts";
import { Float } from "thug2-level-converter-core/lib/numbers.ts";
import { pack } from "thug2-level-converter-core/lib/struct.ts";
import type { ParticleSystem, TdxTexture } from "./thps3.ts";
import { RASTER_888 } from "./thps3.ts";

type Names = Map<number, string>;

function key(names: Names, text: string): Name {
    const value = qb.checksum(text);
    if (!names.has(value)) names.set(value, text);
    return new Name(value);
}

// THUG2's blend mode names, by thps3_levels blendMode's numbers (render_pc/simple_material.cpp blend_mode_from_name).
export const BLEND_NAMES = [
    "Diffuse",
    "Add",
    "FixAdd",
    "Subtract",
    "FixSubtract",
    "Blend",
    "FixBlend",
    "Modulate",
    "FixModulate",
    "Brighten",
    "FixBrighten",
] as const;

// A texture name as THUG2's particle texture's (the file's name, its checksum the texture's key): the name without its
// extension (THPS3's "Can_Cloud01_32.png").
export function textureStem(name: string): string {
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(0, dot) : name;
}

// The system's local vector in the world (RenderWare's row vectors: x right + y up + z at).
function toWorld(s: ParticleSystem, v: readonly number[]): number[] {
    return [0, 1, 2].map((k) => v[0]! * s.right[k]! + v[1]! * s.up[k]! + v[2]! * s.at[k]!);
}

// A local box's sides (full widths) as the world-axis box about it.
function worldBox(s: ParticleSystem, sides: readonly number[]): number[] {
    return [0, 1, 2].map(
        (k) => Math.abs(sides[0]! * s.right[k]!) + Math.abs(sides[1]! * s.up[k]!) + Math.abs(sides[2]! * s.at[k]!),
    );
}

export interface ParticleShape {
    life: number;
    rate: number;
    path: number[][]; // world: start, mid (half life), end
    boxes: number[][]; // world-axis sides: start, mid, end
    radii: number[]; // half sides: start, mid, end
}

// THPS3's system's motion as THUG2's path, boxes and sizes (see the top).
export function particleShape(s: ParticleSystem): ParticleShape {
    const life = s.life > 0 ? s.life : 1;
    const speed = s.speed + s.speedVariation / 2;
    const theta = s.angle / 90;
    const at = (t: number): number[] => {
        const local = [0.5 * s.force[0]! * t * t, 0.5 * s.force[1]! * t * t, speed * t + 0.5 * s.force[2]! * t * t];
        const w = toWorld(s, local);
        return [0, 1, 2].map((k) => s.position[k]! + w[k]!);
    };
    const box = (t: number): number[] => {
        const lateral = 2 * theta * speed * t;
        const along = (Math.abs(s.speedVariation) / 2 + Math.abs(speed * s.spreadFalloff)) * t;
        return worldBox(s, [s.emitterWidth + lateral, s.emitterHeight + lateral, along]);
    };
    const half = (s.size * (1 + s.aspect)) / 4; // (the square's half side: the mean of width and height, halved)
    const radius = (t: number): number => half * (1 + ((s.growth - 1) * t) / life);
    const times = [0, life / 2, life];
    return {
        life,
        rate: s.count / life,
        path: times.map(at),
        boxes: times.map(box),
        radii: times.map(radius),
    };
}

const round = (v: number): number => Math.round(v * 1000) / 1000 + 0;

// THUG2's ParticleObject node for THPS3's system `s` named `name` (its node's name), drawn with the particle texture
// `texture` (its checksum's text; null: THUG2's default). `blend`: thps3_levels blendMode of the system's code.
export function particleNode(
    s: ParticleSystem,
    name: Name,
    names: Names,
    texture: string | null,
    blend: [number, boolean],
): Struct {
    const n = names;
    const shape = particleShape(s);
    const vec = (v: readonly number[]): Vector => new Vector("vector", v.map(round));
    const rgb = (c: readonly number[]): number[] => [c[0]!, c[1]!, c[2]!];
    const alpha = (c: readonly number[]): number => Math.round(c[3]! / 2);
    const entries: qb.Entry[] = [
        [key(n, "Pos"), vec(shape.path[0]!)],
        [key(n, "Angles"), new Vector("vector", [0, 0, 0])],
        [key(n, "Name"), name],
        [key(n, "Class"), key(n, "ParticleObject")],
        [null, key(n, "CreatedAtStart")],
        [null, key(n, "UseMidPoint")],
        [key(n, "MidPointPCT"), 50],
        [key(n, "MidPosition"), vec(shape.path[1]!)],
        [key(n, "EndPosition"), vec(shape.path[2]!)],
        [key(n, "BoxDimsStart"), vec(shape.boxes[0]!)],
        [key(n, "BoxDimsMid"), vec(shape.boxes[1]!)],
        [key(n, "BoxDimsEnd"), vec(shape.boxes[2]!)],
        [key(n, "StartRadius"), new Float(round(shape.radii[0]!))],
        [key(n, "MidRadius"), new Float(round(shape.radii[1]!))],
        [key(n, "EndRadius"), new Float(round(shape.radii[2]!))],
        [key(n, "StartRadiusSpread"), new Float(0)],
        [key(n, "MidRadiusSpread"), new Float(0)],
        [key(n, "EndRadiusSpread"), new Float(0)],
        [key(n, "StartRGB"), rgb(s.startColor)],
        [key(n, "MidRGB"), [0, 1, 2].map((k) => Math.round((s.startColor[k]! + s.endColor[k]!) / 2))],
        [key(n, "EndRGB"), rgb(s.endColor)],
        [key(n, "StartAlpha"), alpha(s.startColor)],
        [key(n, "MidAlpha"), Math.round((alpha(s.startColor) + alpha(s.endColor)) / 2)],
        [key(n, "EndAlpha"), alpha(s.endColor)],
        [key(n, "EmitRate"), new Float(round(shape.rate))],
        [key(n, "Lifetime"), new Float(round(shape.life))],
        [key(n, "BlendMode"), key(n, BLEND_NAMES[blend[0]] ?? "Blend")],
    ];
    if (blend[1]) entries.push([key(n, "FixedAlpha"), s.fixedAlpha]);
    if (texture !== null) entries.push([key(n, "Texture"), key(n, texture)]);
    return new Struct(entries);
}

// THUG2's picture file (<name>.img.xbx) of a THPS3 texture's first level, its alpha kept: the header THUG2's own
// images have (u32 2, u32 8, width, height, format 0 = 32-bit, u32 0, u16 width, u16 height, u32 0 palette), the rows
// bottom-up, swizzled when both sides are powers of two (as the content pipeline's menu_level/loading_art.ts
// nativeImg writes them; the game's loader: render_pc/texture_file.cpp read_texture_file).
export function particleImage(t: TdxTexture): Buffer {
    const { width, height } = t;
    const level = t.levels[0]!;
    const head = Buffer.alloc(32);
    head.writeUInt32LE(2, 0);
    head.writeUInt32LE(8, 4);
    head.writeUInt32LE(width, 8);
    head.writeUInt32LE(height, 12);
    head.writeUInt16LE(width, 24);
    head.writeUInt16LE(height, 26);
    const opaque = (t.format & 0xf00) === RASTER_888;
    const rows = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) level.copy(rows, (height - 1 - y) * width * 4, y * width * 4, (y + 1) * width * 4);
    if (opaque) for (let i = 3; i < rows.length; i += 4) rows[i] = 255;
    const pow2 = (v: number): boolean => v > 0 && (v & (v - 1)) === 0;
    if (!pow2(width) || !pow2(height)) return Buffer.concat([head, rows]);
    const stored = Buffer.alloc(rows.length);
    for (let i = 0; i < width * height; i++) {
        // (texel i's x and y: the bits of i dealt out in turn, x's first, while each side has bits left)
        let x = 0;
        let y = 0;
        let bit = 1;
        let xBit = 1;
        let yBit = 1;
        let xBits = width >> 1;
        let yBits = height >> 1;
        while (xBits || yBits) {
            if (xBits) {
                if (i & bit) x |= xBit;
                xBit <<= 1;
                bit <<= 1;
                xBits >>= 1;
            }
            if (yBits) {
                if (i & bit) y |= yBit;
                yBit <<= 1;
                bit <<= 1;
                yBits >>= 1;
            }
        }
        rows.copy(stored, i * 4, (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
    return Buffer.concat([head, stored]);
}

// THUG2's load_level runs a level's LoadAllParticleTextures (when it has one) before its nodes: the textures from the
// level's own folder (LoadParticleTexture "../levels/<level>/<stem>": the path under data\, the texture keyed by the
// file's name - engine/gfx/engine_texture.cpp load_by_name).
export function loadParticleTexturesNs(level: string, stems: Iterable<string>): string {
    const list = [...new Set(stems)].sort();
    if (!list.length) return "";
    const lines = list.map((t) => `    LoadParticleTexture "../levels/${level}/${t}" \n`).join("");
    return `script LoadAllParticleTextures {\n${lines}}\n`;
}

const SET_PARTICLE_SYS_VISIBILITY = qb.checksum("SetParticleSysVisibility");
const SYSTEM = qb.checksum("system");
const VISIBLE = qb.checksum("visible");

// THUG2's statement for THPS3's `SetParticleSysVisibility system="<name>" visible=<n>` (0x00420170 reads only those
// two: the system string, its checksum the system's - and its node's - name; visible > 0 shows): `Visible name=<name>`
// or `Invisible name=<name>`. Null (as it is) without a plain string and int.
export function particleVisibility(toks: Tok[]): Tok[] | null {
    let system: number | null = null;
    let visible: number | null = null;
    for (let i = 1; i + 2 < toks.length; i++) {
        const k = toks[i]!;
        if (k.t !== 0x16 || toks[i + 1]!.t !== 0x07) continue;
        const v = toks[i + 2]!;
        if (k.name() === SYSTEM && (v.t === 0x1b || v.t === 0x1c))
            system = qb.checksum(v.p.toString("latin1").replace(/\0+$/, ""));
        else if (k.name() === VISIBLE && v.t === 0x17) visible = v.p.readInt32LE(0);
    }
    if (system === null || visible === null) return null;
    const at = toks[0]!.i;
    return [
        new TokClass(0x16, pack("<I", qb.checksum(visible > 0 ? "Visible" : "Invisible")), at),
        new TokClass(0x16, pack("<I", qb.checksum("name")), at),
        new TokClass(0x07, Buffer.alloc(0), at),
        new TokClass(0x16, pack("<I", system), at),
    ];
}

// The scripts of `qbs` that only hide particle systems (round SILIGHT): at least one `SetParticleSysVisibility ...
// visible=0` of their own or in a script they call (any name in a statement), and no `visible=1` anywhere in them.
// THPS3 makes every system visible (the constructor's visible byte, 0x004FFCE3) and its start hides the ones its scripts
// show later: a trigger node made at the start whose script is such a script (Skater Island's SI_ParticlesOff runs
// ALF_SI_ParticlesOff: the cannon flashes, sparks, smoke and sprinklers off). A script that shows systems as well (the
// cannons' firing, which hides its flashes again after) is not one: that is a game event, not the start's state.
export function hidingScripts(qbs: readonly QbFile[]): Set<number> {
    const switches = (line: Statement): boolean | null => {
        // (the line's SetParticleSysVisibility: true shows, false hides; null: not one)
        if (line.length < 2 || line[0]![0] !== 0x16 || nameValue(line[0]![1]) !== SET_PARTICLE_SYS_VISIBILITY)
            return null;
        for (let i = 1; i + 2 < line.length; i++) {
            if (line[i]![0] !== 0x16 || line[i + 1]![0] !== 0x07) continue;
            if (nameValue(line[i]![1]) === VISIBLE && line[i + 2]![0] === 0x17)
                return line[i + 2]![1].readInt32LE(0) > 0;
        }
        return null;
    };
    const scripts = new Map<number, Statement[]>();
    for (const q of qbs) for (const [k, v] of q.scripts) if (!scripts.has(k)) scripts.set(k, v);
    const hides = new Set<number>();
    const shows = new Set<number>();
    for (let changed = true; changed; ) {
        changed = false;
        for (const [name, lines] of scripts) {
            for (const line of lines) {
                const own = switches(line);
                const called = line.flatMap(([t, payload]) =>
                    t === 0x16 && payload.length === 4 ? [nameValue(payload)] : [],
                );
                const h = own === false || called.some((c) => hides.has(c));
                const s = own === true || called.some((c) => shows.has(c));
                if (h && !hides.has(name)) {
                    hides.add(name);
                    changed = true;
                }
                if (s && !shows.has(name)) {
                    shows.add(name);
                    changed = true;
                }
            }
        }
    }
    return new Set([...hides].filter((n) => !shows.has(n)));
}

const nameValue = (payload: Buffer): number => payload.readUInt32LE(0);

export const PARTICLE_REWRITES = new Map([[SET_PARTICLE_SYS_VISIBILITY, particleVisibility]]);
