import { FileCollection } from "@vizhub/viz-types";

import {
  allowsInterveningCommentary,
  getFilenameFormat,
  getFence,
  isClosingFence,
  isOpeningFence,
  isSectionHeading,
  isShortFenceMarker,
  matchStreamingFilename,
} from "./filenameFormats.js";

export type DuplicateFilenameResolution = "last" | "first" | "longest";

export interface ParseMarkdownFilesOptions {
  /** Resolve repeated normalized filenames across detected blocks. */
  duplicateResolution?: DuplicateFilenameResolution;
}

type Header = NonNullable<ReturnType<typeof matchStreamingFilename>>;
type FileBlock = Header & { code: string };

function collectFileBlocks(markdown: string): FileBlock[] {
  const blocks: FileBlock[] = [];
  let header: Header | null = null;
  let openFence: string | null = null;
  let lines: string[] = [];

  for (const line of markdown.split("\n")) {
    const fence = getFence(line);
    if (openFence !== null) {
      if (fence && isClosingFence(fence, openFence)) {
        if (header) blocks.push({ ...header, code: lines.join("\n").trim() });
        openFence = null;
        header = null;
        lines = [];
      } else if (header) {
        lines.push(line);
      }
      continue;
    }

    if (fence) {
      if (isOpeningFence(fence)) {
        openFence = fence.marker;
      } else {
        header = null;
      }
      continue;
    }

    const nextHeader = matchStreamingFilename(line.trimEnd());
    if (nextHeader) {
      header = nextHeader;
    } else if (
      line.trim() !== "" &&
      (isSectionHeading(line) ||
        isShortFenceMarker(line) ||
        (header && !allowsInterveningCommentary(header.format)))
    ) {
      header = null;
    }
  }

  return blocks;
}

export function parseMarkdownFiles(
  markdownString: string,
  format?: string,
  options: ParseMarkdownFilesOptions = {},
): { files: FileCollection; format: string } {
  const duplicateResolution = options.duplicateResolution ?? "last";
  if (
    duplicateResolution !== "last" &&
    duplicateResolution !== "first" &&
    duplicateResolution !== "longest"
  ) {
    throw new Error(`Unsupported duplicate resolution: ${duplicateResolution}`);
  }
  const requestedFormat = format ? getFilenameFormat(format) : undefined;
  if (format && !requestedFormat) {
    throw new Error(`Unsupported format: ${format}`);
  }

  let blocks = collectFileBlocks(markdownString);
  if (requestedFormat) {
    const matching = blocks.filter((block) => block.format === requestedFormat);
    if (matching.length > 0) blocks = matching;
  }

  const files = new Map<string, string>();
  const formats = new Set<string>();
  for (const { fileName, format: blockFormat, code } of blocks) {
    formats.add(blockFormat);
    const previous = files.get(fileName);
    if (
      previous === undefined ||
      duplicateResolution === "last" ||
      (duplicateResolution === "longest" && code.length > previous.length)
    ) {
      files.set(fileName, code);
    }
  }

  return {
    files: Object.fromEntries(files),
    format:
      formats.size > 1
        ? "Mixed Format"
        : (blocks[0]?.format ?? "Unknown Format"),
  };
}
