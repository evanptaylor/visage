# VISAGE — Volumetric Face Atelier

An interactive 3D head you can orbit with your mouse, with face-photo projection
mapping. Upload (or drag-and-drop) any portrait and a holographic scan ring
sweeps the bust as the image fades onto the face.

## Features

- **Procedural head** — sculpted in real time from a 160×160 sphere with analytic
  deformations (cranium, jaw, chin, brow, cheekbones, nose, eye sockets). No model
  files to host.
- **Click + drag to orbit**, scroll to dolly. Auto-rotates when idle.
- **Face mapping** — planar UV projection wraps your photo onto the front of the
  head and fades it out around the sides via a custom shader blend. Iridescent
  chrome skin before upload; softened matte skin after.
- **Scan-ring choreography** on every upload.
- **Tuning sliders** for face scale and vertical position.
- **PNG export** of the current view.
- Responsive, keyboard-focusable controls, respects `prefers-reduced-motion`.

## File structure

```
visage/
├── index.html
├── css/
│   └── style.css
├── js/
│   └── app.js
└── README.md
```

Three.js (v0.160) and fonts load from CDNs (jsDelivr / Google Fonts), so there is
nothing to build or install.

## Run locally

ES modules require a server (opening index.html via `file://` won't work):

```bash
cd visage
python3 -m http.server 8000
# then open http://localhost:8000
```

or `npx serve .`

## Host it

Any static host works — just upload the folder as-is:

- **GitHub Pages**: push the folder to a repo, enable Pages on the main branch.
- **Netlify / Vercel / Cloudflare Pages**: drag the folder into the dashboard.
- **Any web server**: copy the folder to your web root.

## Tips for best results

- Use a front-facing portrait, roughly square, face centered.
- After upload, use the **face scale** and **face height** sliders to line the
  eyes/mouth up with the sculpted brow and chin.
