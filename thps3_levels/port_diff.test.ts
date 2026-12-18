// NOT ORIGINAL - port_diff's reviewed list (round SCRIPTDIFF).

import assert from "node:assert/strict";
import * as fs from "node:fs";
import { test } from "node:test";
import { reason } from "thug2-level-converter-core/level_port/port_diff.ts";

test("port_diff's reviewed list: every key a reason, `re:` keys valid expressions", () => {
    const expected = JSON.parse(
        fs.readFileSync(new URL("./port_diff_expected.json", import.meta.url), "utf8"),
    ) as Record<string, string>;
    for (const [key, why] of Object.entries(expected)) {
        assert.ok(why.length > 0, key);
        if (key.startsWith("re:")) assert.doesNotThrow(() => new RegExp(key.slice(3)), key);
    }
    assert.equal(reason(expected, "- somethingnew"), undefined);
});
