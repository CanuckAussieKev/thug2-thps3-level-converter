// THPS3 PC level files (Data\Levels\<Lvl>\): RenderWare 3.1 binary streams (every chunk: u32 type, u32 size,
// u32 version 0x310) with Neversoft's own plugin chunks (0x0294AF01...).
//
//   <lvl>.bsp   an RpWorld: world struct, material list, the plane-section tree whose leaves are the atomic sectors
//               (each one of Neversoft's objects: its checksum name and per-face flags in a Neversoft extension),
//               then the world's extension.
//   <lvl>.dff   clumps one after another (a level's movable objects: fans, doors...; each its checksum name in the
//               clump's extension). Each clump's declared size leaves out the 12-byte header of the Neversoft chunk
//               in its extension: the clumps are walked by their children, not their sizes.
//   <lvl>.tdx   a texture dictionary: D3D8 texture natives (every one in THPS3 PC is 32-bit, one mip level).
//   <lvl>.qb    the node array (thug2-level-converter-core/level_port/qb.ts reads it: THPS4's token format).
//
// Read field by field; anything not as expected throws FormatError (the self-check parses every file).

import { FormatError, Reader } from "thug2-level-converter-core/level_port/binio.ts";
import { unpackNumbers } from "thug2-level-converter-core/lib/struct.ts";
import { decodeLatin1 } from "thug2-level-converter-core/lib/text.ts";

export const VERSION = 0x310;

export const STRUCT = 0x01;
export const STRING = 0x02;
export const EXTENSION = 0x03;
export const TEXTURE = 0x06;
export const MATERIAL = 0x07;
export const MATLIST = 0x08;
export const ATOMIC_SECTOR = 0x09;
export const PLANE_SECTOR = 0x0a;
export const WORLD = 0x0b;
export const FRAMELIST = 0x0e;
export const GEOMETRY = 0x0f;
export const CLUMP = 0x10;
export const ATOMIC = 0x14;
export const TEXTURE_NATIVE = 0x15;
export const TEXTURE_DICTIONARY = 0x16;
export const GEOMETRY_LIST = 0x1a;
export const BINMESH = 0x50e;
export const NEVERSOFT = 0x0294af01; // material, texture, sector, atomic, clump data
export const COLLISION_PLUGIN = 0x11d; // RenderWare's collision tree of a sector (round PHYS9)
export const NEVERSOFT_GEOMETRY = 0x0294af02;
export const NEVERSOFT_WORLD = 0x0294af04;

// World / geometry flags.
export const GEO_TRISTRIP = 0x01;
export const GEO_POSITIONS = 0x02;
export const GEO_TEXTURED = 0x04;
export const GEO_PRELIT = 0x08;
export const GEO_NORMALS = 0x10;
export const GEO_LIGHT = 0x20;
export const GEO_MODULATE = 0x40;
export const GEO_TEXTURED2 = 0x80;

// Neversoft material pass flags (byte 19 of the material extension).
export const MAT_INVISIBLE = 0x02; // transparent.png, wire, the collision-only and trigger planes
export const MAT_TRANSPARENT = 0x08; // alpha-blended (leaves, signs, water)
export const MAT_DECAL = 0x10; // stickers, graffiti, stripes

// The material's uv flags (the byte after the texture).
export const UV_WIBBLE = 0x01;
export const UV_ENVIRONMENT = 0x80;

const hex = (n: number): string => n.toString(16).toUpperCase();

// A chunk inside its parent: [type, data offset, size].
export type Chunk = [number, number, number];

export function chunkHeader(data: Buffer, offset: number, name: string): [number, number, number] {
    if (offset + 12 > data.length) throw new FormatError(`${name}: chunk header past the end at 0x${hex(offset)}`);
    return unpackNumbers("<3I", data, offset) as [number, number, number];
}

export function children(data: Buffer, start: number, end: number, name: string): Chunk[] {
    // The chunks inside [start, end): [type, data offset, size].
    const out: Chunk[] = [];
    let offset = start;
    while (offset < end) {
        const [kind, size, version] = chunkHeader(data, offset, name);
        if (version !== VERSION)
            throw new FormatError(`${name}: chunk ${hex(kind)} at 0x${hex(offset)} has version ${hex(version)}`);
        if (offset + 12 + size > end)
            throw new FormatError(`${name}: chunk ${hex(kind)} at 0x${hex(offset)} runs past its parent`);
        out.push([kind, offset + 12, size]);
        offset += 12 + size;
    }
    if (offset !== end) throw new FormatError(`${name}: chunks end at 0x${hex(offset)}, not 0x${hex(end)}`);
    return out;
}

export function only(kids: readonly Chunk[], kind: number, name: string, where: string): Chunk {
    const found = kids.filter((k) => k[0] === kind);
    if (found.length !== 1) throw new FormatError(`${name}: ${found.length} chunks ${hex(kind)} in ${where}`);
    return found[0]!;
}

export function cstring(raw: Buffer): string {
    const end = raw.indexOf(0);
    return decodeLatin1(end < 0 ? raw : raw.subarray(0, end));
}

