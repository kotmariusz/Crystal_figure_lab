# Crystal figure lab

Figures of crystals for a thesis or a paper, made in the browser, also on a phone. Open a crystal, turn it, choose how
long bonds may be, put several views and charts on one page, give it the size it needs in the document, and save it as a
PDF, SVG or PNG. Files are read in the browser and are not sent anywhere.

**[Open the page](https://kotmariusz.github.io/crystal_figure_lab/)**, or
**[get the version that works without internet](https://kotmariusz.github.io/crystal_figure_lab/#guide-offline)**: one file, no
installation. It is free software under the [GNU General Public License](#licence).

![The studio with a figure of graphite: from the side, from above, and its bands](media/studio.png)

| Section | What it does |
| --- | --- |
| Studio | The page with its views, and the controls beside it. |
| Guide | How to make a figure, with small figures that react: bonds and the gap between layers, charts, a figure for LaTeX or Word, *b* or *b*\*, four styles, building a crystal from the table in a paper, marks for texts, keys, the version without internet, sources, licence. |

## What it can do

- **Open** CIF, POSCAR, XYZ and extended XYZ, XSF, PDB, cube and the text output of GPAW, also relaxations with several
  steps. Twelve crystals are included.
- **Bonds**: a limit for each pair of elements, on a ruler that shows which distances occur. The page says whether the
  gap between van der Waals layers stays open.
- **Cell and atoms**: lengths, angles or vectors, supercells of any shape, empty space above a slab, a table of the
  atoms, replacing or deleting elements.
- **Symmetry**: finds the space group, builds a crystal from the operations in a file, from a group or from operations
  typed by hand. Symmetry copies move along with an atom.
- **Views**: as many as the page needs, each with its own direction, number of cells, style, legend, cell size, compass, scale bar and
  axes. A change in one view never touches the others.
- **Distance between layers**: the gap and the distance from middle to middle, as numbers and as an arrow in the figure.
- **Texts that move**: drag a caption, its letter, a measured bond or angle, a length or the title. A double click puts it
  back. Measured values can have their own words, colour and decimals.
- **Charts**: PDF, SVG, PNG and JPG from any program beside the crystals, each in a view with a caption. A PDF stays as it
  is inside a saved PDF. The letters of an SVG can get the size and the typeface of the figure.
- **Size for a document**: say which page, margins and letters your LaTeX or Word document has and how much of the width and
  height the figure takes. The studio works out its size, shows it on a page of text, and gives the lines for LaTeX. Widths
  for Elsevier, Nature, ACS and Physical Review are in the list, too.
- **Page**: any size, a grid with shares, views over several places or free places, sizes of all texts, (a), (b), (c).
- **Save** PDF and SVG with shaded atoms as shapes, and PNG with up to 1200 dpi. A saved file also holds the figure
  itself, so it can be opened here again and changed.

## Open it

- **On the internet:** <https://kotmariusz.github.io/crystal_figure_lab/>
- **Without internet:** press *Offline version* at the top of the page and then *Save the page as one file*. If there are
  [releases](../../releases), they have the same file, `crystal_figure_lab.html`. Open it with a double click. It has everything
  inside, about 5 MB, and can be copied to any computer or passed on.
- **This folder:** a double click on `index.html` is not enough, because browsers do not let a page opened from disk load its
  scripts and data. Start a small web server in the folder with `python -m http.server` and open <http://localhost:8000>.

The page and the version without internet need a browser from 2023 or later. They were tried in Chrome 109, 119 and 159,
Firefox 115 and 162, and WebKit 2.52, the engine of Safari. Chrome 109 and Firefox 115 are the last ones for Windows 7 and 8.

A link such as `…/#studio=graphene` opens an example. The names are in `js/examples.js`.

## From the Colab notebook to this page

| In the notebook | Here |
| --- | --- |
| Upload | *Crystal → Open a file*, or drop the file on the page |
| Unit cell, Supercell expansion | *Crystal → Cell* and *Larger cell* |
| Append cells around | *View → Shown part*, for each view by itself |
| Max bond, pair-specific cutoffs | *Atoms and bonds*: one ruler for each pair |
| Atoms, Select unconnected, Delete all of element | *Crystal → Atoms* |
| Detect symmetry, manual operations | *Crystal → Symmetry* |
| Panel grid, Use current | Turn each view on the page itself. There is nothing to copy. |
| Panel fill, zoom | Mouse wheel or two fingers, or *View → Size* |
| Legend, cell-dim, compass with X/Y offsets | Drag them, or type millimetres under *View → Legend, sizes, compass* |
| Page, margin, gaps, text sizes | *Page* |
| Export & download | *Save PDF*, or *Page → Save* for SVG, PNG and the file name |

## Folders

| Folder | Content |
| --- | --- |
| `index.html`, `css/`, `js/` | The app. Plain JavaScript modules, no build step. |
| `LICENSE` | The GNU General Public License, version 3. |
| `examples/` | The crystals as CIF. The second line of each names its source. One whole figure with a chart as JSON. |
| `fonts/` | The letters in the figures, which are embedded in every PDF, and those of the page. `LICENSES.txt` says where they come from. |
| `vendor/` | Programs by others: moyo, which finds the space group, and PDF.js, which shows charts from PDF files and is only loaded when a figure has one. `LICENSES.txt` has their licences. |
| `media/` | The picture above. |
| `tests/` | Tests, and the files they read. |

## Put your own version online

Upload the folder to a public repository of yours, or fork this one. Then open *Settings → Pages* in it, set *Source* to
*Deploy from a branch*, choose *main* and */ (root)*, and save. The page appears after a minute or two at
`https://NAME.github.io/REPOSITORY/`. After an update, browsers keep the old files for some minutes. Reload the page once
more if something looks odd.

The version without internet needs no work of its own. The button packs the files of the page as they are at that moment, with
new modules and examples. Three things name this site and its author: the links at the top of this file, the message in
`index.html` for people who open it from disk, and `COPYRIGHT` in `js/site.js`. Add your name there and keep the old one.

## Change it

- **A new example**: put a CIF into `examples/` and add a line to `js/examples.js`.
- **What a new view, page or file starts with**: `VIEW`, `PAGE` and `OUT` in `js/state.js`. The set-ups are in `SETUPS`.
- **Colours and radii of the elements**: the table in `js/elements.js`. Each element has the colour of Jmol and a softer one.
- **Paper sizes**: `PAPER` in `js/page.js`. **Documents and journals**: `CLASSES`, `KINDS` and `JOURNALS` in
  `js/document.js`.
- **A file format**: a reader or a writer in `js/formats.js`.
- **How atoms and bonds are drawn**: `js/scene.js` makes a list of shapes in millimetres; `js/canvas.js`, `js/svg.js` and
  `js/pdf.js` draw this list. A new shape has to be added to all three.
- **Charts**: `js/charts.js` puts them into their places. `js/svgin.js` reads SVG, `js/pdfin.js` copies a page of a PDF,
  `js/raster.js` reads PNG and JPEG.
- **Letters that are missing in the figures**: `SIGNS` in `fonts/make_fonts.py`, which makes the fonts again.
- **The guide**: `js/guide.js`.
- **The version without internet**: `js/offline.js` turns each module into a function. It knows named imports
  (`import { a, b as c } from './x.js'`) and one name after each `export`, and says so if a module looks different.

## Tests

    node --test tests/*.test.mjs

needs Node 22 or later, and nothing else. The tests read files that ASE 3.30.0 wrote in each format and compare the
crystals, write and read back the operations of all 530 settings of the space groups, find 16 groups again from their own
operations, check bonds, layers and supercells, compare the letters with fontTools, open saved figures again, and change
every setting of a view to see that the other views stay exactly as they were. They also read charts that Matplotlib 3.11
wrote as SVG and PDF, put them into figures, and check the sizes for documents. The version without internet is packed, and its
modules are compared with the files.

Figures for five kinds of LaTeX documents were set with pdfTeX. The size of each figure and of its letters came out as the
studio says.

ASE 3.30.0 and spglib 2.8.0 also read the twelve examples. They find the same space groups, volumes and numbers of
neighbours.

## Sources

The papers behind the examples are listed at the end of the guide and in `js/examples.js`. If you use one of these
crystals in a thesis, cite its paper.

- Covalent radii, for the suggested bonds: B. Cordero et al., Dalton Trans. 2832 (2008),
  [10.1039/b801115j](https://doi.org/10.1039/b801115j)
- Van der Waals radii, for filled space: S. Alvarez, Dalton Trans. 42, 8617 (2013),
  [10.1039/c3dt50599e](https://doi.org/10.1039/c3dt50599e)
- The colours named Jmol: [Jmol](https://jmol.sourceforge.net/jscolors/)
- The margins of the LaTeX classes were measured with TeX Live 2023.
- Widths of figures and sizes of letters, read in December 2026:
  [Elsevier](https://www.elsevier.com/authors/policies-and-guidelines/artwork-and-media-instructions/artwork-sizing),
  [Nature](https://www.nature.com/nature/for-authors/final-submission),
  [ACS](https://researcher-resources.acs.org/publish/author_guidelines/pdf?coden=jacs),
  [Physical Review](https://journals.aps.org/prl/info/infoL.html)

## Licence

Copyright © 2026 Mariusz Kot

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as
published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [GNU General Public License](LICENSE) for more details.

Additional permission under section 7 of the GNU General Public License, version 3: you may combine this program with the fonts
in its folder `fonts/`, or with other fonts, and pass on the result, also as one file. The fonts keep their own licences.

In short: use it for any purpose, change it and pass it on, for free or for money. Whoever passes on a changed version gives it
the same licence, together with its source code. **Figures made with it are yours.** The licence covers the program, not what
comes out of it.

### Programs and fonts by others

| Part | Used for | Licence |
| --- | --- | --- |
| [moyo](https://github.com/spglib/moyo) 0.22.3 by Kohei Shinohara and others | space groups | MIT or Apache 2.0 |
| [PDF.js](https://github.com/mozilla/pdf.js) 6.5.438 by Mozilla | PDF charts on the screen | Apache 2.0, small parts MIT and BSD |
| Liberation Sans and Serif, cut down and renamed | letters in the figures | SIL Open Font License 1.1 |
| DejaVu Sans, cut down | letters in the figures | Bitstream Vera licence |
| [Latin Modern](https://www.gust.org.pl/projects/e-foundry/latin-modern), changed and renamed | letters in the figures | GUST Font License |
| [IBM Plex](https://github.com/IBM/plex), unchanged | letters of the page | SIL Open Font License 1.1 |

The licences of the two programs can be combined with version 3 of the GNU GPL. Apache 2.0 does not go together with
version 2, so an older GPL would not do. The fonts are separate works and keep their licences. All texts and details are in
[`vendor/LICENSES.txt`](vendor/LICENSES.txt) and [`fonts/LICENSES.txt`](fonts/LICENSES.txt).
