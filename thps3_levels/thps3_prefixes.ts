// NOT ORIGINAL - THPS3's prefix= as THUG2 finds it (round T3LA).
//
// THPS3's SendFlag / ClearFlag / Create / Kill / Visible / Invisible / Obj_* prefix="X" finds every node whose name
// starts with X: Los Angeles' four tremor rails `SendFlag prefix="Quake_Check"` reach the node Quake_Checker, which
// starts the earthquake once all four flags are set. THUG2 finds a node only by the parts of its name before each '_'
// and before its closing digits (the engine's node_prefixes.cpp add_node_array): "Quake_Check" found nothing, the
// checker never got a flag and the quake never came. The engine also finds a node by the texts in the level's global
// <node array>_string_prefixes (round C4LUGE, made for THPS4's same rule); this lists the texts THPS3's scripts pass
// that THUG2's own rule misses for some node of the level. The career's nodes are the level's array's too (the engine
// remembers the list by the array), so the texts come from every script THPS3 has and the names from THPS3's whole
// array of the level (the career's nodes included).

import type { Statement } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";
import { decodeLatin1 } from "thug2-level-converter-core/lib/text.ts";

// Every `<key>="X"` of the scripts whose key is `prefix` or ends `_prefix` (key texts from `names`).
export function passedPrefixes(
    scripts: Iterable<readonly Statement[]>,
    names: ReadonlyMap<number, string>,
): Set<string> {
    const out = new Set<string>();
    for (const body of scripts) {
        for (const statement of body) {
            statement.forEach(([t, p], k) => {
                const eq = statement[k + 1];
                const v = statement[k + 2];
                if (t !== 0x16 || eq?.[0] !== 0x07 || v === undefined || (v[0] !== 0x1b && v[0] !== 0x1c)) return;
                const key = names.get(scriptPort.u32(p)) ?? "";
                if (!/(^|_)prefix$/i.test(key)) return;
                const text = decodeLatin1(v[1]).replace(/\0.*$/s, "");
                if (text) out.add(text);
            });
        }
    }
    return out;
}

// Whether THUG2's rule finds `name` by `prefix` (any case): the part before a '_' (not "TRG"), or before the closing
// digits (node_prefixes.cpp add_node_array). The text is looked up as written, a closing '_' kept (round CASSETTE2): the
// node commands hash prefix= as it is (THUG2 0x005A4EF0 -> collect_nodes_by_prefix by checksum, 0x0045BF90); only
// the text lookup 0x0045BFB0, which no command uses, drops it - THPS3's front end's `invisible prefix = "ss_go_TV_"`
// (mainmenu.qb InitTVScreensVisibility) found no TV picture, so every picture stayed shown.
export function thug2Finds(name: string, prefix: string): boolean {
    const p = prefix;
    if (name.length <= p.length || name.slice(0, p.length).toLowerCase() !== p.toLowerCase()) return false;
    if (name[p.length] === "_" && p.toLowerCase() !== "trg") return true;
    return /^\d+$/.test(name.slice(p.length)) && !/\d$/.test(p);
}

// The texts THPS3 finds some node by and THUG2 doesn't, sorted.
export function stringPrefixes(prefixes: Iterable<string>, nodeNames: Iterable<string>): string[] {
    const all = [...nodeNames];
    const out = new Set<string>();
    for (const p of prefixes) {
        const lower = p.toLowerCase();
        if (all.some((n) => n.length >= p.length && n.toLowerCase().startsWith(lower) && !thug2Finds(n, p))) out.add(p);
    }
    return [...out].sort();
}

// The nodes THPS3 finds by the texts and THUG2's own rule doesn't (the audit's count).
export function missedNodes(prefixes: Iterable<string>, nodeNames: Iterable<string>): number {
    const all = [...nodeNames];
    const ps = [...prefixes];
    return all.filter((n) => ps.some((p) => n.toLowerCase().startsWith(p.toLowerCase()) && !thug2Finds(n, p))).length;
}

// The level's global of them (NeverScript), or "" when there are none.
export function stringPrefixesNs(nodeArray: string, prefixes: readonly string[]): string {
    if (!prefixes.length) return "";
    return `${nodeArray}_string_prefixes = [\n${prefixes.map((p) => `    ${JSON.stringify(p)}`).join("\n")}\n]\n`;
}
