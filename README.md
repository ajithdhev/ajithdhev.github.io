# ajithdhev.com

Personal site of **Ajithkumar Dhevarajan** - AI Product Manager, Toronto.

Static, dependency-light, no build step. Hosted on GitHub Pages with the
custom domain `ajithdhev.com`.

## Stack
- Hand-written semantic HTML + one CSS file (system fonts → instant paint).
- `light` / `dark` / `system` theme switch, resolved pre-paint (no flash),
  persisted in `localStorage`.
- Hero replay of the [Agent General Assembly](https://agentgeneralassembly.com):
  193 AI agents debating who gets the next 1 million AI chips. Plain canvas, no
  libraries. Plays on a loop with a pause button, reads as text without
  JavaScript, honours `prefers-reduced-motion`, and only runs while it is
  playing and on screen.

## Structure
```
index.html            single page
404.html              not-found page
CNAME                 custom domain (ajithdhev.com)
favicon.svg           the AD. logo as a tab icon, light and dark
favicon.ico           the same for browsers without SVG icons
apple-touch-icon.png  the same for the iPhone home screen
robots.txt sitemap.xml
assets/css/styles.css
assets/js/theme.js        theme switch
assets/js/debate.js       the debate in the hero
assets/js/debate-data.js  the recorded session it replays
assets/js/reveal.js       fades content in on scroll
assets/js/sky.js          star map of the night sky over Ooty
```

## Local preview
```
python3 -m http.server 8000   # then open http://localhost:8000
```

## Deploy
Push to `main`. GitHub Pages serves the repo root automatically (this is the
`ajithdhev.github.io` user site). Content edits = edit `index.html` and push.
