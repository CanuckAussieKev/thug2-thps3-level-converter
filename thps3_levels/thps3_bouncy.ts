// THPS3's `BouncyObj_Go <vector> [FLAG_MAX_COORDS]` in THUG2's terms (a statement rewrite for script_port's
// Translator, THPS3 only; round THPS3GOALS part 2).
//
// THPS3 (THPS3.exe 0x00483230, the bouncy object's member functions: BouncyObj_PlayerCollisionOff 0xF64EF88E,
// BouncyObj_PlayerCollisionOn 0xF9055D81, BouncyObj_Go 0xFEA0E952) reads the unnamed vector (default (0,0,0)), with
// FLAG_MAX_COORDS turns it from 3ds Max's axes (0x0040FD30: x = -x, y = -z, z = y), and sets the object going
// (0x004842A0): the vector is its velocity (world space, inches per second - its update 0x00488910 moves it by
// velocity x frame time and takes gravity off the vertical one), a bounce sound by its speed, the state "bouncing"
// and its `Bounce` exception (0x7DC30BA6). Its spin it picks at random on the first frame of a bounce.
//
// (A source rewrite, not a Translator rewrite: the translator checks a statement by the command it was given.)
//
// The converter makes THPS3's BouncyObjects THUG2 rigid bodies (a LevelObject with the Bouncy flag - thps3_levels.ts
// levelObject), whose RigidBody_SetVelocities (0x0042DEB0) sets the body's velocity (world space, per second) and
// wakes it: the same start. Rewritten to `RigidBody_SetVelocities vel=<the vector>` (in THUG2's axes when FLAG_MAX_COORDS
// was given). THUG2's body takes its spin from its contacts (the rigid body replaces THPS3's bouncy object: THPS3's
// random spin, bounce sound and Bounce exception are the rigid body's own - docs/level-port-compromises.md).
// 191 statements: the debris of Suburbia's fence, pumpkins and flying boards, Canada's snowballs and totem head, Rio's
// fence, Cruise Ship's props, cakes, pillars and archway.

import { checksum } from "thug2-level-converter-core/level_port/qb.ts";
import type * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { Tok } from "thug2-level-converter-core/level_port/script_port.ts";
import { pack } from "thug2-level-converter-core/lib/struct.ts";

const BOUNCY_GO = checksum("BouncyObj_Go");
const SET_VELOCITIES = checksum("RigidBody_SetVelocities");
const VEL = checksum("vel");
const FLAG_MAX_COORDS = checksum("FLAG_MAX_COORDS");
const VECTOR = 0x1e;
const EOL = [0x01, 0x02];

// THUG2's statement for THPS3's `BouncyObj_Go ...` (its tokens); null (left out) when it has no plain vector.
export function thps3BouncyGo(toks: Tok[]): Tok[] | null {
    const head = toks[0]!;
    const at = head.i;
    let vector: [number, number, number] = [0, 0, 0];
    let max = false;
    const tail: Tok[] = [];
    for (const t of toks.slice(1)) {
        if (t.t === VECTOR && t.p.length >= 12) vector = [t.p.readFloatLE(0), t.p.readFloatLE(4), t.p.readFloatLE(8)];
        else if (t.t === 0x16 && t.name() === FLAG_MAX_COORDS) max = true;
        else if (EOL.includes(t.t)) tail.push(t);
        else return null; // (anything else - a parameter THPS3's Go doesn't read: no THPS3 script passes one)
    }
    const [x, y, z] = vector;
    const vel = max ? [-x, -z, y] : [x, y, z];
    return [
        new Tok(0x16, pack("<I", SET_VELOCITIES), at),
        new Tok(0x16, pack("<I", VEL), at),
        new Tok(0x07, Buffer.alloc(0), at),
        new Tok(VECTOR, pack("<fff", vel[0]! + 0, vel[1]! + 0, vel[2]! + 0), at),
        ...tail,
    ];
}

// `sources` (the translator's, as thps3_links.ts expandLinks gives them) with every `BouncyObj_Go` statement rewritten -
// before translation, so the translator checks THUG2's command (its rigid-body member: run only by the converted bouncy
// objects, BOUNCY context). A source with no such statement is returned as it is; one with some is copied (the sources
// are shared by every level of a convert). Returns the sources and the count rewritten.
export function rewriteBouncyGo(sources: readonly scriptPort.Source[]): [scriptPort.Source[], number] {
    let count = 0;
    const out = sources.map((s) => {
        let copy: scriptPort.Source | null = null;
        for (const [name, body] of s.scripts) {
            if (!body.some((t) => t.t === 0x16 && t.name() === BOUNCY_GO)) continue;
            const made: Tok[] = [];
            let line: Tok[] = [];
            const flush = (): void => {
                // (the statement's command: its first name, after any random-choice tokens)
                const k = line.findIndex((t) => t.t === 0x16);
                if (k >= 0 && line[k]!.name() === BOUNCY_GO && line.slice(0, k).every((t) => !EOL.includes(t.t))) {
                    const rewritten = thps3BouncyGo(line.slice(k));
                    if (rewritten !== null) {
                        made.push(...line.slice(0, k), ...rewritten);
                        count += 1;
                        line = [];
                        return;
                    }
                }
                made.push(...line);
                line = [];
            };
            for (const t of body) {
                line.push(t);
                if (EOL.includes(t.t)) flush();
            }
            flush();
            if (copy === null) {
                copy = Object.create(Object.getPrototypeOf(s) as object) as scriptPort.Source;
                Object.assign(copy, s);
                (copy as { scripts: Map<number, Tok[]> }).scripts = new Map(s.scripts);
            }
            copy.scripts.set(name, made);
        }
        return copy ?? s;
    });
    return [out, count];
}
