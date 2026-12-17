// THPS3's vehicles as THUG2 Vehicles with THPS3's own models (round T3CARS).
//
// Every THPS3 node of Class=Vehicle is THPS3's one vehicle object (the node class 0xE47F1B79 -> 0x00485760, set up by
// 0x004849E0 with the CarExceptions): cars, karts, trucks, boats, planes, snowmobiles alike. Each frame it
// (0x00484DB0):
//   - turns its model's wheels (0x00484920 over the clump's atomics): every atomic on a frame other than the clump's
//     root is a wheel - its frame's rotation reset, turned about Z by the steering when the frame lies at y < 0 (the
//     front), then about X by the spin (the spin grows with the path speed; only within 600 units of the camera);
//   - tests every skater against its model's box (0x00484C00 -> 0x0048AB90) and hands a hit to the skater
//     (0x004AA4E0: CarPlant, CarBail or FlailLeft) - the engine's car contact (src/engine/objects/car_contact.h),
//     given the box here (contactBox). A THPS3 vehicle model has no collision of its own: the box is all the skater
//     meets.
// In THUG2 such an object is a Vehicle: spawn_automobile gives it THUG2's car physics component, which turns a boned
// model's wheels by their names (car_physics.cpp refresh_bone_rig: Car_Wheel01 / 02 steered and spun, 03 - 06 spun),
// and car_add_components its model, skeleton and node array (no collision, rails or skitching here: THPS3's model has
// none of them). THPS3's model is written as a THUG2 model on a skeleton of its own (SKELETON): the clump's root (its
// body) is bone 0, each wheel frame a bone of the wheel's role - the front ones Car_Wheel01 / 02, the others Car_Wheel03
// onwards. THUG2's own car skeleton has two front and two back wheels; THPS3's Airport baggage train has five axles
// behind and three in front, so the THPS3 skeleton has FRONT front and REAR back slots (unused slots: a bone without
// geometry).

import { FormatError } from "thug2-level-converter-core/level_port/binio.ts";
import { PATH_SCRIPT_KEYS } from "thug2-level-converter-core/level_port/path_spawns.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import type * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { nameTok } from "thug2-level-converter-core/level_port/script_port.ts";
import * as skeleton from "thug2-level-converter-core/level_port/thug2_skeleton.ts";
import type * as thps3 from "./thps3.ts";

// The skeleton the vehicles' nodes name (skeletonName) and the file the level's load_level_anims loads.
export const SKELETON = "thps3_car";
export const SKELETON_FILE = `skeletons/${SKELETON}.ske`;
// The models' folder under the overlay's models, and their files' prefix: THPS3's model names are a namespace of their
// own (a model's node array is the global <stem>_NodeArray, shared by every loaded model - THPS4's port's STEM_PREFIX).
export const MODELS_FOLDER = "thps3";
export const STEM_PREFIX = "thps3_";

// The node's model in THUG2: models\thps3\<model>\thps3_<model>.mdl (lower case).
export function thug2Model(model: string): string {
    const m = model.toLowerCase();
    return `${MODELS_FOLDER}\\${m}\\${STEM_PREFIX}${m}.mdl`;
}

// The skeleton's bones, in order: the root (the clump's root frame and the body on it), THUG2's tilting body bone
// ("car" - THPS3's bodies don't tilt: no geometry on it), two front wheels, REAR back wheels, then the other front
// wheels (FRONT in all). THUG2's car physics measures the wheel base from bone 2 (a front wheel) to bone 4 (a back one -
// its seal), so the back wheels come before the extra front ones.
export const FRONT = 3;
export const REAR = 5;
export const BONES: readonly string[] = [
    "Car_Shadow",
    "car",
    "Car_Wheel01",
    "Car_Wheel02",
    "Car_Wheel03",
    "Car_Wheel04",
    "Car_Wheel05",
    "Car_Wheel06",
    "Car_Wheel07",
    "Car_Wheel08",
];
const FIRST_FRONT = 2;
const FIRST_REAR = 4;
const MORE_FRONT = FIRST_REAR + REAR;
// Each slot's hierarchy object name - what THUG2's car physics turns it as: Car_Wheel01 / 02 steered and spun,
// Car_Wheel03 - 06 spun. The fifth back slot takes Car_Wheel03's role, the third front one Car_Wheel01's (THPS3 spins
// every wheel and steers every front one: Airport's baggage train has three axles in front, five behind).
const ROLES: readonly string[] = [...BONES.slice(0, 8), "Car_Wheel03", "Car_Wheel01"];
export const HIERARCHY_SIZE = 0x50;