// --- materials ---------------------------------------------------------------------------------------------------
// A material: struct {u32 flags, u8 RGBA colour, u32 unused, u32 textured, 3f ambient / specular / diffuse}, the
// texture (struct {u8 filter, u8 addressing (u nibble, v nibble), u16}, name, mask name, extension), then the
// extension with Neversoft's material:
//   u32 id, 12 bytes 0, u8 1, u8 pass count, u8 1, then per pass (the first's):
//     u8 flags (MAT_*), u8 terrain type (the first pass only), 4 x RGBA (colour, then three unused), u32 blend (the
//     PS2's alpha blend register: (A - B) * C + D, two bits each from the bottom: 0 source colour, 1 destination
//     colour, 2 zero / fixed alpha), u32 fixed alpha (0x80 = 1), u8 has texture, u16 0, the texture chunk (as the
//     material's), u8 uv flags (UV_*), 8f uv wibble (u / v velocity, amplitude, phase, frequency - THPS3.exe
//     0x004FEC00; thps3_levels.ts thug2UvWibble), 4f, then the
//     vertex colour wibble (u8, u8 has one, u32, u32 key count, keys {RGBA, u32 time}).
//   Further passes have no flags / terrain and no texture in THPS3's files (23 two-pass materials): not used.

export interface RwTexture {
    name: string;
    mask: string;
    filter: number;
    uAddress: number;
    vAddress: number;
}

export interface NsMaterial {
    id: number;
    passCount: number;
    flags: number;
    terrain: number;
    colors: number[][]; // 4 x RGBA
    blend: number;
    fixedAlpha: number;
    texture: RwTexture | null;
    uvFlags: number;
    uvWibble?: number[]; // 8f
}

export interface RwMaterial {
    rwColor: number[];
    texture: RwTexture | null;
    ns: NsMaterial | null;
}

export function readTextureChunk(data: Buffer, offset: number, size: number, name: string): RwTexture {
    const kids = children(data, offset, offset + size, name);
    const s = only(kids, STRUCT, name, "texture");
    const [filter, addressing] = unpackNumbers("<BB", data, s[1]) as [number, number];
    const strings = kids.filter((k) => k[0] === STRING).map((k) => cstring(data.subarray(k[1], k[1] + k[2])));
    if (!strings.length) throw new FormatError(`${name}: texture without a name at 0x${hex(offset)}`);
    return {
        name: strings[0]!,
        mask: strings.length > 1 ? strings[1]! : "",
        filter,
        uAddress: addressing & 0xf,
        vAddress: addressing >> 4,
    };
}

export function readNeversoftMaterial(raw: Buffer, name: string): NsMaterial {
    const r = new Reader(raw, 0, name);
    const id = r.u32();
    r.bytes(12);
    const [, passCount] = r.read("3B") as [number, number, number];
    const [flags, terrain] = r.read("2B") as [number, number];
    const colors = [0, 1, 2, 3].map(() => r.read("4B"));
    const [blend, fixedAlpha] = r.read("2I") as [number, number];
    const hasTexture = r.u8();
    r.bytes(2);
    let texture: RwTexture | null = null;
    if (hasTexture) {
        if (r.offset + 12 > raw.length) throw new RangeError("unpack_from requires a buffer of at least 12 bytes"); // (struct.error)
        const [kind, size, version] = unpackNumbers("<3I", raw, r.offset) as [number, number, number];
        if (kind !== TEXTURE || version !== VERSION)
            throw new FormatError(`${name}: material texture chunk ${hex(kind)}`);
        texture = readTextureChunk(raw, r.offset + 12, size, name);
        r.offset += 12 + size;
    }
    const m: NsMaterial = { id, passCount, flags, terrain, colors, blend, fixedAlpha, texture, uvFlags: 0 };
    if (raw.length - r.offset >= 49) {
        // (untextured materials have 24 bytes of zeros here instead)
        m.uvFlags = r.u8();
        m.uvWibble = r.read("8f");
        r.read("4f");
    }
    return m;
}

export function readMaterial(data: Buffer, offset: number, size: number, name: string): RwMaterial {
    const kids = children(data, offset, offset + size, name);
    const s = only(kids, STRUCT, name, "material");
    const rwColor = [...data.subarray(s[1] + 4, s[1] + 8)];
    unpackNumbers("<I4BII", data, s[1]); // (the struct's size checked, as Python's unpack_from)
    const m: RwMaterial = { rwColor, texture: null, ns: null };
    for (const [kind, o, n] of kids) {
        if (kind === TEXTURE) {
            m.texture = readTextureChunk(data, o, n, name);
        } else if (kind === EXTENSION) {
            for (const [kind2, o2, n2] of children(data, o, o + n, name)) {
                if (kind2 === NEVERSOFT && n2 >= 48) m.ns = readNeversoftMaterial(data.subarray(o2, o2 + n2), name);
            }
        }
    }
    return m;
}

export function readMaterialList(data: Buffer, offset: number, size: number, name: string): RwMaterial[] {
    const kids = children(data, offset, offset + size, name);
    const s = only(kids, STRUCT, name, "material list");
    const count = unpackNumbers("<I", data, s[1])[0]!;
    const refs = unpackNumbers(`<${count}i`, data, s[1] + 4);
    const materials = kids.filter((k) => k[0] === MATERIAL).map(([, o, n]) => readMaterial(data, o, n, name));
    const out: RwMaterial[] = [];
    for (const ref of refs) {
        // -1: the next material chunk; else a copy of an earlier one
        const m = ref < 0 ? materials[out.length] : out.at(ref);
        if (m === undefined) throw new RangeError("list index out of range"); // (IndexError)
        out.push(m);
    }
    if (refs.filter((r) => r < 0).length !== materials.length)
        throw new FormatError(`${name}: ${materials.length} materials for ${refs.length} new entries`);
    return out;
}

