// NOT ORIGINAL - thps3_cameras.ts: THPS3's .bsp cameras read and written as THUG2's camera .ska.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CAMERA_FLAGS, type CameraFrame, cameraPose, readCameras, thug2CameraSka } from "./thps3_cameras.ts";

// The camera's look and up as THUG2 makes them from a key (0x00463AA0: the rows of the quaternion's rotation matrix;
// the camera looks along -row 2).
function looks(q: readonly number[]): { forward: number[]; up: number[] } {
    const [x, y, z, w] = q as [number, number, number, number];
    const row1 = [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)];
    const row2 = [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
    return { forward: row2.map((v) => -v), up: row1 };
}

const close = (a: readonly number[], b: readonly number[]): boolean => a.every((v, i) => Math.abs(v - b[i]!) < 1e-5);

// Foundry's Cam_Goals' first frame (Foun.bsp): from (-4916.17, -60, 1394.44) at (-4240.67, -180, 1004.44).
const FRAME: CameraFrame = {
    time: 0,
    position: [-4916.168, -60.0006, 1394.4395],
    target: [-4240.6655, -180.0007, 1004.4387],
    up: [0.13206, 0.98837, -0.0762],
};

test("a frame's camera: THPS3's look and up as they are (the .bsp's space is THUG2's world)", () => {
    const pose = cameraPose(FRAME);
    assert.ok(close(pose.position, [-4916.168, -60.0006, 1394.4395]));
    const d = [675.5025, -120.0001, -390.0008]; // (target - position)
    const n = Math.hypot(...d);
    const { forward, up } = looks(pose.quat);
    assert.ok(close(forward, [d[0]! / n, d[1]! / n, d[2]! / n]), `forward ${forward}`);
    assert.ok(Math.abs(up[1]! - 0.98837) < 1e-3 && up[2]! < 0, `up ${up}`);
    assert.ok(Math.abs(Math.hypot(...pose.quat) - 1) < 1e-9);
});

// A .bsp of one world with the cameras' chunk in its extension (as Foun.bsp: version 2, the table, the frames).
function bsp(frames: { kind: number; f: CameraFrame }[]): Buffer {
    const chunk = (kind: number, body: Buffer): Buffer => {
        const h = Buffer.alloc(12);
        h.writeUInt32LE(kind, 0);
        h.writeUInt32LE(body.length, 4);
        h.writeUInt32LE(0x310, 8);
        return Buffer.concat([h, body]);
    };
    const head = Buffer.alloc(28 + 12 + 4);
    head.writeUInt32LE(2, 0);
    head.writeUInt32LE(1, 24);
    head.writeUInt32LE(0x76e68820, 28);
    head.writeUInt32LE(0, 32);
    head.writeUInt32LE(frames.length, 36);
    head.writeUInt32LE(frames.length, 40);
    const body = frames.map(({ kind, f }) => {
        const b = Buffer.alloc(64);
        b.writeUInt32LE(kind, 0);
        [f.time, ...f.position, ...f.target, ...f.up].forEach((v, i) => {
            b.writeFloatLE(v, 4 + i * 4);
        });
        return b;
    });
    const ns = chunk(0x0294af01, Buffer.concat([head, ...body]));
    return chunk(0x0b, chunk(0x03, ns));
}

test("the cameras of a .bsp: frames in order, events left out; THUG2's .ska of them", () => {
    const second = { ...FRAME, time: 1 / 60, position: [-4912.6, -60, 1397.7] };
    const cams = readCameras(
        bsp([
            { kind: 0, f: FRAME },
            { kind: 1, f: FRAME },
            { kind: 0, f: second },
        ]),
    );
    assert.equal(cams.length, 1);
    assert.equal(cams[0]!.checksum, 0x76e68820);
    assert.equal(cams[0]!.frames.length, 2);
    const ska = thug2CameraSka(cams[0]!);
    assert.equal(ska.readUInt32LE(4), CAMERA_FLAGS);
    assert.ok(Math.abs(ska.readFloatLE(8) - 1 / 60) < 1e-6);
    assert.deepEqual(
        [ska.readUInt32LE(12), ska.readUInt32LE(16), ska.readUInt32LE(20), ska.readUInt32LE(24)],
        [1, 2, 2, 0],
    );
    assert.deepEqual([ska.readInt16LE(28), ska.readInt16LE(30)], [2, 2]);
    assert.equal(ska.length, 32 + 4 * 16);
    // (the second key: frame 1; its translation as THPS3's)
    assert.equal(ska.readUInt16LE(32 + 16) & 0x7fff, 1);
    assert.equal(ska.readUInt16LE(32 + 32 + 16), 1);
    assert.ok(Math.abs(ska.readFloatLE(32 + 32 + 16 + 12) - 1397.7) < 1e-3);
    // (a world without the chunk: no cameras)
    const bare = Buffer.alloc(12);
    bare.writeUInt32LE(0x0b, 0);
    bare.writeUInt32LE(0x310, 8);
    assert.deepEqual(readCameras(bare), []);
});
