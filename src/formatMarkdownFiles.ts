import { FileCollection } from "@vizhub/viz-types";

const languages = new Map([
  ["html", "html"],
  ["js", "javascript"],
  ["css", "css"],
  ["ts", "typescript"],
  ["tsx", "tsx"],
  ["jsx", "jsx"],
  ["json", "json"],
  ["md", "markdown"],
  ["csv", "csv"],
  ["svg", "svg"],
]);

/** Match only the final, case-sensitive file extension. */
const language = (name: string) => {
  const dot = name.lastIndexOf(".");
  if (dot === -1) return "";
  return languages.get(name.slice(dot + 1)) ?? "";
};

/** Keep backticks in Markdown examples from closing the outer fence. */
const markdownFence = (text: string) => {
  let length = 3;
  for (const [ticks] of text.matchAll(/`{3,}/g)) {
    length = Math.max(length, ticks.length + 1);
  }
  return "`".repeat(length);
};

export const formatMarkdownFiles = (files: FileCollection) =>
  Object.entries(files)
    .map(([name, text]) => {
      const tag = language(name);
      const fence = tag === "markdown" ? markdownFence(text) : "```";
      return `**${name}**\n\n${fence}${tag}\n${text}\n${fence}`;
    })
    .join("\n\n");