// --- the world (.bsp) --------------------------------------------------------------------------------------------
// World struct: i32 root is a sector, 3f inverse origin, 3f ambient / specular / diffuse, u32 triangles, vertices,
// planes, sectors, collision sector size, flags (GEO_*).
// Atomic sector struct: u32 material base, u32 triangles, u32 vertices, 3f box min, 3f box max, 2 x u32, then the
// vertices (3f), normals (4 x i8, GEO_NORMALS), colours (RGBA, GEO_PRELIT; 255 = full), uvs (2f), second uvs (2f,
// GEO_TEXTURED2), triangles (u16 material, 3 x u16 vertex). Its extension: the bin mesh (strips or lists per
// material), RW's collision tree (not used), material effects, and Neversoft's:
//   u32 6, u16 face flags per triangle (THUG2's collision flag meanings), u32 0, u32 checksum (the object's name),
//   u8, u8, u8 has vertex data (+ 2 bytes per vertex: wibble data, not used).

export type Triangle = [number, number, number, number]; // (material, a, b, c)

export interface BinMesh {
    strips: boolean;
    meshes: { material: number; indices: number[] }[];
}

// An atomic sector (and, made by the converter, a game object's geometry in the same form).
export interface Sector {
    checksum: number;
    materialBase: number;
    bbox?: number[];
    positions: number[][];
    normals?: number[][];
    colors?: number[][] | null; // RGBA
    uvs: number[][]; // per vertex: (u0, v0, u1, v1...)
    uvSets: number;
    triangles: Triangle[];
    binmesh: BinMesh | null;
    faceFlags?: number[];
    nsFlags?: number;
    collTree?: CollTree;
}

// (round PHYS9) RenderWare's collision tree of a world sector - its collision plugin's data (0x11D in the sector's
// extension), as THPS3.exe's stream reader 0x0051CF80 reads it: u32 the leaves, u32 the triangles, the tree
// (0x0051EC00: leaves - 1 branch nodes of u32 axis << 16 | left kind << 8 | right kind, u32 left << 16 | right, f the
// left child's highest value on the axis, f the right child's lowest; then a u32 count << 16 | start per leaf), and a
// u32 per triangle: the sector's triangle at that place of the leaves' list. A kind is 1 for a leaf, 2 for a node; the
// axis a byte offset (0 x, 4 y, 8 z). THPS3's line tests walk it (0x0051ED40) to find the triangles they try.
export interface CollTreeNode {
    axis: number;
    leftKind: number;
    rightKind: number;
    left: number;
    right: number;
    leftValue: number;
    rightValue: number;
}
export interface CollTree {
    nodes: CollTreeNode[];
    leaves: { start: number; count: number }[];
    triangles: number[];
}

export function readCollTree(data: Buffer, offset: number, size: number, name: string): CollTree {
    const r = new Reader(data.subarray(offset, offset + size), 0, name);
    const [leafCount, triangleCount] = r.read("2I") as [number, number];
    const nodes: CollTreeNode[] = [];
    for (let i = 0; i + 1 < leafCount; i++) {
        const [kinds, children] = r.read("2I") as [number, number];
        const [leftValue, rightValue] = r.read("2f") as [number, number];
        nodes.push({
            axis: kinds >>> 16,
            leftKind: (kinds >>> 8) & 0xff,
            rightKind: kinds & 0xff,
            left: children >>> 16,
            right: children & 0xffff,
            leftValue,
            rightValue,
        });
    }
    const leaves: { start: number; count: number }[] = [];
    for (let i = 0; i < leafCount; i++) {
        const w = r.u32();
        leaves.push({ start: w & 0xffff, count: w >>> 16 });
    }
    const triangles: number[] = [];
    for (let i = 0; i < triangleCount; i++) triangles.push(r.u32() & 0xffff);
    r.expectEnd();
    return { nodes, leaves, triangles };
}

export interface World {
    flags: number;
    triangles: number;
    vertices: number;
    sectorCount: number;
    materials: RwMaterial[];
    sectors: Sector[];
}

export function readUvSets(r: Reader, sets: number, count: number): number[][] {
    // RenderWare stores each uv set as its own array (all of set 0, then all of set 1): per vertex (u0, v0, u1, v1).
    const arrays: number[][][] = [];
    for (let k = 0; k < sets; k++) {
        const set: number[][] = [];
        for (let i = 0; i < count; i++) set.push(r.read("2f"));
        arrays.push(set);
    }
    if (!sets) return [];
    const out: number[][] = [];
    // (concat of the read arrays: a NaN's payload bits kept - struct.ts doubleArray)
    for (let i = 0; i < count; i++) out.push(arrays[0]![i]!.concat(...arrays.slice(1).map((a) => a[i]!)));
    return out;
}

