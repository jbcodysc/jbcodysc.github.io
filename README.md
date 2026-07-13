# James's personal website

This folder contains a static website for GitHub Pages. It uses plain HTML and CSS, with no framework or build step.

## Structure

- `index.html` — main page
- `math-notes/index.html` — mathematics interests
- `physics-interests/index.html` — physics interests
- `xrd-work/index.html` — X-ray diffraction work
- `hobbies/index.html` — hobbies
- `assets/styles.css` — all colors, layout, and styling
- `documents/` — a suggested place for PDFs
- `images/` — a suggested place for photographs

## Adding a PDF

1. Put the PDF in the `documents` folder.
2. Open the HTML file for the section where it belongs.
3. Replace one placeholder card with a link such as:

```html
<article class="document-card">
  <span class="document-type">PDF · July 2026</span>
  <h3>Title of the document</h3>
  <p>A short explanation of what the document contains.</p>
  <p><a href="../documents/example.pdf">Read the document →</a></p>
</article>
```

From the main `index.html`, use `documents/example.pdf` instead of `../documents/example.pdf`.

## Adding an image

Put the image in the `images` folder, then insert:

```html
<img src="../images/example.jpg" alt="A useful description of the image">
```

Use lowercase filenames without spaces when possible.
