import {
  allowsInterveningCommentary,
  getFence,
  isAmbiguousFilenameFormat,
  isClosingFence,
  isOpeningFence,
  isSectionHeading,
  isShortFenceMarker,
  matchStreamingFilename,
} from "./filenameFormats.js";

export type StreamingParserCallbacks = {
  /**
   * Called when a file header is detected outside a code fence.
   * @param fileName - The detected file name.
   * @param format - The header format that was matched.
   */
  onFileNameChange: (fileName: string, format: string) => Promise<void>;

  /**
   * Called for each line inside a named file block.
   * @param line - A line of code from the code block.
   */
  onCodeLine: (line: string) => Promise<void>;

  /**
   * Called for prose and content in anonymous code blocks.
   * @param line - A line not associated with a file.
   */
  onNonCodeLine?: (line: string) => Promise<void>;

  /**
   * Called when a file should be deleted (empty code block detected).
   * @param fileName - The name of the file to be deleted.
   */
  onFileDelete?: (fileName: string) => Promise<void>;
};

export class StreamingMarkdownParser {
  private buffer: string = "";
  /** The fence that opened the current block, or null outside one. */
  private openFence: string | null = null;
  private currentFileName: string | null = null;
  private detectedFormat: string = "Unknown Format";
  private callbacks: StreamingParserCallbacks;
  private currentFileHasContent: boolean = false;
  private canDeleteCurrentFile: boolean = false;
  private pendingHeader: {
    fileName: string;
    format: string;
    lines: string[];
  } | null = null;

  constructor(callbacks: StreamingParserCallbacks) {
    this.callbacks = callbacks;
  }

  /**
   * Processes an incoming chunk from the stream.
   * Chunks are buffered until full lines (ending with '\n') are available.
   * @param chunk - A string chunk from the stream.
   */
  async processChunk(chunk: string) {
    this.buffer += chunk;
    let newlineIndex: number;

    while ((newlineIndex = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);
      await this.processLine(line);
    }
  }

  /**
   * Flushes any remaining content in the buffer.
   * Should be called once after the stream has ended.
   */
  async flushRemaining() {
    if (this.buffer.length > 0) {
      await this.processLine(this.buffer);
      this.buffer = "";
    }
    // An ambiguous header at EOF without a fence is ordinary prose.
    await this.resolvePendingHeader(false);
    this.openFence = null;
    this.currentFileName = null;
    this.currentFileHasContent = false;
  }

  private async emitHeader(fileName: string, format: string) {
    this.currentFileName = fileName;
    this.currentFileHasContent = false;
    this.detectedFormat = format;
    this.canDeleteCurrentFile = true;
    await this.callbacks.onFileNameChange(fileName, format);
  }

  /**
   * Confirm a plain filename header only when the next nonblank line is
   * a fence. Otherwise replay the buffered lines as prose in their original order.
   */
  private async resolvePendingHeader(confirmed: boolean) {
    const pending = this.pendingHeader;
    if (!pending) return;
    this.pendingHeader = null;
    if (confirmed) {
      await this.emitHeader(pending.fileName, pending.format);
    }
    if (this.callbacks.onNonCodeLine) {
      for (const line of pending.lines.slice(confirmed ? 1 : 0)) {
        await this.callbacks.onNonCodeLine(line);
      }
    }
  }

  private async processLine(line: string) {
    const fence = getFence(line);
    if (this.pendingHeader) {
      if (line.trim() === "") {
        this.pendingHeader.lines.push(line);
        return;
      }
      await this.resolvePendingHeader(!!fence && isOpeningFence(fence));
    }

    if (this.openFence !== null) {
      if (fence && isClosingFence(fence, this.openFence)) {
        const name = this.currentFileName;
        const shouldDelete = this.canDeleteCurrentFile && !this.currentFileHasContent;
        this.openFence = null;
        this.currentFileName = null;
        this.currentFileHasContent = false;
        if (name && shouldDelete) {
          await this.callbacks.onFileDelete?.(name);
        }
      } else if (this.currentFileName !== null) {
        await this.callbacks.onCodeLine(line);
        if (line.trim().length > 0) this.currentFileHasContent = true;
      } else {
        await this.callbacks.onNonCodeLine?.(line);
      }
      return;
    }

    if (fence) {
      if (isOpeningFence(fence)) {
        this.openFence = fence.marker;
        this.currentFileHasContent = false;
      } else {
        this.currentFileName = null;
        await this.callbacks.onNonCodeLine?.(line);
      }
      return;
    }

    const header = matchStreamingFilename(line.trimEnd());
    if (header) {
      this.currentFileName = null;
      if (isAmbiguousFilenameFormat(header.format)) {
        this.pendingHeader = { ...header, lines: [line] };
      } else {
        await this.emitHeader(header.fileName, header.format);
      }
    } else {
      if (isSectionHeading(line) || isShortFenceMarker(line)) {
        this.currentFileName = null;
      } else if (
        line.trim() !== "" &&
        !allowsInterveningCommentary(this.detectedFormat)
      ) {
        this.canDeleteCurrentFile = false;
      }
      await this.callbacks.onNonCodeLine?.(line);
    }
  }
}
