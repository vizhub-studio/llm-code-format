import { expect, test } from "vitest";
import { formatMarkdownFiles, parseMarkdownFiles } from "./index";

test("formatMarkdownFiles outputs bold format", () => {
  const files = {
    "index.html": "<!-- HTML content -->",
    "script.js": "// JavaScript content",
    "styles.css": "/* CSS content */",
  };
  const markdownString = formatMarkdownFiles(files);

  expect(markdownString).toBe(`**index.html**

\`\`\`html
<!-- HTML content -->
\`\`\`

**script.js**

\`\`\`javascript
// JavaScript content
\`\`\`

**styles.css**

\`\`\`css
/* CSS content */
\`\`\``);
});

const examples = [
  ["src/chart.d.ts", "typescript", "type Point = [number, number];"],
  ["src/Chart.tsx", "tsx", "const Chart = () => <svg />;"],
  ["App.jsx", "jsx", "export default <Chart />;"],
  ["data.json", "json", '{"count": 2}'],
  ["README.md", "markdown", "# Chart"],
  ["data/points.csv", "csv", "x,y\n1,2"],
  ["icon.svg", "svg", "<svg />"],
  ["index.js", "javascript", "render();"],
  ["empty.ts", "typescript", ""],
  ["data.csv.gz", "", "compressed"],
  ["dir.ts/README", "", "Read me"],
  ["json", "", "no extension"],
  ["file.constructor", "", "unknown"],
  ["app.JS", "", "case-sensitive"],
];

test.each(examples)("formats %s in Bold Format", (name, tag, text) => {
  expect(formatMarkdownFiles({ [name]: text })).toBe(
    [`**${name}**`, "", "```" + tag, text, "```"].join("\n"),
  );
});

test("round-trips new tags alongside existing and untagged files", () => {
  const files = Object.fromEntries(
    examples.map(([name, , text]) => [name, text]),
  );
  expect(parseMarkdownFiles(formatMarkdownFiles(files))).toEqual({
    format: "Bold Format",
    files,
  });
});

test("preserves fenced examples inside a Markdown file and the next file", () => {
  const files = {
    "guide.md": "# Example\n\n````md\n```js\nrender();\n```\n````\n\nEnd.",
    "next.js": "render();",
  };
  const markdown = formatMarkdownFiles(files);
  expect(parseMarkdownFiles(markdown)).toEqual({
    format: "Bold Format",
    files,
  });
  expect(markdown).toContain("`````markdown\n");
  expect(markdown).toContain("\n`````\n\n**next.js**\n\n```javascript\n");
});

test("formats an empty collection as an empty string", () => {
  expect(formatMarkdownFiles({})).toBe("");
});
