import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

// React runs whatever an effect returns as its cleanup. A one-line effect returns its expression, and a
// map call that returns the map then empties the page on the next change. TypeScript cannot see it.
it("writes page effects with braces, so none returns a value by accident", () => {
  const dir = new URL("../web/src/lab/", import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts")))
    expect(readFileSync(new URL(file, dir), "utf8").match(/use(?:Layout)?Effect\(\s*(?:async\s*)?\(\)\s*=>\s*[^{\s][^\n]*/g), file).toBeNull();
});