export function readBinmesh(data: Buffer, offset: number, size: number, name: string): BinMesh {
    const r = new Reader(data.subarray(offset, offset + size), 0, name);
    const [faceType, count] = r.read("3I") as [number, number, number];
    const meshes: BinMesh["meshes"] = [];
    for (let k = 0; k < count; k++) {
        const [n, material] = r.read("2I") as [number, number];
        meshes.push({ material, indices: r.read(`${n}I`) });
    }
    r.expectEnd();
    return { strips: (faceType & 1) === 1, meshes };
}

export function readSector(data: Buffer, offset: number, size: number, flags: number, name: string): Sector {
    const kids = children(data, offset, offset + size, name);
    const s = only(kids, STRUCT, name, "atomic sector");
    const r = new Reader(data.subarray(s[1], s[1] + s[2]), 0, name);
    const [base, ntri, nvert] = r.read("3I") as [number, number, number];
    const bbox = r.read("6f");
    r.read("2I");
    const positions: number[][] = [];
    for (let i = 0; i < nvert; i++) positions.push(r.read("3f"));
    const sec: Sector = {
        checksum: 0,
        materialBase: base,
        bbox,
        positions,
        uvs: [],
        uvSets: 0,
        triangles: [],
        binmesh: null,
    };
    if (flags & GEO_NORMALS) {
        const normals: number[][] = [];
        for (let i = 0; i < nvert; i++)
            normals.push(
                r
                    .read("4b")
                    .slice(0, 3)
                    .map((x) => x / 127.0),
            );
        sec.normals = normals;
    }
    if (flags & GEO_PRELIT) {
        const colors: number[][] = [];
        for (let i = 0; i < nvert; i++) colors.push(r.read("4B"));
        sec.colors = colors;
    }
    const sets = flags & GEO_TEXTURED2 ? 2 : flags & GEO_TEXTURED ? 1 : 0;
    sec.uvs = readUvSets(r, sets, nvert);
    sec.uvSets = sets;
    for (let i = 0; i < ntri; i++) sec.triangles.push(r.read("4H") as Triangle); // (material, a, b, c)
    r.expectEnd();
    for (const [, a, b, c] of sec.triangles) {
        if (Math.max(a, b, c) >= nvert) throw new FormatError(`${name}: triangle past its sector's ${nvert} vertices`);
    }
    sec.faceFlags = new Array<number>(ntri).fill(0);
    sec.nsFlags = 0;
    for (const [kind, o, n] of kids) {
        if (kind !== EXTENSION) continue;
        for (const [kind2, o2, n2] of children(data, o, o + n, name)) {
            if (kind2 === BINMESH) {
                sec.binmesh = readBinmesh(data, o2, n2, name);
            } else if (kind2 === COLLISION_PLUGIN) {
                sec.collTree = readCollTree(data, o2, n2, name);
            } else if (kind2 === NEVERSOFT) {
                const e = new Reader(data.subarray(o2, o2 + n2), 0, name);
                if (e.u32() !== 6) throw new FormatError(`${name}: sector extension not version 6`);
                sec.faceFlags = e.read(`${ntri}H`);
                e.u32();
                sec.checksum = e.u32();
                const [nsFlags, , hasVertexData] = e.read("3B") as [number, number, number];
                sec.nsFlags = nsFlags;
                if (hasVertexData) e.bytes(2 * nvert);
                e.expectEnd();
            }
        }
    }
    return sec;
}

export function sectorsOf(
    data: Buffer,
    offset: number,
    size: number,
    flags: number,
    name: string,
    out: Sector[],
): void {
    // The plane-section tree's leaves in order (a plane sector: struct {u32 type, f32 value, i32 left is a sector,
    // i32 right is a sector, 2f}, the left child, the right one).
    for (const [kind, o, n] of children(data, offset, offset + size, name)) {
        if (kind === ATOMIC_SECTOR) out.push(readSector(data, o, n, flags, name));
        else if (kind === PLANE_SECTOR) sectorsOf(data, o, n, flags, name, out);
        else if (kind !== STRUCT) throw new FormatError(`${name}: chunk ${hex(kind)} in the plane sectors`);
    }
}

// --- the particle systems (the world's extension, Neversoft plugin 0x0294AF04) -------------------------------------
// (round LEFTOUT34) THPS3's level particle systems - smoke, steam, sparks: RenderWare 3.1 particle atomics the level
// makes at load (THPS3.exe 0x0042E590, when the particle option is on), one per entry of this chunk, each found again
// by its name by the script command SetParticleSysVisibility (0x00420170). The chunk as THPS3's stream reader
// (0x004FC470) reads it: u32 version, u32 count, then per system: 3f position, the 64-byte frame matrix (right, up, at
// rows of 3f + a word each, then a position the game doesn't use), then (what 0x0042E590 passes to the particle
// plugin's setters, read there: 0x00523EE0 emitter, 0x00523F10 angle, 0x00523FE0 life, 0x00524080 colours,
// 0x00523F50 size, 0x00524010 force, 0x00523F90 speed - their meaning from the plugin's particle motion, 0x005244A0)
// f emitter width, f emitter height, f cone angle (degrees), u32 particle count, f life (seconds), u32 unused,
// RGBA start colour, RGBA end colour, f aspect (height / width), f size, 3f force (the frame's axes), f growth (the
// size at the end of a life over the size at its start), f speed, f speed variation, f spread falloff, u8 has texture
// (then its RW texture chunk); version > 1: u32 the material's blend (the level materials' PS2 alpha-register code:
// thps3_levels blendMode) and u32 its fixed alpha; > 2: u32 the name's checksum; > 3: u8 a flag.

