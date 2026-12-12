// THPS3's `<command> Links` (round THPS3GOALS): a node command whose target is the running node's linked nodes -
// `Create Links` (Suburbia's bins: the trigger in front of a static bin kills it and creates its link, the bouncy bin;
// the pumpkins' splinters, Skater Island's sail rips, LA's blown leaves and cones, Cruise Ship's deck chairs),
// `Kill Links` (a branch's rails, a proximity node's crabs and fish), `SendFlag <flag> Links` (Tokyo's lamps). The
// running node is the one whose TriggerScript the statement runs under: the trigger the skater hit, or the object
// whose script it is (THPS3 keeps the node with the script through its calls, gotos, spawned scripts and exception
// handlers). THUG2's node commands do nothing with the Links flag (node_command_by_name 0x005A4EF0 returns at once),
// so these statements did nothing: the bins were killed and nothing made in their place.
//
// The rule: each such statement becomes one statement per linked node, naming it (`Create name=<link>`), with the
// links of the node it runs for - read from THPS3's node array. A script every node that reaches it reaches with
// the same links is rewritten in place; a script reached by nodes with different links (Suburbia's
// ALF_SUB_Pumpkin_Squash, from five pumpkins; ALF_SUB_Sparks; Cruise Ship's BDJ_SHP_Bouncify; Tokyo's
// JS_Mid_Lamp_ShakeTrigger) gets a copy per node (`<script>__<node>`), and so does every script between the node's
// TriggerScript and it that other nodes reach too, their calls renamed to the copies (a script only that node reaches
// is changed in place; a TriggerScript copied is the node's TriggerScript then). A script no node reaches (a level's
// start scripts, a shared script only other levels' nodes run) runs for no node: no links, so no statements (round
// THPS3GOALS part 2: each such script's other statements kept). Done on the
// translator's sources before translation (scriptPort.Source token lists), so everything after - the translation's
// checks (a link not converted: its statement left out), thps3_create_once, the career's goal-ped walk - sees plain
// named statements.

import { checksum, Name, type QbValue, Struct } from "thug2-level-converter-core/level_port/qb.ts";
import * as scriptPort from "thug2-level-converter-core/level_port/script_port.ts";

const LINKS = checksum("Links");
const NAME = checksum("name");
const EQUALS = 0x07;
const NAME_TOKEN = 0x16;

type Names = Map<number, string>;

export interface LinksReport {
    statements: number; // `<command> Links` statements in the scripts nodes reach
    expanded: number; // ...rewritten to statements naming the links
    copies: number; // per-node script copies made
    noNode: number; // statements in scripts no node of the level reaches (no running node, no links: left out)
    made: Map<number, string>; // the copies' names
}

// The index of the bare `Links` in a statement (a name not followed by `=`), or -1.
function linksAt(st: readonly scriptPort.Tok[]): number {
    for (let k = 0; k < st.length; k++) {
        const t = st[k]!;
        if (t.t === NAME_TOKEN && t.name() === LINKS && st[k + 1]?.t !== EQUALS) return k;
    }
    return -1;
}

// A body's statements split at its line ends (each with its own line-end tokens).
function lines(body: readonly scriptPort.Tok[]): scriptPort.Tok[][] {
    const out: scriptPort.Tok[][] = [];
    let line: scriptPort.Tok[] = [];
    for (const t of body) {
        line.push(t);
        if (scriptPort.EOL.includes(t.t)) {
            out.push(line);
            line = [];
        }
    }
    if (line.length) out.push(line);
    return out;
}

function hasLinks(body: readonly scriptPort.Tok[]): number {
    return lines(body).filter((l) => linksAt(l) >= 0).length;
}

