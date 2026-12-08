import { describe as d, expect, it } from "vitest";
import { describe, parseBoolean, positiveTerms } from "@/lib/search/boolean";

d("boolean search parser", () => {
  it("parses AND/OR/NOT with parentheses", () => {
    expect(describe(parseBoolean("solar AND (EPC OR inverter) -street"))).toBe("((solar AND (epc OR inverter)) AND NOT street)");
  });
  it("treats adjacency as AND and supports phrases and prefixes", () => {
    expect(describe(parseBoolean('"mini grid" transform*'))).toBe('("mini grid" AND transform*)');
  });
  it("never throws on malformed input", () => {
    for (const q of ["((((", ")", "AND OR NOT", '"unterminated', "- - -", "", "solar)(", "a OR", "NOT"]) expect(() => parseBoolean(q)).not.toThrow();
    expect(parseBoolean("AND OR")).toBeNull();
  });
  it("strips tsquery operators from terms (no injection into to_tsquery)", () => {
    const n = parseBoolean("solar:* & foo|bar !baz <-> x");
    const s = describe(n);
    expect(s).not.toMatch(/[:&|!<>]/);
  });
  it("keeps hyphenated words and lowercases", () => {
    expect(describe(parseBoolean("Off-Grid"))).toBe("off-grid");
    expect(positiveTerms(parseBoolean("solar -street OR pump"))).toEqual(["solar", "pump"]);
  });
});