export interface ParticleSystem {
    position: number[];
    right: number[];
    up: number[];
    at: number[];
    emitterWidth: number;
    emitterHeight: number;
    angle: number; // degrees
    count: number;
    life: number; // seconds
    startColor: number[]; // RGBA 0..255
    endColor: number[];
    aspect: number;
    size: number;
    force: number[];
    growth: number;
    speed: number;
    speedVariation: number;
    spreadFalloff: number;
    texture: RwTexture | null;
    blend: number;
    fixedAlpha: number;
    name: number; // checksum (0: none)
    flag: number;
}

export function readParticleSystems(data: Buffer, offset: number, size: number, name: string): ParticleSystem[] {
    const r = new Reader(data.subarray(offset, offset + size), 0, name);
    const [version, count] = r.read("2I") as [number, number];
    if (version < 1 || version > 4) throw new FormatError(`${name}: particle systems version ${version}`);
    const out: ParticleSystem[] = [];
    for (let i = 0; i < count; i++) {
        const position = r.read("3f");
        const m = r.read("16f");
        const [emitterWidth, emitterHeight, angle] = r.read("3f") as [number, number, number];
        const [pcount] = r.read("I") as [number];
        const [life] = r.read("f") as [number];
        r.read("I");
        const startColor = r.read("4B");
        const endColor = r.read("4B");
        const [aspect, psize] = r.read("2f") as [number, number];
        const force = r.read("3f");
        const [growth, speed, speedVariation, spreadFalloff] = r.read("4f") as [number, number, number, number];
        const [hasTexture] = r.read("B") as [number];
        let texture: RwTexture | null = null;
        if (hasTexture) {
            const [kind, n] = chunkHeader(r.data, r.offset, name);
            if (kind !== TEXTURE) throw new FormatError(`${name}: particle system texture chunk ${hex(kind)}`);
            texture = readTextureChunk(r.data, r.offset + 12, n, name);
            r.offset += 12 + n;
        }
        const [blend, fixedAlpha] = version > 1 ? (r.read("2I") as [number, number]) : [0x44, 0];
        const [sysName] = version > 2 ? (r.read("I") as [number]) : [0];
        const [flag] = version > 3 ? (r.read("B") as [number]) : [0];
        out.push({
            position,
            right: m.slice(0, 3),
            up: m.slice(4, 7),
            at: m.slice(8, 11),
            emitterWidth,
            emitterHeight,
            angle,
            count: pcount,
            life,
            startColor,
            endColor,
            aspect,
            size: psize,
            force,
            growth,
            speed,
            speedVariation,
            spreadFalloff,
            texture,
            blend,
            fixedAlpha,
            name: sysName,
            flag,
        });
    }
    if (r.offset !== size)
        throw new FormatError(`${name}: particle systems end at 0x${hex(r.offset)}, not 0x${hex(size)}`);
    return out;
}

// The particle systems of a level's .bsp (none without the plugin chunk).
export function bspParticleSystems(data: Buffer, name = "bsp"): ParticleSystem[] {
    const [, size] = chunkHeader(data, 0, name);
    for (const [kind, o, n] of children(data, 12, 12 + size, name)) {
        if (kind !== EXTENSION) continue;
        for (const [k2, o2, n2] of children(data, o, o + n, name))
            if (k2 === NEVERSOFT_WORLD) return readParticleSystems(data, o2, n2, name);
    }
    return [];
}

export function readBsp(data: Buffer, name = "bsp"): World {
    const [kind, size] = chunkHeader(data, 0, name);
    if (kind !== WORLD || 12 + size !== data.length)
        throw new FormatError(`${name}: not a world (chunk ${hex(kind)}, ${size} bytes)`);
    const kids = children(data, 12, 12 + size, name);
    const s = only(kids, STRUCT, name, "world");
    const fields = unpackNumbers("<i3f3f6I", data, s[1]);
    const m = only(kids, MATLIST, name, "world");
    const world: World = {
        flags: fields[12]!,
        triangles: fields[7]!,
        vertices: fields[8]!,
        sectorCount: fields[10]!,
        materials: readMaterialList(data, m[1], m[2], name),
        sectors: [],
    };
    const sectors: Sector[] = [];
    for (const [kind2, o, n] of kids) {
        if (kind2 === PLANE_SECTOR) sectorsOf(data, o, n, world.flags, name, sectors);
        else if (kind2 === ATOMIC_SECTOR) sectors.push(readSector(data, o, n, world.flags, name));
    }
    if (sectors.length !== world.sectorCount)
        throw new FormatError(`${name}: ${sectors.length} sectors, the world says ${world.sectorCount}`);
    if (sectors.reduce((t, x) => t + x.triangles.length, 0) !== world.triangles)
        throw new FormatError(`${name}: triangle count differs from the world's`);
    world.sectors = sectors;
    return world;
}

