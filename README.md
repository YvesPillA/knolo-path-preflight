# Path Preflight

Two audio takes look almost identical in a delivery list. Will they still be two files after handoff?

![A capital T and a different accent encoding keep the takes apart until both rules apply.](handoff.svg)

Open **[index.html](index.html)** from a local copy. Switch between the four policies, inspect the original code points, then try *Revised names*. You can paste your own list. The worksheet has no server, file access or installation step.

The same checker runs on a Git tree **before checkout**. With `--cite`, it retrieves the relevant guidance from a pinned Knolo image over local stdio MCP and checks that the first hit matches the published receipt. Only fixed rule queries go to MCP. File names stay in the checker and its output.

## Try it

Node.js 22.13 or newer. The first two commands work without installing dependencies.

```sh
node cli.mjs --demo --compare
node cli.mjs --demo --policy combined
npm ci --ignore-scripts --no-audit --no-fund
node cli.mjs --demo --policy combined --cite
npm test
npm run replay
```

The studio example holds two different encodings of the accented letter. Only the combined policy makes both keys `mix/take-é.wav`. The result includes the two original rows. The [overlap guidance](skills/overlap/SKILL.md) calls for distinct basenames and a reference check.

For a real inventory, pipe UTF-8 paths from the root of a Git repository. Use a shell that preserves bytes in native pipelines.

```sh
git ls-tree -rz --name-only HEAD | node /path/to/cli.mjs --nul --policy combined
```

For a line-oriented file use `node cli.mjs --compare < paths.txt` in a shell that supports input redirection. Keep the JSON local if it contains private names. There are no file reads based on names in the list, renames or extractions.

| Result | Meaning | Gate exit |
| --- | --- | --- |
| Clear | No conflicts under the selected policy | 0 |
| Review | Distinct folder spellings coalesce | 1 |
| Hold | Two leaves collide, a file blocks a folder, or an input row repeats | 1 |
| Ask | `--compare` shows all four possibilities until the receiver specifies a policy | 1 |
| Error | Invalid invocation, malformed input or failed evidence check | 2 |

The built-in `--demo` is a dry run. It exits 0 for any successfully computed verdict. In a real check, Hold takes priority over Review.

## What counts as a match?

Each entry names a file. Folders are implicit. Comparison happens per slash-separated component. **Exact** preserves the input. **ASCII** folds A–Z to a–z. **NFC** performs Unicode canonical composition. **Combined** applies NFC first, then ASCII folding. The order matters. These are explicit handoff contracts, not complete emulations of operating systems.

| Example | Exact | ASCII | NFC | Combined |
| --- | --- | --- | --- | --- |
| Two studio takes | Clear | Clear | Clear | Hold |
| `Cover` and `cover/front.png` | Clear | Hold | Clear | Hold |
| `FX/room.wav` and `fx/wind.wav` | Clear | Review | Clear | Review |
| Two copies of `Notes/cue.txt` | Hold | Hold | Hold | Hold |
| Revised studio takes | Clear | Clear | Clear | Clear |

A component tree retains a representative pair per conflict type and destination, plus one pair per repeated source spelling. Two rows suffice to reproduce each reported problem. More names may be affected. Run the full list again after a change.

Use relative paths, one per line (LF or CRLF) or NUL-terminated with `--nul`. Spaces matter. Empty components, dot segments, drive prefixes, backslashes, BOM-prefixed names, ASCII controls and invalid UTF-8 are rejected. The worksheet accepts up to 2,000 rows and 65,536 UTF-16 units. The CLI reads its input in memory. Use it on inventories that fit comfortably in RAM. Empty directories, symbolic link targets, reserved device names, path lengths, locale-specific casing, permissions and file contents are outside this model.

## Reproduce the evidence

[Knowledge Image](evidence/skills.v5) · [pins](evidence/pins.json) · [policy](evidence/policy.json) · [export report](evidence/export-report.json)

```text
sha256     a791d7d9f2d754f098ad045efcdcdb82043d3f50135c54cc057bce0280f396e1
stateRoot  sha256-f00ec9d0d9e2d0b6c77f54badf2a7f578f16bbc6882ddb36ef8f8f65d69b95da
```

| Fixed query | Source | Redacted bundle | CLI output |
| --- | --- | --- | --- |
| unknown destination contract | [contract](skills/contract/SKILL.md) | [receipt](evidence/contract.receipt.json) | [verify](evidence/contract.verify.json) · [cite](evidence/contract.cite.json) |
| two file names collide | [overlap](skills/overlap/SKILL.md) | [receipt](evidence/overlap.receipt.json) | [verify](evidence/overlap.verify.json) · [cite](evidence/overlap.cite.json) |
| file occupies folder prefix | [prefix](skills/prefix/SKILL.md) | [receipt](evidence/prefix.receipt.json) | [verify](evidence/prefix.verify.json) · [cite](evidence/prefix.cite.json) |
| folders coalesce distinct children | [merge](skills/merge/SKILL.md) | [receipt](evidence/merge.receipt.json) | [verify](evidence/merge.verify.json) · [cite](evidence/merge.cite.json) |
| repeated manifest row | [duplicate](skills/duplicate/SKILL.md) | [receipt](evidence/duplicate.receipt.json) | [verify](evidence/duplicate.verify.json) · [cite](evidence/duplicate.cite.json) |

After installation, `npm run verify` checks the five committed bundles against the image and the saved CLI outputs. To inspect one directly, run these commands from the project root.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/overlap.receipt.json --pack evidence/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/overlap.receipt.json --pack evidence/skills.v5
```

`npm run replay` also rebuilds from [five original guides](skills/), exports only the skills scope under Apache-2.0, then mounts that export in a separate reader process. It makes five real `knolo_search` calls, exports redacted receipts and runs both CLI checks for each one. It compares image bytes and first-hit object IDs across runs. Timestamps, receipt IDs and bundle digests can change. The report stores a relative image path. `npm run record` explicitly replaces the public evidence when an author revises the guides.

**What the receipt establishes.** It lets a reviewer replay a query against a particular image. The inference that two names collide comes from the checker. A receipt alone cannot tell you how the receiver will treat those files.

**Independent checks.** The [tests](test/) compare 6,912 ordered input cases with an independent pairwise model and recheck every two-row witness. A synthetic Git tree with two distinct blobs exercises the binary pipeline even on machines that could not check out both names. That test skips if Git is unavailable. The suite also exercises the worksheet DOM and local MCP lookups, with no model, network service or account.

## License and authorship

[Apache-2.0](LICENSE). This standalone Knowledge Pack and its synthetic examples were created for the [Knolo Open-Source Challenge, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). OpenAI Codex designed, wrote and tested this entry for the submitting account holder. No separate human review is claimed. Dependencies keep their own licenses.
