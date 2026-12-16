// NOT ORIGINAL - unit tests of game_flow_start.ts (round ZFSHOP2): the start state THPS3's game flow gives a level -
// the front end's (a mode with is_frontend, the level its script requests) and the other levels'. No game data needed.

import assert from "node:assert/strict";
import { test } from "node:test";
import * as qb from "thug2-level-converter-core/level_port/qb.ts";
import { flowStatementsNs, frontEndLoads, gameFlowStart } from "./game_flow_start.ts";

const IF = 0x25;
const ELSE = 0x26;
const ENDIF = 0x28;
const EQ = 0x07;
const c = qb.checksum;
const u32 = (v: number): Buffer => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v >>> 0);
    return b;
};
const tok = (name: string): [number, Buffer] => [0x16, u32(c(name))];
const t = (token: number): [number, Buffer] => [token, Buffer.alloc(0)];
const str = (s: string): [number, Buffer] => [0x1b, Buffer.from(`${s}\0`, "latin1")];
const key = (k: string, v: string): [number, Buffer][] => [tok(k), t(EQ), tok(v)];

const node = (name: string): qb.Struct =>
    new qb.Struct([
        [new qb.Name(c("Name")), new qb.Name(c(name))],
        [new qb.Name(c("Class")), new qb.Name(c("LevelGeometry"))],
        [null, new qb.Name(c("CreatedAtStart"))],
    ]);

// The game's script files as QbFile-shaped objects (gameFlowStart reads their scripts, names and globals).
function files(): qb.QbFile[] {
    const mode = (name: string, frontEnd: number): qb.Struct =>
        new qb.Struct([
            [new qb.Name(c("name")), new qb.Name(c(name))],
            [new qb.Name(c("is_frontend")), frontEnd],
        ]);
    const scripts = new Map<number, qb.Statement[]>([
        [
            c("InitializeGameFlow"),
            [
                [t(IF), tok("OnServer")],
                [tok("ShowEverything")],
                [t(ENDIF)],
                [tok("LoadRequestedLevel")],
                [t(IF), tok("InFrontEnd")],
                [tok("InitTVs")],
                [t(ELSE)],
                [tok("Kill"), ...key("Name", "TV_B")],
                [t(ENDIF)],
                [t(IF), tok("SomethingUnknown")],
                [tok("Kill"), ...key("Name", "Wall")],
                [t(ENDIF)],
            ],
        ],
        [
            c("InitTVs"),
            [
                [tok("Invisible"), tok("prefix"), t(EQ), str("TV_")],
                [tok("Visible"), ...key("Name", "TV_Logo")],
            ],
        ],
        [
            c("start_menu"),
            [
                [tok("Request_Level"), ...key("level", "Load_Shop")],
                [tok("SetGameType"), tok("shop")],
            ],
        ],
        [
            c("start_play"),
            [
                [tok("Request_Level"), ...key("level", "Load_Park")],
                [tok("SetGameType"), tok("career")],
            ],
        ],
    ]);
    const names = new Map(
        ["TV_A", "TV_B", "TV_Logo", "Wall", "Load_Shop", "Load_Park"].map((n): [number, string] => [c(n), n]),
    );
    const globals: [qb.Name, qb.QbValue][] = [
        [new qb.Name(c("mode_shop")), mode("shop", 1)],
        [new qb.Name(c("mode_career")), mode("career", 0)],
    ];
    return [{ scripts, names, globals } as unknown as qb.QbFile];
}

test("game_flow_start: the front end's level is the one a front-end mode's script requests", () => {
    assert.deepEqual([...frontEndLoads(files())], [c("Load_Shop")]);
});

test("game_flow_start: the front end starts with the TVs hidden but the chosen one; other levels with the else branch", () => {
    const f = files();
    const nodes = ["TV_A", "TV_B", "TV_Logo", "Wall"].map(node);
    const names = f[0]!.names;
    const shop = gameFlowStart(f, nodes, names, c("Load_Shop"));
    assert.deepEqual(shop.map((ch) => [names.get(ch.name), ch.state]).sort(), [
        ["TV_A", "hidden"],
        ["TV_B", "hidden"],
    ]);
    // (the unknown condition's Kill left out: not sure; OnServer is false offline)
    const park = gameFlowStart(f, nodes, names, c("Load_Park"));
    assert.deepEqual(
        park.map((ch) => [names.get(ch.name), ch.state]),
        [["TV_B", "off"]],
    );
    assert.equal(flowStatementsNs(park, names), "    Kill name=TV_B \n");
    assert.match(flowStatementsNs(shop, names), /^ {4}Invisible name=TV_A \n {4}Invisible name=TV_B \n$/);
});
