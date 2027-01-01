# llm-code-format

**From source code to Markdown to LLMs and back again**

A TypeScript library for parsing and serializing multiple code files in Markdown format, specifically designed for Large Language Model (LLM) interactions. The idea of this comes from the fact that when you ask an LLM to write code for you with multiple files, different models have different "preferences" when it comes to representing code. This library aims to provide a consistent way to parse and serialize code files in Markdown format, regardless of the format used by the LLM. It may also be useful for other applications that need to work with multiple code files in Markdown format, such as being able to extract code files from a Markdown document or generate a Markdown document from code files.

See also [editcodewithai](https://github.com/vizhub-core/editcodewithai), a higher level code editing tool built on `llm-code-format`.

## Maintainer workflow and format boundaries

This package converts between multi-file Markdown representations and code-file collections. Its parser, formatter, and streaming parser are separate entry points in [`src/`](src/), with corresponding tests:

- [`src/parseMarkdownFiles.ts`](src/parseMarkdownFiles.ts)
- [`src/formatMarkdownFiles.ts`](src/formatMarkdownFiles.ts)
- [`src/streamingParser.ts`](src/streamingParser.ts)

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

The build creates **ESM**, **CommonJS**, and **type declarations**, as configured by the package scripts. Exact Markdown conventions and edge cases should be checked against parser tests before promising compatibility with arbitrary model output. A successful parse does not imply that the returned code is safe to execute.

## Features

- Parse code blocks from various Markdown formats including:
  - Bold Format (`**filename.js**`), including file-action prefixes such as
    `### Updated **filename.js**`, `### Modified **src/app.ts**`, and
    `### New file: **App.tsx**`.
  - Backtick Format (`` `filename.js` ``)
  - Backtick-Heading Format (`` ### `filename.js` ``)
  - Standard Heading Format (`### filename.js`)
  - Colon Format (`filename.js:`)
  - Hash Format (`# filename.js`)
  - File Bold Format (`### File: **filename.js**`)
  - Heading Bold Format (`### **filename.js**`)
  - Numbered Bold Format (`1. **filename.js**`)
  - Numbered Backtick Format (`` ### 1. `filename.js` ``)

  The prose-prone formats (Standard Heading, Colon, Hash) only accept names
  that look like filenames (an extension or a path separator), so a document
  heading such as `### Notes.` is not mistaken for a file.
  Prefixed bold headers also require a filename-shaped relative path or
  extension; arbitrary prose and ambiguous multiple bold spans are not accepted.
  The prefixed variant is reported as Bold Format and can coexist with plain
  bold headers in a single batch.

- Streaming parser for real-time code editing views
- Serialize code files back to Markdown in a consistent format
- TypeScript support with full type definitions
- Zero dependencies
- Comprehensive test coverage

## Installation

```bash
npm install llm-code-format
```

## Usage Examples

### Basic Example Usage

```typescript
import { parseMarkdownFiles, formatMarkdownFiles } from "llm-code-format";

// Parse Markdown content containing code blocks
const markdownString = `
**index.html**

\`\`\`html
<h1>Hello World</h1>
\`\`\`

**styles.css**

\`\`\`css
body { color: blue; }
\`\`\`
`;

const { files: parsedFiles, format } = parseMarkdownFiles(markdownString);
console.log(format); // "Bold Format"
console.log(parsedFiles); // Object with filenames as keys and contents as values

// Serialize files back to Markdown
const filesToSerialize = {
  "index.html": "<h1>Hello World</h1>",
  "styles.css": "body { color: blue; }",
};

const markdown = formatMarkdownFiles(filesToSerialize);
```

### Recipe: Extract Files from Blog Posts

This "recipe" shows how to extract example code from blog posts such that they can be run (works with Astro):

```js
import { parseMarkdownFiles } from "llm-code-format";
import fs from "fs";
import path from "path";

const blogDir = "src/pages/blog";
const publicDir = "public/examples";

// Read all markdown files from blog directory
fs.readdirSync(blogDir)
  .filter((fileName) => fileName.endsWith(".md"))
  .forEach((fileName) => {
    const postName = fileName.replace(".md", "");
    const filePath = path.join(blogDir, fileName);
    const markdownString = fs.readFileSync(filePath, "utf8");

    // Use llm-code-format to extract code blocks from markdown!
    const { files } = parseMarkdownFiles(markdownString);

    if (Object.keys(files).length === 0) return;
    const outputDirectory = path.join(publicDir, postName);
    if (fs.existsSync(outputDirectory)) {
      fs.rmSync(outputDirectory, { recursive: true });
    }
    fs.mkdirSync(outputDirectory);
    Object.entries(files).forEach(([name, content]) => {
      fs.writeFileSync(path.join(outputDirectory, name), content);
    });
  });
```

## API

### parseMarkdownFiles(markdownString: string, format?: string, options?: ParseMarkdownFilesOptions)

Parses a Markdown string containing code blocks and returns an object with:

- `files`: Object with filenames as keys and file contents as values
- `format`: The detected format label, `"Mixed Format"` when completed blocks
  use more than one format, or `"Unknown Format"` when none match.

Auto-detection collects files in document order, even if the response uses
different filename header styles. A single format retains its existing label.

Optional `format` parameter to specify a particular format to parse:

- 'backtick-heading'
- 'backtick'
- 'file-bold'
- 'numbered-backtick'
- 'heading-bold'
- 'standard-heading'
- 'colon'
- 'bold'
- 'hash'
- 'numbered-bold'

If the requested format has matching completed blocks, only those blocks are
returned. Otherwise the parser falls back to auto-detection (which can return
`"Mixed Format"`).

Only a completed, named fenced block produces a batch file. Fences close on a
line containing the same marker character and at least the opening length,
with no trailing content other than whitespace. A shorter or different marker
inside a block is content, as is an inline fence. Anonymous fenced examples
are ignored, including apparent file headers inside them. An unclosed block
is not returned. A backtick opening fence with a backtick in its info string
is treated as malformed.

A file header must be followed by its opening fence, apart from blank lines.
Numbered headers also permit intervening commentary. Another file header,
an unrelated section heading, or a malformed opening fence ends that
association. The existing filename checks for prose-prone headers still apply;
explicitly marked filenames are interpreted as such.

#### Duplicate filename resolution

The optional third argument accepts `duplicateResolution`: `"last"` (default),
`"first"`, or `"longest"`. Use `undefined` for the format to auto-detect it:

```typescript
const { files } = parseMarkdownFiles(markdownString, undefined, {
  duplicateResolution: "longest",
});
```

Policies apply to repeated normalized filenames across all selected blocks,
including different header formats in auto-detection:

- `last`: keep the last block, including an empty block (existing behavior).
- `first`: keep the first block, including an empty block.
- `longest`: keep the block with the most characters after trimming outer
  whitespace; ties keep the first block. A nonempty block wins over an empty one.

`longest` can protect complete files from later explanatory snippets, but it is
only a heuristic and may discard an intentional shorter revision or deletion.
Explicit-format selection and fallback still apply. This option does not
change streaming callbacks, which emit each named block as it arrives.

### formatMarkdownFiles(files: FileCollection)

Converts a FileCollection object into a Markdown string using the Bold Format.

### StreamingMarkdownParser

A streaming parser that processes Markdown content chunk by chunk, emitting callbacks when file names or code blocks are detected. This is particularly useful for real-time code editing views where users can see LLMs edit specific files as they generate content.

````typescript
import {
  StreamingMarkdownParser,
  StreamingParserCallbacks,
} from "llm-code-format";

// Define callbacks for file name changes, code lines, and non-code lines
const callbacks: StreamingParserCallbacks = {
  onFileNameChange: async (fileName, format) => {
    console.log(`File changed to: ${fileName} (${format})`);
    // Can now perform async operations like database saves
    await saveFileMetadata(fileName, format);
  },
  onCodeLine: async (line) => {
    console.log(`Code line: ${line}`);
    // Can format code asynchronously
    await formatAndSaveCodeLine(line);
  },
  onNonCodeLine: async (line) => {
    console.log(`Comment/text: ${line}`);
    // Can process documentation asynchronously
    await processDocumentationLine(line);
  },
  onFileDelete: async (fileName) => {
    console.log(`File marked for deletion: ${fileName}`);
    // Handle file deletion when empty code blocks are detected
    await deleteFile(fileName);
  },
};

// Create a new parser instance with the callbacks
const parser = new StreamingMarkdownParser(callbacks);

// Process chunks as they arrive (e.g., from an LLM streaming response)
await parser.processChunk("**index.html**\n");
await parser.processChunk("```html\n");
await parser.processChunk("<h1>Hello World</h1>\n");
await parser.processChunk("</html>\n");
await parser.processChunk("```\n");

// Flush any remaining content when the stream ends
await parser.flushRemaining();
````

#### Handling File Deletion

The streaming parser can detect when files should be deleted by recognizing empty code blocks. When a file header is followed by an empty code block (or one containing only whitespace), the `onFileDelete` callback is triggered:

````typescript
**fileToDelete.js**

```
```

**anotherFileToDelete.css**

```

```
````

This pattern signals that these files should be removed from your project.

#### Methods

- **constructor(callbacks: StreamingParserCallbacks)**: Creates a new parser instance with the specified callbacks.
- **processChunk(chunk: string)**: Processes a chunk of text from the stream. Returns a Promise that resolves when all callbacks have completed.
- **flushRemaining()**: Processes any remaining content in the buffer after the stream has ended. Returns a Promise that resolves when all callbacks have completed.

#### Callback Interface

```typescript
type StreamingParserCallbacks = {
  onFileNameChange: (fileName: string, format: string) => Promise<void>;
  onCodeLine: (line: string) => Promise<void>;
  onNonCodeLine?: (line: string) => Promise<void>;
  onFileDelete?: (fileName: string) => Promise<void>;
};
```

- **onFileNameChange**: Called when a file header is detected outside a code fence. Returns a Promise that should resolve when processing is complete.
- **onCodeLine**: Called for each line inside a named file block. Returns a Promise that should resolve when processing is complete.
- **onNonCodeLine**: Called for prose and lines inside anonymous fenced blocks (excluding the outer fence markers). Returns a Promise that should resolve when processing is complete.

The streaming parser supports all ten filename header formats listed above, including the prefixed Bold Format variant. The callback reports the same format labels as the batch parser for individual headers. Explicitly marked headers are emitted when their line is complete; the three prose-prone formats (Standard Heading, Colon, and Hash) wait for the next nonblank line to be an opening code fence. Unconfirmed plain headers are delivered to `onNonCodeLine`, including at the end of the stream.

Streaming detects the format per header and can switch formats as files arrive.
It keeps the existing allowance for commentary after an explicitly marked
header when emitting code. For non-numbered headers, intervening nonblank
commentary prevents an empty block from triggering a deletion. Numbered
headers permit commentary before deletion, as in batch parsing. A new
header, an unrelated section heading, a malformed opening fence (including
a line consisting of only one or two backticks or tildes), or a completed
block clears the previous file association. Anonymous
blocks never emit file code or deletion callbacks. An incomplete named block
may emit partial code while streaming, but cannot trigger a deletion at EOF.
Batch parsing collects completed blocks across all formats by default.

## Contributing

Contributions welcome! Please read the [CONTRIBUTING.md](CONTRIBUTING.md) guidelines before submitting a PR. All changes should start with creating an issue first.
