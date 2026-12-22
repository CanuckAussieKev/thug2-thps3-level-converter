// (round REACH2) The reachability audit's allow-list, and the gate itself when a convert is at hand:
// THPS3_REACH_STAGING=<convert output> THPS3_REACH_THUG2=<THUG2 game folder> THPS3_REACH_THPS3=<THPS3>
// [THPS3_REACH_ENGINE=<the decomp's tools/pipeline/menu_level/engine_started_scripts.json> - the counts were taken
// with it]. Every level the staging holds is audited; its counts must be the allow-list's (fewer: lower the entry).

import assert from "node:assert/strict";
import * as fs from "node:fs";
import { test } from "node:test";
import { defaultAliases, gate, readAllowList } from "thug2-level-converter-core/level_port/reach.ts";
import { auditLevels, engineStartedScripts } from "thug2-level-converter-core/level_port/reach_load.ts";
import { ALLOW_FILE, auditInputs, mechanism } from "./thps3_reach.ts";

const KINDS = new Set([
    "lost node",
    "unreached node",
    "lost script",
    "thug2 stands in",
    "unreached script",
    "lost global",
    "unreached global",
    "prefix finds fewer",
    "prefix not passed",
]);

test("the allow-list: each entry a kind, a mechanism, counts per level and a GAP reason", () => {
    const allow = readAllowList(ALLOW_FILE);
    assert.ok(allow.entries.length > 0);
    const seen = new Set<string>();
    for (const e of allow.entries) {
        assert.ok(KINDS.has(e.kind), e.kind);
        assert.ok(e.mechanism.length > 0);
        assert.match(e.reason, /^GAP: \S/, `${e.kind} / ${e.mechanism}`);
        const key = `${e.kind}\t${e.mechanism}`;
        assert.ok(!seen.has(key), `listed twice: ${key}`);
        seen.add(key);
        for (const [level, n] of Object.entries(e.max)) assert.ok(Number.isInteger(n) && n > 0, `${key} ${level}`);
    }
});

const STAGING = process.env.THPS3_REACH_STAGING;
const THUG2 = process.env.THPS3_REACH_THUG2;
const THPS3 = process.env.THPS3_REACH_THPS3;
const ENGINE = process.env.THPS3_REACH_ENGINE;

test("the gate: what THPS3 reaches and the port doesn't is the allow-list's, no more, no less", {
    skip: !STAGING || !THUG2 || !THPS3 ? "THPS3_REACH_STAGING / _THUG2 / _THPS3 not set" : false,
}, () => {
    assert.ok(fs.existsSync(STAGING!), STAGING);
    const engine = ENGINE ? engineStartedScripts(ENGINE) : [];
    const inputs = auditInputs(STAGING!, THPS3!, THUG2!, engine);
    const result = auditLevels(inputs, { aliases: defaultAliases("thps3"), mechanism: (f) => mechanism(f) });
    const errors = gate(
        result.findings,
        readAllowList(ALLOW_FILE),
        inputs.map((l) => l.source.level),
    );
    assert.deepEqual(errors, []);
});
