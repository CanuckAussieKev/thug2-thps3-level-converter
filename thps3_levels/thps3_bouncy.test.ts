// NOT ORIGINAL - (round TWINTH28) unit tests of THPS3's bouncy objects made without a model: THPS3.exe makes a
// BouncyObject with nothing to draw all the same (0x004847A0 -> 0x00483320, its box measured only with a model), so the
// port makes the bouncy LevelObject - THPS3's parameters with it, model "none". No game data needed.

import assert from "node:assert/strict";
import { test } from "node:test";
import { checksum, Name, Struct, Vector } from "thug2-level-converter-core/level_port/qb.ts";
import { PortedNodes } from "./thps3_levels.ts";

const names = new Map<number, string>();
const key = (s: string): Name => {
    names.set(checksum(s), s);
    return new Name(checksum(s));
};
const bouncyNode = (name: string, extra: [Name | null, unknown][] = []): Struct =>
    new Struct([
        [key("Position"), new Vector("vector", [1, 2, 3])],
        [key("Name"), key(name)],
        [key("Class"), key("BouncyObject")],
        [key("Gravity"), 20],
        ...(extra as [Name | null, never][]),
    ]);
const field = (s: Struct, k: string): unknown => s.get(k);

for (const [what, node] of [
    ["no model and no clump of its name", bouncyNode("Bouncy_Trash09")],
    [
        "a model= that is no text (a parameter reference)",
        bouncyNode("TRG_BO_Cone12", [[key("model"), key("BO_Tall_Cone")]]),
    ],
] as const) {
    test(`a THPS3 BouncyObject with ${what}: the bouncy LevelObject, nothing drawn`, () => {
        const made = new PortedNodes(names, [node]);
        const out = made.convert(node, new Set());
        assert.ok(out !== null);
        assert.equal((field(out, "Class") as Name).value, checksum("LevelObject"));
        assert.ok(out.hasFlag("Bouncy"));
        assert.equal(field(out, "Model"), "none");
        const source = field(out, "SourceBouncy");
        assert.ok(source instanceof Struct);
        assert.equal(source.get("Gravity"), 20);
        assert.equal(source.get("ContactBoxMin"), undefined); // (no model: no box - THPS3's radius 0)
        assert.ok(!made.moving.has((node.get("Name") as Name).value)); // (no sector of its name to move)
    });
}
