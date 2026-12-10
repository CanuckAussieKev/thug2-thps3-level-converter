// NOT ORIGINAL - THPS3's camera animations (the goals' fly-overs: CameraStart's "Cam_Goals", CameraTape's
// "Cam_Goal_04"...) as THUG2's camera .ska, for the ported career's classic intro (round C3RUN).
//
// THPS3 keeps a level's cameras in its .bsp: the world's extension holds a Neversoft chunk (0x0294AF01) of
//   u32 version (2), 20 bytes of zeros, u32 count, count x {u32 name checksum, u32 offset, u32 frames} (the offset in
//   bytes from the first frame), u32 frames in all, then the frames, 64 bytes each:
//   u32 kind (0: a camera frame, 1: an event - a script's name, 56 bytes of text, e.g. Foundry's "TestCameraScript"),
//   f32 time (seconds), f32 x3 position, f32 x3 the point it looks at, f32 x3 its up (unit, square to the look),
//   f32 (0.043 mostly - not used here), 3 zeros, a zero.
// The positions are in the level geometry's space - the .bsp's, which the converter keeps as THUG2's world - not the
// node array's (THPS3's Position, whose z the game negates): Canada's tape camera looks at (5777, 491, 7363), its
// TRG_Goal_Secret_Tape's Position is (5777, 504, -7354). Across the nine camera levels a frame's target lies nearer a
// node with the nodes' z negated (as the world) for 32,938 of 35,843 frames, and Canada's and LA's positions fall
// outside their geometry with z negated (round C3FIX: round C3RUN negated it - Canada's intro looked at the level
// from outside). So x, y, z is THUG2's as they are.
//
// THUG2's camera .ska (one bone; flags as THUG2's own level cameras, e.g. CA's Cam_Score.ska: 0x1E410100 - float keys,
// 16-byte keys, i16 key counts): u32 version 1, u32 flags, f32 duration, u32 bones (1), u32 rotation keys,
// u32 translation keys, u32 custom keys (0), i16 x2 the bone's key counts, then the rotation keys {u16 frame (60ths of
// a second; 0x8000: w negative), u16 0, f32 x, y, z} and the translation keys {u16 frame, u16 0, f32 x, y, z}.
// The camera movie (CameraAnimMovie::place_camera, 0x00587A50) puts the translation in the camera's position and makes
// its matrix from the rotation (0x00463AA0): rows right, up, at - the rows of the rotation matrix of the quaternion -
// and the camera looks along -at (render_pc draw_frame: forward = -row 2).

import { FormatError } from "thug2-level-converter-core/level_port/binio.ts";
import { children, chunkHeader, EXTENSION, NEVERSOFT, VERSION, WORLD } from "./thps3.ts";

export interface CameraFrame {
    time: number; // seconds
    position: readonly number[]; // THPS3's (node space)
    target: readonly number[];
    up: readonly number[];
}

export interface LevelCamera {
    checksum: number; // its name's checksum (the scripts name it: CameraStart="Cam_Goals")
    frames: CameraFrame[]; // its camera frames (events left out)
}

const FRAME_BYTES = 64;
const EVENT = 1;

// The cameras of a level's .bsp ([] when its world has none).
export function readCameras(data: Buffer, name = "bsp"): LevelCamera[] {
    const [kind, size] = chunkHeader(data, 0, name);
    if (kind !== WORLD || 12 + size !== data.length) throw new FormatError(`${name}: not a world`);
    const extensions = children(data, 12, 12 + size, name).filter((k) => k[0] === EXTENSION);
    const world = extensions.at(-1);
    if (world === undefined) return [];
    const chunk = children(data, world[1], world[1] + world[2], name).find((k) => k[0] === NEVERSOFT);
    if (chunk === undefined) return [];
    const [, at, length] = chunk;
    const end = at + length;
    if (length < 28 || data.readUInt32LE(at) !== 2) throw new FormatError(`${name}: cameras: version not 2`);
    const count = data.readUInt32LE(at + 24);
    const table = at + 28;
    const base = table + count * 12 + 4;
    if (base > end) throw new FormatError(`${name}: cameras: the table runs past the chunk`);
    const total = data.readUInt32LE(base - 4);
    if (base + total * FRAME_BYTES !== end)
        throw new FormatError(
            `${name}: cameras: ${total} frames don't end the chunk (version ${VERSION.toString(16)})`,
        );
    const out: LevelCamera[] = [];
    for (let i = 0; i < count; i++) {
        const checksum = data.readUInt32LE(table + i * 12);
        const offset = data.readUInt32LE(table + i * 12 + 4);
        const frames = data.readUInt32LE(table + i * 12 + 8);
        if (offset % FRAME_BYTES !== 0 || base + offset + frames * FRAME_BYTES > end)
            throw new FormatError(`${name}: camera ${checksum.toString(16)} past the frames`);
        const camera: LevelCamera = { checksum, frames: [] };
        for (let f = 0; f < frames; f++) {
            const o = base + offset + f * FRAME_BYTES;
            const frameKind = data.readUInt32LE(o);
            if (frameKind === EVENT) continue;
            if (frameKind !== 0)
                throw new FormatError(`${name}: camera ${checksum.toString(16)}: frame kind ${frameKind}`);
            const fl = (k: number): number => data.readFloatLE(o + 4 + k * 4);
            camera.frames.push({
                time: fl(0),
                position: [fl(1), fl(2), fl(3)],
                target: [fl(4), fl(5), fl(6)],
                up: [fl(7), fl(8), fl(9)],
            });
        }
        out.push(camera);
    }
    return out;
}