// The skeleton file (THUG2's .ske.xbx): every bone at rest where the model's hierarchy puts it (THUG2's car.ske.xbx is
// the same: identity rest poses, every bone under the root).
export function skeletonFile(): Buffer {
    return skeleton.writeSkeleton(
        BONES.map((name, i) => ({ name, parent: i === 0 ? -1 : 0, mirror: -1, q: skeleton.IDENTITY, t: [0, 0, 0] })),
    );
}

// The script that loads the skeleton (a level's load_level_anims runs it: loadAnimsNs's `own`).
export function skeletonScript(): [string, string] {
    const name = `${SKELETON}_skeleton`;
    return [name, `script ${name} {\n    LoadSkeleton name="${SKELETON_FILE}" ${SKELETON}\n}\n`];
}

// The clump's frames as bone slots: {frame index: slot}. The root frame (0) is slot 0; a wheel frame - a child of the
// root carrying an atomic - a front slot when it lies at y < 0 (0x00484920's test), else a back slot, in frame order.
export function boneSlots(clump: thps3.Clump, model: string): Map<number, number> {
    const slots = new Map<number, number>([[0, 0]]);
    let front = 0;
    let rear = 0;
    const used = [...new Set(clump.atomics.map((a) => a.frame))].sort((a, b) => a - b);
    for (const f of used) {
        if (f === 0) continue;
        const frame = clump.frames[f];
        if (frame === undefined) throw new FormatError(`${model}: an atomic on frame ${f} of ${clump.frames.length}`);
        if (frame.parent !== 0)
            throw new FormatError(`${model}: frame ${f}'s parent is ${frame.parent}, not the root - not a wheel frame`);
        if (frame.position[1]! < 0) {
            if (front >= FRONT) throw new FormatError(`${model}: more than ${FRONT} front wheel frames`);
            slots.set(f, front < 2 ? FIRST_FRONT + front : MORE_FRONT + front - 2);
            front += 1;
        } else {
            if (rear >= REAR) throw new FormatError(`${model}: more than ${REAR} back wheel frames`);
            slots.set(f, FIRST_REAR + rear++);
        }
    }
    return slots;
}

