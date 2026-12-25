---
name: bump-version
description: >
  Bumps the mesh-react-native-sdk version using semantic versioning, then writes short,
  human-readable release notes in CHANGELOG.md. Use this skill whenever the user asks to
  bump the version, release a new version, update the version number, prepare a release,
  or update the changelog. Also trigger when the user says things like "we're ready to
  release" or "what version should this be?".

  Steps: diff HEAD against the latest git tag → classify changes as MAJOR/MINOR/PATCH →
  increment the `version` field in package.json → write the release notes in
  CHANGELOG.md.
---

## bump-version skill

### Step 1 — Sync with remote, find the latest tag, and build the diff

First, fetch the latest commits and all tags from origin so the diff reflects the true
published state rather than a stale local snapshot:

```bash
git fetch origin main --tags
```

Then find the latest tag using the same selection and normalisation logic as `release.yaml`
(semver-sorted, leading `v` stripped):

```bash
LATEST_TAG=$(git tag --sort=-v:refname | head -n 1)
LATEST_TAG="${LATEST_TAG#v}"   # strip optional leading 'v'
LATEST_TAG="${LATEST_TAG// /}" # strip any surrounding whitespace
echo "Latest tag: ${LATEST_TAG:-<none>}"
```

If no tags exist (`LATEST_TAG` is empty), treat the full history as the diff
(use `git log --oneline` for context) and assume the current version in `package.json`
is the starting point.

```bash
git diff <latest-tag>..HEAD --stat
git diff <latest-tag>..HEAD -- \
  'src/types/index.ts' \
  'src/components/LinkConnect.tsx' \
  'src/index.ts'
```

Also capture the commit log for the changelog summary:

```bash
git log <latest-tag>..HEAD --oneline
```

---

### Step 2 — Classify the bump

Analyse the diff output against these rules (apply the highest matching level):

#### MAJOR — any of:
- An exported interface or type in `src/types/index.ts` is **deleted or renamed**
- A **required field** is added to `LinkConfiguration` (breaks existing callers)
- An **existing field** is removed from `LinkConfiguration`, `LinkPayload`, `AccessTokenPayload`,
  `DelayedAuthPayload`, `TransferFinishedSuccessPayload`, or `TransferFinishedErrorPayload`
- The `LinkConnect` component's required props change in a breaking way (removal or rename)
- `LinkEventTypeKeys` loses a previously supported event key

#### MINOR — any of (and no MAJOR):
- A **new optional field** is added to `LinkConfiguration`, `LinkSettings`, or any public payload type
- A **new exported interface or type** is added to `src/types/index.ts`
- A **new event type** is added to `LinkEventType` union or `LINK_EVENT_TYPE_KEYS`
- The `LinkConnect` component gains new **optional** props
- A new public utility or hook is exported from `src/index.ts`

#### PATCH — everything else:
- Bug fixes, internal refactors, test additions or changes
- README, CHANGELOG, or `CLAUDE.md` edits
- Dependency version bumps that don't affect the public API
- New or changed private/internal functions
- Changes to `examples/`, `scripts/`, or CI workflow files

When in doubt between MINOR and PATCH, prefer MINOR. When in doubt between MAJOR and MINOR,
**ask the user** before proceeding — a wrong MAJOR bump is hard to undo after publishing.

---

### Step 3 — Read and bump the version

Read the current version:

```bash
node -p "require('./package.json').version"
```

Apply the bump:
- **MAJOR**: increment first number, reset others to 0  →  `2.3.0` → `3.0.0`
- **MINOR**: increment second number, reset third to 0  →  `2.3.0` → `2.4.0`
- **PATCH**: increment third number                     →  `2.3.0` → `2.3.1`

Write the new version back using Edit — change only the `"version"` line in `package.json`,
nothing else.

---

### Step 4 — Write the release notes in CHANGELOG.md

Follow [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) for the sections
and the writing, with one house rule: the heading is the bare version, `## X.Y.Z`. This
section **is** the release notes: `release.yml` copies it into the GitHub release, so
write it for an app developer deciding whether and how to upgrade, not as a commit log.

