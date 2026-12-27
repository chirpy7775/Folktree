# Folktree

Family tree viewer for GEDCOM files. It shows everyone in the file on one chart and keeps all notes open.

**[Open Folktree](https://chirpy7775.github.io/Folktree/)** · **[See an example](https://chirpy7775.github.io/Folktree/?tree=example.ged)**

![The Darwin and Wedgwood families on one chart, with Charles Darwin selected](docs/chart.png)

## Features

- Everyone at once. There is no root person to pick: in-laws, half-siblings and branches that are not connected to anyone are all on the chart.
- Three layouts: **Across** (generations from left to right), **Down** (from top to bottom) and **Stacked** (from top to bottom, with partners and siblings under each other, which keeps wide families readable).
- Click a person to see everything about them: relatives, facts, notes, stories and sources. Nothing is folded away. Lines to their ancestors and descendants light up.
- **Notes** puts all the texts in the file on one page, by generation.
- Search looks through names, places and the text of the notes.
- Colours by surname. Forms that change with gender, such as Novák and Nováková, count as one family.
- Light and dark theme, works on phones.

![All notes on one page](docs/notes.png)

## Your data

The file is read in your browser and is not sent anywhere. There are no accounts, analytics or cookies, and a [Content Security Policy](index.html) forbids the page from contacting any other site.

A copy of the last file stays in the browser's local storage so that you don't have to open it every time. **Close file** removes it.

## Files

Opens `.ged` files in GEDCOM 5.5, 5.5.1 and 7.0, in UTF-8, UTF-16, ANSEL and the common Windows and Macintosh encodings. Tested with trees of up to 5,000 people.

Photos and `.gdz` archives are not supported. Folktree only shows the file and never changes it.

## Keyboard

| Key | Action |
|---|---|
| `/` | Search |
| `+` `-` | Zoom |
| `0` | Whole family |
| `Esc` | Close the person |

## Run your own copy

There is nothing to install or build. Download the repository and open `index.html`, or put the files on any static hosting.

To publish a particular tree, put its file next to `index.html` and link to `?tree=name.ged`. Anyone with the link can then download the file, including whatever it says about living people.

## License

Folktree is under the [GNU General Public License v3.0](LICENSE): if you publish a changed version, its source has to be open under the same license. The font is [Golos Text](https://github.com/googlefonts/golos-text), under the [SIL Open Font License](font-OFL.txt).

The example tree was put together from Wikipedia's article on the [Darwin–Wedgwood family](https://en.wikipedia.org/wiki/Darwin%E2%80%93Wedgwood_family) and the sources named in it.
