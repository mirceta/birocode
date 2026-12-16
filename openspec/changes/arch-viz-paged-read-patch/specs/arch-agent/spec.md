## ADDED Requirements

### Requirement: A visualization of any size is readable by the arch

`read_visualization` SHALL return a stored page in parts that fit a tool result. A page no larger
than the default part SHALL come back whole, marked complete. A larger page SHALL come back as a
part with the page's total size, the part's offset and length, the offset of the next part (null
at the end) and an outline of the page's elements that carry an id. The caller SHALL be able to
ask for a part by `offset` / `length` and for one element by its id. Reading every part in order
SHALL yield the stored content exactly. Tool results SHALL NOT be inflated by escaping characters
that JSON does not require escaped.

#### Scenario: Small page

- **WHEN** the arch reads a page smaller than the default part
- **THEN** the reply holds the whole content, `complete: true` and `nextOffset: null`

#### Scenario: Large page

- **WHEN** the arch reads a 40,000-character page
- **THEN** the reply holds the first part, `size: 40000`, a `nextOffset`, and an outline; reading from each `nextOffset` until it is null returns every character once

#### Scenario: One element

- **WHEN** the arch reads with `element="node-spacex"`
- **THEN** the reply holds that element's opening tag through its closing tag, and its offset and length in the page

#### Scenario: Unknown element

- **WHEN** no element, or more than one, has the given id
- **THEN** the call fails and names the ids the page has (or the ranges of the duplicates)

### Requirement: The arch can change one part of a visualization

`patch_visualization` SHALL change a stored page by replacing an exact text (`find` → `replace`)
or the whole element with a given id (`element` → `html`), leaving everything else byte for byte.
A text SHALL be replaced only when it occurs exactly once, unless `all` is set. When the target is
not found, is ambiguous, or the optional `ifUpdatedAt` no longer matches, nothing SHALL change and
the reply SHALL say why. The reply SHALL carry the sizes before and after and the changed place as
it now reads. Every call is audited.

#### Scenario: Unique text

- **WHEN** the arch patches with a `find` that occurs once
- **THEN** only that text is replaced and the reply shows it in context

#### Scenario: Ambiguous or missing text

- **WHEN** `find` occurs zero or several times and `all` is not set
- **THEN** the page is unchanged and the reply gives the count

#### Scenario: Element by id

- **WHEN** the arch patches with `element` + `html`
- **THEN** that element's outer HTML is replaced and the text before and after it is identical to before

### Requirement: The version a change replaces is kept

The visualization store SHALL set aside a page's content before a write, a patch or a delete
changes it, as a plain file per version, keeping the newest 20 per page, whoever made the change.
`restore_visualization` SHALL list a page's kept versions and put one back; the content a restore
replaces SHALL itself be kept.

#### Scenario: Patch then restore

- **WHEN** the arch patches a page and then restores the version before the patch
- **THEN** the page's content equals what it was before the patch, and the patched content is among the kept versions

#### Scenario: Deleted page

- **WHEN** a page is deleted
- **THEN** its last content remains on disk under the store's history folder