PRs may add their notes under a `## Unreleased` section at the top of the file, so first
check for one:

```bash
grep -n '^## ' CHANGELOG.md | head -3
```

- **`## Unreleased` exists** — rename that heading to `## X.Y.Z`. Keep its entries, add a
  bullet for each consumer-visible change in the commit log that is not there yet, and
  rewrite or drop any bullet that breaks the writing rules below. Do **not** prepend a
  second section: the release notes are the lines between `## X.Y.Z` and the next `## `
  heading, so notes left under a separate `## Unreleased` would be missing from the
  release.
- **No `## Unreleased`** — prepend a new `## X.Y.Z` section at the very top, under the
  file intro.

Either way the result is one section for the release, directly under the file intro:

```markdown
## X.Y.Z

### Added
- `onEvent` gets `pageLoaded` each time Link shows a screen.

### Fixed
- Link no longer opens dark on a light device when no theme is set.
```

Format rules:
- The heading is exactly `## X.Y.Z`: no brackets, no date. `release.yml` looks for that
  line, and the release notes are taken from it.
- No `## Unreleased` section is left behind; the next PR adds a fresh one.
- Group changes under these sub-headings, in this order, omitting empty ones:
  `### Added` (new features), `### Changed` (changes to existing behaviour),
  `### Deprecated` (soon-to-be removed), `### Removed`, `### Fixed`, `### Security`.
  At least one is required.
- Newest version first. Never edit the notes of a version that has a tag.

Writing rules (required, so the notes stay short and human-readable):
- **Short.** One sentence per bullet, about 100 characters at most. A release usually
  fits in 1–5 bullets; merge related commits into one bullet.
- **For the reader.** Say what the developer can now do, what behaves differently, or
  what they must change. Not how it was implemented.
- **Plain words.** Name public API in backticks (`LinkSettings`, `onEvent`). No internal
  classes or files, commit hashes or author names.
- **No tickets.** Never mention a ticket in the notes: no ticket IDs (`PRG-123`), ticket
  links, or PR or issue numbers (`#20`), even when the commit or PR title has one.
- **Breaking changes say what to do:** "`foo` is removed; use `bar`."
- **Leave out** refactors, tests, CI, build and dependency updates, the example app,
  `README.md` and `CLAUDE.md` changes, unless a developer using the SDK would notice.
  If nothing is consumer-visible, write one bullet, e.g. under `### Fixed`:
  "Internal fixes; no API or behaviour changes."

| ❌ Not this | ✅ This |
|---|---|
| Modified SDKContainer to pass theme query param to WebView (PRG-1234, #50) | `LinkSettings` takes a `theme` for light, dark or system UI. |
| Bump a dependency to a new patch version | *(left out)* |
| Fixed bug | Link no longer opens dark on a light device when no theme is set. |

Before reporting, reread the section as an app developer and rewrite any bullet that
breaks these rules. Then check it for ticket references and remove every one this
prints (a name that only looks like one, such as `UTF-8`, can stay):

```bash
awk -v v="X.Y.Z" '$0 == "## " v {f=1; next} f && /^## /{exit} f' CHANGELOG.md \
  | grep -nE '\b[A-Z][A-Z0-9]+-[0-9]+\b|#[0-9]+|linear\.app|atlassian\.net'
```

---

### Step 5 — Report to the user

After writing the files, summarise:

```
Bumped version: 2.3.0 → 2.4.0  (MINOR)

Reason: added `theme` field to `LinkSettings`, new `LinkTheme` type export.

Files updated:
  • package.json   (version field)
  • CHANGELOG.md   (## Unreleased renamed to ## 2.4.0)

Release notes:

### Added
- `onEvent` gets `pageLoaded` each time Link shows a screen.
```

Always print the new changelog section as above, so the user can review the notes
before committing.

Then ask the user:

> Would you like me to commit these changes?

If they say yes, stage only the two modified files and create a commit:

```bash
git add package.json CHANGELOG.md
git commit -m "chore: bump version to X.Y.Z"
```

If they say no, leave the files as-is.