// `body` with every Links statement made one statement per name of `links` (none: the statement left out - a line
// end kept, as an empty line), and every name of `renames` renamed.
export function expandBody(
    body: readonly scriptPort.Tok[],
    links: readonly number[] | null,
    renames: ReadonlyMap<number, number>,
): scriptPort.Tok[] {
    const out: scriptPort.Tok[] = [];
    for (const line of lines(body)) {
        const renamed = line.map((t) => {
            const to = t.t === NAME_TOKEN ? renames.get(t.name()!) : undefined;
            return to === undefined
                ? t
                : new scriptPort.Tok(t.t, scriptPort.nameTok(to, t.i).p, t.i, t.targets, t.weights, t.adjust);
        });
        const at = linksAt(renamed);
        if (at < 0 || links === null) {
            out.push(...renamed);
            continue;
        }
        // (the statement's tokens without its line end; the line end kept once, after the last copy)
        const end = renamed.findIndex((t) => scriptPort.EOL.includes(t.t));
        const content = end < 0 ? renamed : renamed.slice(0, end);
        const tail = end < 0 ? [] : renamed.slice(end);
        const i = renamed[at]!.i;
        links.forEach((link, n) => {
            if (n > 0) out.push(new scriptPort.Tok(0x01, Buffer.alloc(0), i));
            out.push(
                ...content.slice(0, at),
                scriptPort.nameTok(NAME, i),
                new scriptPort.Tok(EQUALS, Buffer.alloc(0), i),
                scriptPort.nameTok(link, i),
                ...content.slice(at + 1),
            );
        });
        out.push(...tail);
    }
    return out;
}

// A copy of a source whose scripts can be changed without changing the original's (the sources are shared by every
// level of a convert).
function cloneSource(s: scriptPort.Source): scriptPort.Source {
    const copy = Object.create(Object.getPrototypeOf(s) as object) as scriptPort.Source;
    Object.assign(copy, s);
    (copy as { scripts: Map<number, scriptPort.Tok[]> }).scripts = new Map(s.scripts);
    return copy;
}

