// NOT ORIGINAL - tests of THPS3's `<command> Links` statements made to name the running node's links
// (thps3_links.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import * as links from "./thps3_links.ts";

// (a compiled script file: `script <name> ... endscript`; names 0x16 + checksum, `=` 0x07, end of line 0x01)
const file = (scripts: [string, string[][]][]): Buffer => {
    const w = (text: string): Buffer => {
        if (text === "=") return Buffer.from([0x07]);
        const b = Buffer.alloc(5);
        b[0] = 0x16;
        b.writeUInt32LE(qb.checksum(text), 1);
        return b;
    };
    return Buffer.concat([
        ...scripts.flatMap(([name, lines]) => [
            Buffer.from([0x23]),
            w(name),
            Buffer.from([0x01]),
            ...lines.flatMap((l) => [...l.map(w), Buffer.from([0x01])]),
            Buffer.from([0x24, 0x01]),
        ]),
        Buffer.from([0x00]),
    ]);
};

const node = (name: string, script: string | null, linked: number[]): qb.Struct =>
    new qb.Struct([
        [new qb.Name(qb.checksum("Name")), new qb.Name(qb.checksum(name))],
        ...(script !== null
            ? ([[new qb.Name(qb.checksum("TriggerScript")), new qb.Name(qb.checksum(script))]] as qb.Entry[])
            : []),
        ...(linked.length ? ([[new qb.Name(qb.checksum("Links")), linked]] as qb.Entry[]) : []),
    ]);

const words = (toks: readonly scriptPort.Tok[]): (number | null)[] =>
    toks.filter((t) => t.t === 0x16).map((t) => t.name());

test("a script one node runs: its Links statements name that node's links", () => {
    const src = new scriptPort.Source(
        file([
            [
                "Bin",
                [
                    ["Kill", "Name", "=", "Trigger"],
                    ["Create", "Links"],
                ],
            ],
        ]),
        "level",
    );
    const array: qb.QbValue[] = [node("Trigger", "Bin", [1, 2]), node("BouncyA", null, []), node("BouncyB", null, [])];
    const [out, report] = links.expandLinks([src], array, new Map(), links.triggerScripts(array));
    const body = out[0]!.scripts.get(qb.checksum("Bin"))!;
    const c = qb.checksum;
    assert.deepEqual(words(body), [
        c("Kill"),
        c("Name"),
        c("Trigger"),
        c("Create"),
        c("name"),
        c("BouncyA"),
        c("Create"),
        c("name"),
        c("BouncyB"),
    ]);
    assert.equal(report.expanded, 1);
    assert.equal(report.copies, 0);
    // (the given source is left as it was)
    assert.ok(words(src.scripts.get(c("Bin"))!).includes(c("Links")));
});

test("a script nodes with different links run: a copy per node, the calls leading to it renamed", () => {
    const src = new scriptPort.Source(
        file([
            ["Pumpkin", [["Obj_SetException", "Ex", "=", "ObjectInRadius", "Scr", "=", "Squash"]]],
            ["Squash", [["Create", "Links"], ["Die"]]],
        ]),
        "level",
    );
    const array: qb.QbValue[] = [
        node("P1", "Pumpkin", [2]),
        node("P2", "Pumpkin", [3]),
        node("Squashed1", null, []),
        node("Squashed2", null, []),
    ];
    const names = new Map(["Pumpkin", "Squash", "P1", "P2"].map((t) => [qb.checksum(t), t]));
    const [out, report] = links.expandLinks([src], array, names, links.triggerScripts(array));
    const c = qb.checksum;
    assert.equal(report.copies, 4);
    const p1 = array[0] as qb.Struct;
    assert.equal((p1.get("TriggerScript") as qb.Name).value, c("Pumpkin__P1"));
    const squash1 = out[0]!.scripts.get(c("Squash__P1"))!;
    assert.ok(words(squash1).includes(c("Squashed1")));
    assert.ok(words(out[0]!.scripts.get(c("Pumpkin__P1"))!).includes(c("Squash__P1")));
    assert.ok(words(out[0]!.scripts.get(c("Squash__P2"))!).includes(c("Squashed2")));
    assert.equal(names.get(c("Squash__P2")), "Squash__P2");
});

test("a script no node runs has its Links statement left out (no links to name - THPS3GOALS)", () => {
    const src = new scriptPort.Source(file([["Startup", [["Create", "Links"]]]]), "level");
    const [out, report] = links.expandLinks([src], [], new Map(), new Map());
    assert.equal(report.noNode, 1);
    assert.ok(!words(out[0]!.scripts.get(qb.checksum("Startup"))!).includes(qb.checksum("Links")));
});
