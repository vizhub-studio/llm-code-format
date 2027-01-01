import { expect, test } from "vitest";
import { parseMarkdownFiles, StreamingMarkdownParser } from "./index";

const fence = "~~~";
const block = (header: string, code: string, marker = fence) =>
  [header, "", marker, code, marker].join("\n");

const headers = [
  ["### `a.js`", "a.js"],
  ["`b.ts`:", "b.ts"],
  ["### File: **c.css**", "c.css"],
  ["### 1. `d.json`", "d.json"],
  ["### **e.py**", "e.py"],
  ["### f.js", "f.js"],
  ["g.md:", "g.md"],
  ["**README**", "README"],
  ["# h.js", "h.js"],
  ["2. **i.js**", "i.js"],
  ["### Updated **j.js**", "j.js"],
];

async function stream(input: string) {
  const events: string[] = [];
  const parser = new StreamingMarkdownParser({
    onFileNameChange: async (name) => {
      events.push("name:" + name);
    },
    onCodeLine: async (line) => {
      events.push("code:" + line);
    },
    onNonCodeLine: async (line) => {
      if (line.trim()) events.push("prose:" + line);
    },
    onFileDelete: async (name) => {
      events.push("delete:" + name);
    },
  });
  for (const character of input) await parser.processChunk(character);
  await parser.flushRemaining();
  return events;
}

test("all filename styles coexist in document order", async () => {
  const input = headers
    .map(([header, name]) => block(header, name))
    .join("\n\n");
  const parsed = parseMarkdownFiles(input);
  expect(parsed.format).toBe("Mixed Format");
  expect(Object.entries(parsed.files)).toEqual(
    headers.map(([, name]) => [name, name]),
  );
  expect(await stream(input)).toEqual(
    headers.flatMap(([, name]) => ["name:" + name, "code:" + name]),
  );
});

test.each([
  ["last", ""],
  ["first", "first"],
  ["longest", "longest version"],
] as const)("applies %s across mixed normalized filenames", (duplicateResolution, expected) => {
  const input = [
    block("**`src/a.js`**", "first"),
    block("### `src/a.js`", "longest version"),
    block("other.js:", "other"),
    block("### Updated **src/a.js**", ""),
  ].join("\n\n");
  expect(parseMarkdownFiles(input, undefined, { duplicateResolution })).toEqual({
    files: { "src/a.js": expected, "other.js": "other" },
    format: "Mixed Format",
  });
});

test("explicit matching format filters, with auto-detect fallback", () => {
  const input = [block("**a.js**", "a"), block("# b.js", "b")].join("\n\n");
  expect(parseMarkdownFiles(input, "bold")).toEqual({
    files: { "a.js": "a" },
    format: "Bold Format",
  });
  expect(parseMarkdownFiles(input, "numbered-bold")).toEqual({
    files: { "a.js": "a", "b.js": "b" },
    format: "Mixed Format",
  });
});

test("never extracts apparent files nested in unrelated fences", async () => {
  const nested = block("**example.js**", "example", "```");
  const input = ["### Notes.", "````markdown", nested, "````", block("real.js:", "real")].join("\n");
  expect(parseMarkdownFiles(input)).toEqual({
    files: { "real.js": "real" }, format: "Colon Format",
  });
  const events = await stream(input);
  expect(events.filter((event) => /^(?:name|code|delete):/.test(event))).toEqual(["name:real.js", "code:real"]);
  expect(events).toContain("prose:**example.js**");
});

test("long matching closers and literal shorter, opposite, and inline markers", async () => {
  const code = [
    "before ```` after",
    "```",
    "~~~",
    "````not-a-closer",
    "after",
  ].join("\n");
  const input = ["**readme.md**", "````markdown", code, "`````  ", block("real.js:", "real")].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({ "readme.md": code, "real.js": "real" });
  expect((await stream(input)).filter((event) => event.startsWith("code:"))).toEqual([...code.split("\n"), "real"].map((line) => "code:" + line));
});

test("CRLF input preserves internal line endings", () => {
  const input = ["a.js:", "```js", "a", "b", "```"].join("\r\n");
  expect(parseMarkdownFiles(input)).toEqual({ files: { "a.js": "a\r\nb" }, format: "Colon Format" });
});

test("anonymous blocks cannot append to or delete the previous file", async () => {
  const input = [
    block("**keep.js**", ""),
    block("### Notes.", "unrelated example"),
    fence,
    fence,
    block("**real.js**", "real"),
  ].join("\n");
  const events = await stream(input);
  expect(events.filter((event) => /^(?:name|code|delete):/.test(event))).toEqual([
    "name:keep.js",
    "code:",
    "delete:keep.js",
    "name:real.js",
    "code:real",
  ]);
  expect(events).toContain("prose:unrelated example");
});

test("rejected plain name cannot leave an older explicit name pending", async () => {
  const input = ["**stale.js**", "next.js:", "Not a file.", fence, fence].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({});
  expect(await stream(input)).toEqual(["name:stale.js", "prose:next.js:", "prose:Not a file."]);
});

test("ordinary section heading breaks a pending file association", async () => {
  const input = ["**stale.js**", "### Notes.", fence, fence].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({});
  expect(await stream(input)).toEqual(["name:stale.js", "prose:### Notes."]);
});

test("malformed backtick opener cannot bind later anonymous content to a name", async () => {
  const input = ["**stale.js**", "```js`junk", fence, "example", fence].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({});
  expect(await stream(input)).toEqual(["name:stale.js", "prose:```js`junk", "prose:example"]);
});

test("unclosed blocks are not batch files or stream deletions", async () => {
  const input = ["**partial.js**", fence, "partial content"].join("\n");
  expect(parseMarkdownFiles(input)).toEqual({ files: {}, format: "Unknown Format" });
  expect(await stream(input)).toEqual(["name:partial.js", "code:partial content"]);
  expect(await stream(["**partial.js**", fence].join("\n"))).toEqual(["name:partial.js"]);
});

test("an unclosed anonymous block hides nested file examples", async () => {
  const input = ["````", block("**nested.js**", "example", "```")].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({});
  expect((await stream(input)).filter((event) => /^(?:name|code|delete):/.test(event))).toEqual([]);
});

test.each(["``", "~~"])(
  "an incomplete fence marker %s clears a pending file",
  async (shortMarker) => {
    const input = ["**stale.js**", shortMarker, fence, "example", fence].join("\n");
    expect(parseMarkdownFiles(input).files).toEqual({});
    expect(await stream(input)).toEqual([
      "name:stale.js",
      "prose:" + shortMarker,
      "prose:example",
    ]);
  },
);

test("non-numbered commentary cannot turn a later empty block into a deletion", async () => {
  const input = ["**stale.js**", "This next block is only an example.", fence, fence].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({});
  expect(await stream(input)).toEqual([
    "name:stale.js",
    "prose:This next block is only an example.",
  ]);
});

test("numbered headers still allow commentary before intentional deletion", async () => {
  const input = ["1. **remove.js**", "Remove this file.", fence, fence].join("\n");
  expect(parseMarkdownFiles(input).files).toEqual({ "remove.js": "" });
  expect(await stream(input)).toEqual([
    "name:remove.js",
    "prose:Remove this file.",
    "delete:remove.js",
  ]);
});

test("one empty named block cannot cause a second deletion", async () => {
  const input = [block("**remove.js**", ""), fence, fence].join("\n");
  expect(await stream(input)).toEqual([
    "name:remove.js",
    "code:",
    "delete:remove.js",
  ]);
});