// --- the clumps (.dff) -------------------------------------------------------------------------------------------
// A clump: struct {u32 atomic count}, the frame list (struct {u32 count, per frame 3x3f rotation, 3f position,
// i32 parent, u32}, an extension each), the geometry list (struct {u32 count}, geometries), the atomics (struct
// {u32 frame, u32 geometry, u32 flags, u32}, extension), the extension (Neversoft: u32 1, u32 checksum).
// A geometry: struct {u16 flags, u16, u32 triangles, u32 vertices, u32 morph targets, 3f lighting (RW 3.1), the
// colours (GEO_PRELIT), uvs, triangles (u16 b, u16 a, u16 material, u16 c), per morph target {4f sphere, u32 has
// positions, u32 has normals, positions, normals}}, its material list, the extension (bin mesh...).

export interface Geometry {
    flags: number;
    colors: number[][];
    uvs: number[][];
    uvSets: number;
    triangles: Triangle[];
    positions: number[][];
    normals: number[][];
    materials: RwMaterial[];
    binmesh: BinMesh | null;
    removal?: Removal; // a skin part's (readRemoval)
}

// A skin part's removal data, from its geometry's Neversoft data (0x294AF02, version 5 on): when THPS3's Create-a-Skater
// adds a part (0x00503DE0), the triangles already on the skater whose mask shares a bit with the new part's flags go
// (0x00502260) - a head takes away the head under it, a long shirt the arms.
export interface Removal {
    masks: number[]; // per triangle of the geometry (its triangle list's order)
    flags: number; // this part's: what it takes away
}

// THPS3's reader of the geometry's Neversoft data (0x004FE7A0): u32 version; u32 n + n * 24 bytes; from version 2
// u32 n + n * 2 bytes; from 3 two bytes; from 4 a u16 count (read as 4 bytes) + count * 8 bytes; from 5 u32 n + n
// triangle masks and the part's u32 flags; from 6 u32 n + n * 4 bytes.
export function readRemoval(data: Buffer, offset: number, size: number, name: string): Removal | undefined {
    const r = new Reader(data.subarray(offset, offset + size), 0, name);
    const version = r.u32();
    r.bytes(r.u32() * 24);
    if (version < 2) return undefined;
    r.bytes(r.u32() * 2);
    if (version < 3) return undefined;
    r.bytes(2);
    if (version < 4) return undefined;
    const [count] = r.read("HH") as [number, number];
    r.bytes(count * 8);
    if (version < 5) return undefined;
    const masks: number[] = [];
    for (let n = r.u32(); n > 0; n--) masks.push(r.u32());
    return { masks, flags: r.u32() };
}

export interface Frame {
    rotation: number[];
    position: number[];
    parent: number;
}

export interface Atomic {
    frame: number;
    geometry: number;
    flags: number;
    // its extension's chunks as the game reads them (readAtomicChunks); absent where an atomic was made, not read
    extension?: Chunk[];
}

// The game's atomic data (0x294AF01) is read by what it holds, not by its chunk's size (THPS3's reader, 0x004FE2C0:
// u32 version, a byte count, 40 bytes, and from version 2 two more bytes) - and a few skins' (pant_cargoshorts.skn...)
// say 52 bytes where it holds 47. The game's stream then goes on from where the reader stopped, while the extension's
// walk counts down the sizes the chunks say: the atomic ends where the reads ended.
export function atomicDataSize(data: Buffer, offset: number, name: string): number {
    if (offset + 4 > data.length) throw new FormatError(`${name}: atomic data past the end at 0x${hex(offset)}`);
    return data.readUInt32LE(offset) >= 2 ? 47 : 45;
}

// An atomic's chunks (its struct, its extension) and its extension's, walked as the game reads them: [the struct, the
// extension's chunks with the sizes read, the offset the atomic ends at].
export function readAtomicChunks(data: Buffer, offset: number, size: number, name: string): [Chunk, Chunk[], number] {
    const [skind, ssize, sversion] = chunkHeader(data, offset, name);
    if (skind !== STRUCT || sversion !== VERSION)
        throw new FormatError(`${name}: no atomic struct at 0x${hex(offset)}`);
    const struct: Chunk = [STRUCT, offset + 12, ssize];
    let o = offset + 12 + ssize;
    const [ekind, esize, eversion] = chunkHeader(data, o, name);
    if (ekind !== EXTENSION || eversion !== VERSION)
        throw new FormatError(`${name}: no atomic extension at 0x${hex(o)}`);
    o += 12;
    const extension: Chunk[] = [];
    let left = esize;
    while (left > 0) {
        const [kind, n, version] = chunkHeader(data, o, name);
        if (version !== VERSION)
            throw new FormatError(`${name}: chunk ${hex(kind)} at 0x${hex(o)} has version ${hex(version)}`);
        const read = kind === NEVERSOFT ? Math.min(n, atomicDataSize(data, o + 12, name)) : n;
        extension.push([kind, o + 12, read]);
        o += 12 + read;
        left -= 12 + n;
    }
    if (left !== 0 || o > offset + size)
        throw new FormatError(`${name}: atomic extension at 0x${hex(offset)} overruns`);
    return [struct, extension, o];
}

export interface Clump {
    frames: Frame[];
    geometries: Geometry[];
    atomics: Atomic[];
    checksum: number;
    atomicCount?: number;
    frameList?: Chunk; // its frame list chunk (the frames' extensions: the skins' bone numbers)
}

