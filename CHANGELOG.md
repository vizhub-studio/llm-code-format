# Changelog

## Unreleased

- Parse mixed filename header formats in document order, with duplicate
  resolution across all detected blocks. Mixed input now returns
  `"Mixed Format"` when auto-detected.
- Ignore anonymous and unclosed batch blocks; recognize matching fence
  closers only at line boundaries.
- Keep streaming code and deletion callbacks scoped to their named block.
  Anonymous block content is emitted through `onNonCodeLine` instead.
  Non-numbered headers with intervening prose no longer delete files.
