// NOT ORIGINAL - tests of THPS3's prefix= as THUG2 finds it (thps3_prefixes.ts, round T3LA).

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Statement } from "thug2-level-converter-core/level_port/qb.ts";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { missedNodes, passedPrefixes, stringPrefixes, stringPrefixesNs, thug2Finds } from "./thps3_prefixes.ts";

const name = (text: string): [number, Buffer] => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(qb.checksum(text));
    return [0x16, b];
};
const str = (text: string): [number, Buffer] => [0x1b, Buffer.from(`${text}\0`, "latin1")];
const eq: [number, Buffer] = [0x07, Buffer.alloc(0)];

test("the prefix= texts a script passes (prefix and any *_prefix key), other strings not", () => {
    const names = new Map(["prefix", "trigger_prefix", "text"].map((t) => [qb.checksum(t), t]));
    const body: Statement[] = [
        [name("SendFlag"), name("prefix"), eq, str("Quake_Check"), name("LEVEL_QUAKE_01")],
        [name("Kill"), name("trigger_prefix"), eq, str("TRG_Foo")],
        [name("LaunchPanelMessage"), name("text"), eq, str("Quake Rail!")],
    ];
    assert.deepEqual([...passedPrefixes([body], names)].sort(), ["Quake_Check", "TRG_Foo"]);
});

test("THUG2's rule: the part before a '_' (not TRG) or before the closing digits; a text ending '_' as written", () => {
    assert.equal(thug2Finds("Quake_Checker", "Quake"), true);
    assert.equal(thug2Finds("Quake_Checker", "Quake_Check"), false); // (THPS3 finds it - the earthquake's checker)
    assert.equal(thug2Finds("TRG_Car_Traffic_01", "TRG"), false);
    assert.equal(thug2Finds("Car_Traffic_01", "Car_Traffic_"), true);
    assert.equal(thug2Finds("CarOverpass01", "CarOverpass"), true);
    assert.equal(thug2Finds("CarOverpass01b", "CarOverpass"), false);
    // (round CASSETTE2: THPS3's front end hides its TV pictures by "ss_go_TV_" - THUG2 has "ss_go_TV", not it)
    assert.equal(thug2Finds("ss_go_TV_can", "ss_go_TV_"), false);
    assert.equal(thug2Finds("ss_go_TV_can", "ss_go_TV"), true);
});

test("the string prefixes: the texts THPS3 finds a node by and THUG2 doesn't, and the level's global of them", () => {
    const nodes = ["Quake_Checker", "Quake_North", "Car_Traffic_01", "CarOverpass01"];
    const listed = stringPrefixes(["Quake_Check", "Car_Traffic_", "CarOverpass", "Nothing"], nodes);
    assert.deepEqual(listed, ["Quake_Check"]);
    assert.equal(missedNodes(listed, nodes), 1);
    assert.equal(
        stringPrefixesNs("thps3_la_NodeArray", listed),
        'thps3_la_NodeArray_string_prefixes = [\n    "Quake_Check"\n]\n',
    );
    assert.equal(stringPrefixesNs("thps3_la_NodeArray", []), "");
});