// The model's hierarchy (THUG2's model hierarchy objects, 0x50 bytes each: checksum, parent's checksum, u16 parent
// index (0xFFFF: none), u8 bone, u8, u32, the 4x4 matrix relative to the parent - rows right, up, at, position, as
// THPS3's frames): the root with its frame's matrix (THPS3's models: Z up turned Y up), a wheel at its frame's
// position with no rotation (0x00484920 resets a wheel frame's rotation each frame before it turns it), an unused slot
// at the root's origin.
export function hierarchy(clump: thps3.Clump, slots: ReadonlyMap<number, number>): Buffer {
    const out = Buffer.alloc(HIERARCHY_SIZE * BONES.length);
    const byslot = new Map([...slots].map(([frame, slot]) => [slot, frame]));
    const root = qb.checksum(ROLES[0]!);
    for (let slot = 0; slot < BONES.length; slot++) {
        const at = slot * HIERARCHY_SIZE;
        out.writeUInt32LE(qb.checksum(ROLES[slot]!), at);
        out.writeUInt32LE(slot === 0 ? 0 : root, at + 4);
        out.writeUInt16LE(slot === 0 ? 0xffff : 0, at + 8);
        out.writeUInt8(slot, at + 10);
        const frame = byslot.get(slot);
        const f = frame === undefined ? undefined : clump.frames[frame];
        const rotation = slot === 0 && f !== undefined ? f.rotation : [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const position = f === undefined ? [0, 0, 0] : f.position;
        const rows = [
            [...rotation.slice(0, 3), 0],
            [...rotation.slice(3, 6), 0],
            [...rotation.slice(6, 9), 0],
            [...position.slice(0, 3), 1],
        ];
        rows.flat().forEach((v, k) => {
            out.writeFloatLE(v, at + 16 + 4 * k);
        });
    }
    return out;
}

// The sector checksum of a bone slot's geometry (the model's own sector names: one per bone).
export function slotSector(slot: number): number {
    return qb.checksum(BONES[slot]!);
}

// THPS3's box of the model (0x004FB390 / 0x004FB2C0, the vehicle's set-up 0x004849E0 keeps it at +0x5C): every
// atomic's geometry's vertices as the geometry has them (not through their frames), Z up turned Y up - (x, z, -y) -
// [min, max].
export function contactBox(clump: thps3.Clump): [number[], number[]] {
    const lo = [0, 0, 0];
    const hi = [0, 0, 0];
    let first = true;
    for (const a of clump.atomics) {
        const g = clump.geometries[a.geometry];
        if (g === undefined) continue;
        for (const [x, y, z] of g.positions) {
            const p = [x!, z!, -y!];
            for (let k = 0; k < 3; k++) {
                if (first || p[k]! < lo[k]!) lo[k] = p[k]!;
                if (first || p[k]! > hi[k]!) hi[k] = p[k]!;
            }
            first = false;
        }
    }
    return [lo, hi];
}

// --- the vehicles' own scripts ---------------------------------------------------------------------------------------
// THPS3's traffic runs THPS3's Car_Generic01 (sk3_scripts.qb) and its helpers; THUG2 has scripts of the same names
// (Car_Generic01 in sk4_scripts.qb: THPS4's / THUG's traffic, with skitching and other speeds), which the translator
// takes over a source script of the name. The vehicles keep THPS3's: every script THPS3 defines that a Vehicle node's
// trigger script reaches (called, spawned or passed by name) and THUG2 also defines as a script is renamed OWN_PREFIX +
// its name in every source - its body and every reference -, so the translator brings THPS3's.
export const OWN_PREFIX = "THPS3_";

// The renames {THPS3 name: our name} for `roots` (the vehicles' trigger scripts) over `sources`.
export function ownScriptRenames(
    sources: readonly scriptPort.Source[],
    thug2Scripts: { has(name: number): boolean },
    roots: Iterable<number>,
): Map<number, string> {
    const defined = new Map<number, [scriptPort.Source, scriptPort.Tok[]]>();
    for (const s of sources) for (const [name, body] of s.scripts) if (!defined.has(name)) defined.set(name, [s, body]);
    const seen = new Set<number>();
    const todo = [...roots];
    const out = new Map<number, string>();
    while (todo.length) {
        const name = todo.pop()!;
        if (seen.has(name)) continue;
        seen.add(name);
        const found = defined.get(name);
        if (found === undefined) continue;
        const [source, body] = found;
        if (thug2Scripts.has(name)) {
            const text = source.names.get(name);
            if (text === undefined)
                throw new FormatError(`${source.label}: script ${name.toString(16)} has no name text`);
            out.set(name, `${OWN_PREFIX}${text}`);
        }
        for (const t of body) {
            const n = t.name();
            if (n !== null && defined.has(n) && !seen.has(n)) todo.push(n);
        }
    }
    return out;
}

// `sources` with the renames applied: each renamed script's body under its new name, every name token of an old name
// the new one (a source with nothing to change is returned as it is; one with some is copied - the sources are shared
// by every level of a convert). Returns the sources and the number of references renamed.
export function renameScripts(
    sources: readonly scriptPort.Source[],
    renames: ReadonlyMap<number, string>,
): [scriptPort.Source[], number] {
    if (!renames.size) return [[...sources], 0];
    const to = new Map([...renames].map(([k, v]) => [k, qb.checksum(v)]));
    let count = 0;
    const out = sources.map((s) => {
        const touched = [...s.scripts].some(
            ([name, body]) => to.has(name) || body.some((t) => t.t === 0x16 && to.has(t.name()!)),
        );
        if (!touched) return s;
        const copy = Object.create(Object.getPrototypeOf(s) as object) as scriptPort.Source;
        Object.assign(copy, s);
        const scripts = new Map<number, scriptPort.Tok[]>();
        const names = new Map(s.names);
        for (const [name, body] of s.scripts) {
            const made = body.map((t) => {
                const n = t.t === 0x16 ? t.name()! : null;
                if (n === null || !to.has(n)) return t;
                count += 1;
                return nameTok(to.get(n)!, t.i);
            });
            const own = to.get(name);
            scripts.set(own ?? name, made);
        }
        for (const v of renames.values()) names.set(qb.checksum(v), v);
        (copy as { scripts: Map<number, scriptPort.Tok[]> }).scripts = scripts;
        (copy as { names: Map<number, string> }).names = names;
        return copy;
    });
    return [out, count];
}

// The nodes' TriggerScript / path script (SpawnObjScript, SwitchObjScript) naming a renamed script given its new name; returns the new names used.
export function renameNodeScripts(converted: readonly qb.Struct[], renames: ReadonlyMap<number, string>): string[] {
    const used = new Set<string>();
    if (!renames.size) return [];
    const keys = new Set(["TriggerScript", ...PATH_SCRIPT_KEYS].map(qb.checksum));
    for (const node of converted) {
        node.entries = node.entries.map((e) => {
            const [k, v] = e;
            if (k === null || !keys.has(k.value) || !(v instanceof qb.Name)) return e;
            const to = renames.get(v.value);
            if (to === undefined) return e;
            used.add(to);
            return [k, new qb.Name(qb.checksum(to))];
        });
    }
    return [...used].sort();
}