// The Links statements of `sources` (the translator's, later ones overriding earlier ones' scripts, as script_port's
// Translator) rewritten for the nodes of `array` (THPS3's node array): returns the sources to translate from (copies
// of the ones changed - the given ones are left as they are) and the report. `triggers`: each node's THPS3
// TriggerScript (as read before any pass changed it); a node whose TriggerScript is copied gets the copy's name
// (`setTriggers`). `names` gets the copies' names.
export function expandLinks(
    given: readonly scriptPort.Source[],
    array: QbValue[],
    names: Names,
    triggers: ReadonlyMap<Struct, number>,
    setTriggers = true,
): [scriptPort.Source[], LinksReport] {
    const sources = given.map(cloneSource);
    const where = new Map<number, scriptPort.Source>();
    for (const s of sources) for (const k of s.scripts.keys()) where.set(k, s);
    const body = (s: number): scriptPort.Tok[] => where.get(s)!.scripts.get(s)!;
    // (a script's edges: every name in it that is a script - calls, gotos, spawned scripts, exception handlers)
    const edges = new Map<number, Set<number>>();
    const edgesOf = (s: number): Set<number> => {
        let e = edges.get(s);
        if (e === undefined) {
            e = new Set();
            for (const t of body(s)) {
                const v = t.t === NAME_TOKEN ? t.name()! : null;
                if (v !== null && v !== s && where.has(v)) e.add(v);
            }
            edges.set(s, e);
        }
        return e;
    };
    const nameOf = (n: QbValue | undefined): number | null => {
        const v = n instanceof Struct ? n.get("Name") : undefined;
        return v instanceof Name ? v.value : null;
    };
    // The nodes with trigger scripts: their reach and their links (linked nodes' names, in order).
    interface Runner {
        node: Struct;
        name: number;
        root: number;
        reach: Set<number>;
        links: number[];
    }
    const runners: Runner[] = [];
    for (const node of array) {
        const script = node instanceof Struct ? triggers.get(node) : undefined;
        const name = nameOf(node);
        if (!(node instanceof Struct) || script === undefined || name === null || !where.has(script)) continue;
        const reach = new Set<number>([script]);
        const todo = [script];
        while (todo.length) {
            for (const n of edgesOf(todo.pop()!)) {
                if (reach.has(n)) continue;
                reach.add(n);
                todo.push(n);
            }
        }
        const raw = node.get("Links");
        const links = Array.isArray(raw)
            ? raw.flatMap((v) => {
                  const n = typeof v === "number" ? nameOf(array[v]) : null;
                  return n === null ? [] : [n];
              })
            : [];
        runners.push({ node, name, root: script, reach, links });
    }
    const report: LinksReport = { statements: 0, expanded: 0, copies: 0, noNode: 0, made: new Map() };
    const withLinks = new Map<number, number>(); // script -> its Links statements
    for (const s of where.keys()) {
        const n = hasLinks(body(s));
        if (n) withLinks.set(s, n);
    }
    const reachers = new Map<number, Runner[]>();
    for (const r of runners) for (const s of r.reach) (reachers.get(s) ?? reachers.set(s, []).get(s)!).push(r);
    const key = (links: readonly number[]): string => links.join(",");
    const uniform = new Map<number, number[]>(); // script -> the one links list every runner reaching it has
    const mixed = new Set<number>();
    for (const [s, n] of withLinks) {
        const rs = reachers.get(s) ?? [];
        if (!rs.length) {
            // (no node of this level runs it - a shared script another level's nodes run, or one only a start script
            // reaches: it runs for no node, which has no links - THPS3's `Create Links` there makes nothing. The
            // rule's statement per link: none.)
            where.get(s)!.scripts.set(s, expandBody(body(s), [], new Map()));
            report.noNode += n;
            continue;
        }
        report.statements += n;
        if (new Set(rs.map((r) => key(r.links))).size === 1) uniform.set(s, rs[0]!.links);
        else mixed.add(s);
    }
    for (const [s, links] of uniform) {
        where.get(s)!.scripts.set(s, expandBody(body(s), links, new Map()));
        report.expanded += withLinks.get(s)!;
    }
    if (!mixed.size) return [sources, report];
    // Per runner reaching a mixed script: the scripts of its reach that lead to one (they need its links) - changed in
    // place when only that runner reaches them, else copied for it.
    const original = new Map<number, scriptPort.Tok[]>();
    for (const s of where.keys()) original.set(s, body(s));
    for (const r of runners) {
        if (![...mixed].some((m) => r.reach.has(m))) continue;
        const leads = new Set<number>([...mixed].filter((m) => r.reach.has(m)));
        for (let grew = true; grew; ) {
            grew = false;
            for (const s of r.reach) {
                if (leads.has(s)) continue;
                if ([...edgesOf(s)].some((n) => leads.has(n))) {
                    leads.add(s);
                    grew = true;
                }
            }
        }
        const renames = new Map<number, number>();
        const nodeText = names.get(r.name) ?? `#${r.name.toString(16)}`;
        for (const s of leads) {
            if ((reachers.get(s) ?? []).length === 1) continue;
            const text = `${names.get(s) ?? `#${s.toString(16)}`}__${nodeText}`;
            const copy = checksum(text);
            names.set(copy, text);
            report.made.set(copy, text);
            renames.set(s, copy);
        }
        for (const s of leads) {
            const to = renames.get(s) ?? s;
            const made = expandBody(original.get(s)!, mixed.has(s) ? r.links : null, renames);
            where.get(s)!.scripts.set(to, made);
            if (to !== s) report.copies += 1;
            if (mixed.has(s)) report.expanded += withLinks.get(s)!;
        }
        const root = renames.get(r.root);
        if (root !== undefined && setTriggers) r.node.set("TriggerScript", new Name(root));
    }
    return [sources, report];
}

// Each node's TriggerScript (expandLinks' `triggers`).
export function triggerScripts(array: readonly QbValue[]): Map<Struct, number> {
    const out = new Map<Struct, number>();
    for (const node of array) {
        const script = node instanceof Struct ? node.get("TriggerScript") : undefined;
        if (node instanceof Struct && script instanceof Name) out.set(node, script.value);
    }
    return out;
}

export function reportText(r: LinksReport): string {
    return (
        `Links statements (a node command on the running node's links): ${r.statements} in scripts nodes run, ` +
        `${r.expanded} made statements naming the links, ${r.copies} script copies per node; ` +
        `${r.noNode} in scripts no node of the level runs (no links to name: left out)`
    );
}