type Vec = [number, number, number];
const sub = (a: readonly number[], b: readonly number[]): Vec => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: Vec, b: Vec): Vec => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
function unit(v: Vec, what: string): Vec {
    const n = Math.hypot(v[0], v[1], v[2]);
    if (!(n > 1e-6)) throw new FormatError(`${what}: a zero vector`);
    return [v[0] / n, v[1] / n, v[2] / n];
}
const vec = (v: readonly number[]): Vec => [v[0]!, v[1]!, v[2]!];

// A frame's camera in THUG2's world: its position and the quaternion (x, y, z, w) whose rotation matrix's rows are
// right, up and at (at = the look reversed).
export function cameraPose(
    frame: CameraFrame,
    what = "camera",
): { position: Vec; quat: [number, number, number, number] } {
    const position = vec(frame.position);
    const forward = unit(sub(vec(frame.target), position), what);
    const at: Vec = [-forward[0], -forward[1], -forward[2]];
    const right = unit(cross(vec(frame.up), at), what);
    const up = cross(at, right);
    // (rows right, up, at: m[r][c])
    const m = [right, up, at];
    const trace = m[0]![0]! + m[1]![1]! + m[2]![2]!;
    let x: number;
    let y: number;
    let z: number;
    let w: number;
    if (trace > 0) {
        const s = Math.sqrt(trace + 1) * 2;
        w = s / 4;
        x = (m[2]![1]! - m[1]![2]!) / s;
        y = (m[0]![2]! - m[2]![0]!) / s;
        z = (m[1]![0]! - m[0]![1]!) / s;
    } else if (m[0]![0]! > m[1]![1]! && m[0]![0]! > m[2]![2]!) {
        const s = Math.sqrt(1 + m[0]![0]! - m[1]![1]! - m[2]![2]!) * 2;
        w = (m[2]![1]! - m[1]![2]!) / s;
        x = s / 4;
        y = (m[0]![1]! + m[1]![0]!) / s;
        z = (m[0]![2]! + m[2]![0]!) / s;
    } else if (m[1]![1]! > m[2]![2]!) {
        const s = Math.sqrt(1 + m[1]![1]! - m[0]![0]! - m[2]![2]!) * 2;
        w = (m[0]![2]! - m[2]![0]!) / s;
        x = (m[0]![1]! + m[1]![0]!) / s;
        y = s / 4;
        z = (m[1]![2]! + m[2]![1]!) / s;
    } else {
        const s = Math.sqrt(1 + m[2]![2]! - m[0]![0]! - m[1]![1]!) * 2;
        w = (m[1]![0]! - m[0]![1]!) / s;
        x = (m[0]![2]! + m[2]![0]!) / s;
        y = (m[1]![2]! + m[2]![1]!) / s;
        z = s / 4;
    }
    return { position, quat: [x, y, z, w] };
}

export const CAMERA_FLAGS = 0x1e410100;
const HEADER = 28;
const KEY_BYTES = 16;
const FRAME_RATE = 60;
const SIGN = 0x8000;

// A camera as THUG2's .ska. Each frame is a key (THPS3's frames are a 60th of a second apart); a quaternion kept on the
// side of the one before (q and -q are the same turn - the keys are blended between neighbours).
export function thug2CameraSka(camera: LevelCamera, what = "camera"): Buffer {
    const frames = camera.frames;
    if (!frames.length) throw new FormatError(`${what}: no frames`);
    const keys = frames.length;
    const out = Buffer.alloc(HEADER + 4 + keys * 2 * KEY_BYTES);
    const duration = frames.at(-1)!.time;
    out.writeUInt32LE(1, 0);
    out.writeUInt32LE(CAMERA_FLAGS, 4);
    out.writeFloatLE(duration, 8);
    out.writeUInt32LE(1, 12);
    out.writeUInt32LE(keys, 16);
    out.writeUInt32LE(keys, 20);
    out.writeUInt32LE(0, 24);
    out.writeInt16LE(keys, 28);
    out.writeInt16LE(keys, 30);
    const rotations = HEADER + 4;
    const translations = rotations + keys * KEY_BYTES;
    let last: [number, number, number, number] | null = null;
    let lastFrame = -1;
    frames.forEach((f, i) => {
        const frame = Math.round(f.time * FRAME_RATE);
        if (frame <= lastFrame || frame >= SIGN)
            throw new FormatError(`${what}: frame ${i}'s time ${f.time} out of order`);
        lastFrame = frame;
        const pose = cameraPose(f, `${what} frame ${i}`);
        let q = pose.quat;
        if (last !== null && q[0] * last[0] + q[1] * last[1] + q[2] * last[2] + q[3] * last[3] < 0)
            q = [-q[0], -q[1], -q[2], -q[3]];
        last = q;
        const r = rotations + i * KEY_BYTES;
        out.writeUInt16LE(frame | (q[3] < 0 ? SIGN : 0), r);
        out.writeFloatLE(q[0], r + 4);
        out.writeFloatLE(q[1], r + 8);
        out.writeFloatLE(q[2], r + 12);
        const t = translations + i * KEY_BYTES;
        out.writeUInt16LE(frame, t);
        out.writeFloatLE(pose.position[0], t + 4);
        out.writeFloatLE(pose.position[1], t + 8);
        out.writeFloatLE(pose.position[2], t + 12);
    });
    return out;
}
