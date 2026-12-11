# Six Months and a Century

An interactive map comparing how colonial atrocities in three African cases (DR Congo, Kenya, Namibia) were documented, suppressed, and acknowledged, compared against post-Holocaust accountability.

It compares records, trials, and recognition. It does not compare which atrocity was worse.

It's a static site: plain HTML, CSS and JavaScript, with D3 v7, topojson-client, GSAP 3 (with ScrollTrigger) and the world-atlas map loaded from jsDelivr. There's no build step and no backend.

The page has two views: the map with its essays, and "Figure 1" (`#the-wait`), a timeline of all four cases with a table and an event log, opened by the "View the visual" button.

Figure 1 controls: Play / Pause / Replay, a draggable year scrubber, and "Show all" (the complete, static chart, also used when printing). ← and → step from event to event, Home returns to the start, End shows everything, and Escape closes a pinned citation. Hovering, focusing or selecting a marker or bar dims the other cases and shows a citation card. With reduced motion turned on, the figure opens in the static state and nothing animates.

```
index.html        page structure, essays (with footnotes), Figure 1 page
css/style.css     styling
js/main.js        map, panels, Gap chart, Figure 1, table, sources (renders everything from the JSON)
data/cases.json   ALL facts shown on the page
```

## Editing the data (`data/cases.json`)

Every fact on the page comes from this file. The script never fills in missing values. Anything empty shows as **UNKNOWN**.

### Add or fix an event

Events live in `cases[n].events`:

```json
{"stage": "Documentation", "date": "1904", "text": "What happened.", "source": "https://…"}
```

- `stage` must be one of `Atrocity`, `Documentation`, `Suppression`, `Accountability`. The panel groups events under these four markers in that order. Inside each stage, events keep the order they have in the file.
- `date` is free text, such as `"Feb 1904"` or `"1950s–1960s"`.
- `source` is a URL. Leave it as `""` if you don't have one yet; the panel will show "Source: UNKNOWN".
- `sourceTitle` (optional) is the document's citation, e.g. `"William Hague, “Statement to Parliament…,” FCO, June 6, 2013"`. It's used as the link text everywhere the source appears (map panels, Figure 1, the event log, the Sources list); without it the site falls back to the website's domain. Every citation should include a date: the publication date, or `n.d., accessed Month Year` when the page shows none.
- Sources that aren't attached to an event (contested-figure sources, the Holocaust column) get their dated title in the top-level `sourceTitles` object, keyed by URL.
- `plotYear` (optional) places an event dated only by decade or range on Figure 1 (e.g. Operation Legacy at 1961). Without it, such events are listed but not plotted.
- Add `"verify": true` to show an **unverified** badge. Delete the field once you've confirmed the event.

### Other fields

| Field | Shown as |
|---|---|
| `modernName`, `historicalName`, `colonizer`, `years` | Panel header and map tooltip |
| `category` | Map color and legend: `documented` (ochre), `destroyed` (slate), `recognized` (teal) |
| `gapStart`, `gapEnd` | "The Gap": the script computes `gapEnd − gapStart`. Both must be plain numbers (years). |
| `discrepancies[]` | "Contested figures", shown as Source A and Source B side by side (`item`, `a`, `aSource`, `b`, `bSource`) |
| `comparison` | The comparison table. `holocaustSource` plus any URLs in `holocaustSources` are listed as the Holocaust column's sources. `rows` are `{"label": …, "note": …}` (note optional, shown small under the label). Each column array (`holocaust`, `congo`, `kenya`, `namibia`) lines up with `rows`; a cell is `{"value": "1904", "note": "Casement Report…"}` (or a plain string). The value is set large, the note small and grey underneath; `"None"` is shown in italics. Use `""` for UNKNOWN. A cell that contains `(verify)` gets an unverified badge. The last row is the wait in years and is set large. |

The Sources section is built automatically from every unique URL in the file.

Check that the JSON is valid after editing:

```
python3 -m json.tool data/cases.json > /dev/null && echo OK
```

### Essays

The essays (Introduction, Congo, Kenya, Namibia, Conclusion) live in the `.essay-body` blocks in `index.html`, each with its own numbered footnotes in a `<details class="endnotes">` list. If you add a footnote, give the `<sup>` and the `<li>` matching ids (`ref-k10` / `note-k10`) and update the count in the "View … footnotes" summary. If an essay is empty, the page shows "Essay coming soon".

### Last-updated date

Change `LAST_UPDATED` at the top of `js/main.js`.

## Run locally

The page loads the JSON with `fetch()`, which doesn't work when you open `index.html` directly from your files. Start a local server in the project folder:

```
python3 -m http.server 8000
```

Then open <http://localhost:8000>. You need an internet connection, because the map libraries and map data come from a CDN.

## Deploy on GitHub Pages

1. Create a GitHub repository and push these files to it, with `index.html` at the top level.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`, and save.
4. After a minute or so the site will be live at `https://<username>.github.io/<repo>/`.

All paths are relative, so the site works from a repository subfolder URL without any changes.