export function readGeometry(data: Buffer, offset: number, size: number, name: string): Geometry {
    const kids = children(data, offset, offset + size, name);
    const s = only(kids, STRUCT, name, "geometry");
    const r = new Reader(data.subarray(s[1], s[1] + s[2]), 0, name);
    const [flags, , ntri, nvert, targets] = r.read("HHIII") as [number, number, number, number, number];
    r.read("3f");
    const colors: number[][] = [];
    if (flags & GEO_PRELIT) for (let i = 0; i < nvert; i++) colors.push(r.read("4B"));
    const sets = flags & GEO_TEXTURED2 ? 2 : flags & GEO_TEXTURED ? 1 : 0;
    const uvs = readUvSets(r, sets, nvert);
    const triangles: Triangle[] = [];
    for (let i = 0; i < ntri; i++) {
        const [b, a, material, c] = r.read("4H") as [number, number, number, number];
        triangles.push([material, a, b, c]);
    }
    if (targets < 1) throw new FormatError(`${name}: geometry without a morph target`);
    r.read("4f");
    const [hasPositions, hasNormals] = r.read("2I") as [number, number];
    const positions: number[][] = [];
    if (hasPositions) for (let i = 0; i < nvert; i++) positions.push(r.read("3f"));
    const normals: number[][] = [];
    if (hasNormals) for (let i = 0; i < nvert; i++) normals.push(r.read("3f"));
    for (let t = 0; t < targets - 1; t++) {
        r.read("4f");
        const [p, n] = r.read("2I") as [number, number];
        r.bytes(12 * nvert * ((p ? 1 : 0) + (n ? 1 : 0)));
    }
    r.expectEnd();
    const m = only(kids, MATLIST, name, "geometry");
    const g: Geometry = {
        flags,
        colors,
        uvs,
        uvSets: sets,
        triangles,
        positions,
        normals,
        materials: readMaterialList(data, m[1], m[2], name),
        binmesh: null,
    };
    for (const [kind, o, n] of kids) {
        if (kind === EXTENSION) {
            for (const [kind2, o2, n2] of children(data, o, o + n, name)) {
                if (kind2 === BINMESH) g.binmesh = readBinmesh(data, o2, n2, name);
                else if (kind2 === NEVERSOFT_GEOMETRY) {
                    const removal = readRemoval(data, o2, n2, name);
                    if (removal !== undefined) g.removal = removal;
                }
            }
        }
    }
    return g;
}

export function readClump(data: Buffer, offset: number, name: string): [Clump, number] {
    // Returns [clump, the offset after it].
    const [kind0, , version0] = chunkHeader(data, offset, name);
    if (kind0 !== CLUMP || version0 !== VERSION) throw new FormatError(`${name}: no clump at 0x${hex(offset)}`);
    let o = offset + 12;
    const clump: Clump = { frames: [], geometries: [], atomics: [], checksum: 0 };
    for (;;) {
        const [kind, size, version] = chunkHeader(data, o, name);
        if (version !== VERSION)
            throw new FormatError(`${name}: chunk ${hex(kind)} at 0x${hex(o)} has version ${hex(version)}`);
        const body = o + 12;
        if (kind === STRUCT) {
            clump.atomicCount = unpackNumbers("<I", data, body)[0]!;
        } else if (kind === FRAMELIST) {
            clump.frameList = [kind, body, size];
            const kids = children(data, body, body + size, name);
            const s = only(kids, STRUCT, name, "frame list");
            const count = unpackNumbers("<I", data, s[1])[0]!;
            for (let i = 0; i < count; i++) {
                const values = unpackNumbers("<12fiI", data, s[1] + 4 + 56 * i);
                clump.frames.push({
                    rotation: values.slice(0, 9),
                    position: values.slice(9, 12),
                    parent: values[12]!,
                });
            }
        } else if (kind === GEOMETRY_LIST) {
            for (const [kind2, o2, n2] of children(data, body, body + size, name)) {
                if (kind2 === GEOMETRY) clump.geometries.push(readGeometry(data, o2, n2, name));
            }
        } else if (kind === ATOMIC) {
            const [s, extension, end] = readAtomicChunks(data, body, size, name);
            const [frame, geometry, flags] = unpackNumbers("<4I", data, s[1]) as [number, number, number, number];
            clump.atomics.push({ frame, geometry, flags, extension });
            o = end;
            continue;
        } else if (kind === EXTENSION) {
            for (const [kind2, o2, n2] of children(data, body, body + size, name)) {
                if (kind2 === NEVERSOFT && n2 >= 8) clump.checksum = unpackNumbers("<I", data, o2 + 4)[0]!;
            }
            return [clump, body + size];
        } else {
            throw new FormatError(`${name}: chunk ${hex(kind)} in a clump at 0x${hex(o)}`);
        }
        o = body + size;
    }
}

export function readDff(data: Buffer, name = "dff"): Clump[] {
    const clumps: Clump[] = [];
    let offset = 0;
    while (offset < data.length) {
        const [clump, next] = readClump(data, offset, name);
        offset = next;
        if (clump.atomics.length !== clump.atomicCount) {
            throw new FormatError(
                `${name}: clump ${clump.checksum.toString(16).toUpperCase().padStart(8, "0")} has ` +
                    `${clump.atomics.length} atomics, says ${clump.atomicCount}`,
            );
        }
        clumps.push(clump);
    }
    return clumps;
}

