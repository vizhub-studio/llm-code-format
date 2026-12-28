import { describe, expect, it } from "vitest";
import { parseMarkdownFiles } from "./parseMarkdownFiles.js";
import { StreamingMarkdownParser } from "./streamingParser.js";

const readme = "# Ideas\n\n```js\nconst a = 1;\n```\n\n1. One idea";

const wrapped = (fence: string, info = "markdown") =>
  `**README.md**\n${fence}${info}\n${readme}\n${fence}\n`;

async function stream(markdown: string) {
  const lines: string[] = [];
  const parser = new StreamingMarkdownParser({
    onFileNameChange: async () => {},
    onCodeLine: async (line) => {
      lines.push(line);
    },
  });
  await parser.processChunk(markdown);
  await parser.flushRemaining();
  return lines.join("\n");
}

describe("fences longer than three backticks, and tildes", () => {
  for (const fence of ["````", "`````", "~~~"]) {
    it(`keeps nested blocks inside ${fence}`, async () => {
      expect(parseMarkdownFiles(wrapped(fence), "bold").files).toEqual({
        "README.md": readme,
      });
      expect(await stream(wrapped(fence))).toBe(readme);
    });
  }

  it("parses a four-backtick file beside a three-backtick one", () => {
    const markdown = wrapped("````") + "\n**a.js**\n```js\nconst b = 2;\n```\n";
    expect(parseMarkdownFiles(markdown, "bold").files).toEqual({
      "README.md": readme,
      "a.js": "const b = 2;",
    });
  });

  it("accepts an info string with a dash", () => {
    const markdown = "**a.md**\n```markdown-gfm\nhi\n```\n";
    expect(parseMarkdownFiles(markdown, "bold").files).toEqual({
      "a.md": "hi",
    });
  });
});