// --- textures (.tdx) ---------------------------------------------------------------------------------------------
// A texture dictionary: struct {u16 count, u16 0}, texture natives, an extension. A texture native (D3D8): struct
// {u32 platform 8, u8 filter, u8 addressing, u16, name[128], mask[128], u32 raster format, u32 has alpha, u16 width,
// u16 height, u8 depth, u8 levels, u8 raster type, u8 compression, (palette), per level {u32 size, data}}, an
// extension.

export const RASTER_8888 = 0x0500;
export const RASTER_888 = 0x0600;
export const RASTER_PAL8 = 0x2000;
export const RASTER_PAL4 = 0x4000;
// (round T3CAS2) 16-bit ones - two of THPS3's CAS dictionaries (mask_thomas, metal_r_glove): read as 32-bit BGRA, each
// channel widened by repeating its top bits (A1R5G5B5, R5G6B5, A4R4G4B4 - Direct3D's u16 orders)
export const RASTER_1555 = 0x0100;
export const RASTER_565 = 0x0200;
export const RASTER_4444 = 0x0300;
const widen = (v: number, bits: number): number => (bits === 1 ? v * 255 : (v << (8 - bits)) | (v >> (2 * bits - 8)));
export function expand16(level: Buffer, format: number): Buffer {
    const out = Buffer.alloc((level.length / 2) * 4);
    for (let i = 0; i < level.length / 2; i++) {
        const v = level.readUInt16LE(i * 2);
        let a = 255;
        let r: number;
        let g: number;
        let b: number;
        if (format === RASTER_565) {
            r = widen(v >> 11, 5);
            g = widen((v >> 5) & 0x3f, 6);
            b = widen(v & 0x1f, 5);
        } else if (format === RASTER_4444) {
            a = widen(v >> 12, 4);
            r = widen((v >> 8) & 0xf, 4);
            g = widen((v >> 4) & 0xf, 4);
            b = widen(v & 0xf, 4);
        } else {
            a = widen(v >> 15, 1);
            r = widen((v >> 10) & 0x1f, 5);
            g = widen((v >> 5) & 0x1f, 5);
            b = widen(v & 0x1f, 5);
        }
        out[i * 4] = b;
        out[i * 4 + 1] = g;
        out[i * 4 + 2] = r;
        out[i * 4 + 3] = a;
    }
    return out;
}

export interface TdxTexture {
    name: string;
    mask: string;
    filter: number;
    addressing: number;
    format: number;
    hasAlpha: number;
    width: number;
    height: number;
    depth: number;
    type: number;
    compression: number;
    levels: Buffer[];
}

export function readTdx(data: Buffer, name = "tdx"): TdxTexture[] {
    const [kind0, size0] = chunkHeader(data, 0, name);
    if (kind0 !== TEXTURE_DICTIONARY || 12 + size0 !== data.length)
        throw new FormatError(`${name}: not a texture dictionary`);
    const textures: TdxTexture[] = [];
    for (const [kind, o, n] of children(data, 12, 12 + size0, name)) {
        if (kind !== TEXTURE_NATIVE) continue;
        const kids = children(data, o, o + n, name);
        const s = only(kids, STRUCT, name, "texture native");
        const r = new Reader(data.subarray(s[1], s[1] + s[2]), 0, name);
        const [platform, filter, addressing] = r.read("IBBH") as [number, number, number, number];
        if (platform !== 8) throw new FormatError(`${name}: texture platform ${platform}`);
        const texName = cstring(r.bytes(128));
        const mask = cstring(r.bytes(128));
        const [format, hasAlpha, width, height, depth, levels, type, compression] = r.read("IIHHBBBB") as [
            number,
            number,
            number,
            number,
            number,
            number,
            number,
            number,
        ];
        const sixteen =
            depth === 16 && [RASTER_1555, RASTER_565, RASTER_4444].includes(format & 0xf00) && !(format & 0xf000);
        const t: TdxTexture = {
            name: texName,
            mask,
            filter,
            addressing,
            format: sixteen ? (format & ~0xf00) | RASTER_8888 : format,
            hasAlpha,
            width,
            height,
            depth: sixteen ? 32 : depth,
            type,
            compression,
            levels: [],
        };
        if (
            !sixteen &&
            (format & (RASTER_PAL8 | RASTER_PAL4) ||
                compression ||
                depth !== 32 ||
                ((format & 0xf00) !== RASTER_8888 && (format & 0xf00) !== RASTER_888))
        ) {
            throw new FormatError(
                `${name}: texture ${t.name} is format ${hex(format)} depth ${depth} compression ${compression} ` +
                    "(only 32-bit and 16-bit ones are read)",
            );
        }
        for (let i = 0; i < levels; i++) {
            const level = r.bytes(r.u32());
            const w = Math.max(1, width >> i);
            const h = Math.max(1, height >> i);
            if (level.length !== w * h * (sixteen ? 2 : 4) || (sixteen && compression))
                throw new FormatError(`${name}: texture ${t.name} level ${i} is ${level.length} bytes`);
            t.levels.push(sixteen ? expand16(level, format & 0xf00) : level);
        }
        r.expectEnd();
        textures.push(t);
    }
    return textures;
}
