# Hanami Play · 花見の遊庭

An interactive floating-garden scene: **drag across the koi pond to stir the water** while sakura petals drift down around you.

Built with three.js and a small wave-equation water simulation. Everything runs in the browser with no build step.

## Controls

| action | input |
| --- | --- |
| stir the pond | click + drag on the water |
| calm the water | press `R` or use the button |
| orbit / zoom | drag the background / scroll |

## How it works

- `js/water.js` — a damped 2D wave equation on a 72×52 heightfield, rendered as a displaced transparent surface. Pointer drags inject impulses; the surface propagates and decays the ripples.
- `js/garden.js` — the environment: gradient dusk sky with image-based lighting, instanced sakura trees, a pagoda tower, torii, stone lanterns, koi, lily pads, floating lanterns, drifting petals and motes. Falling petals loop endlessly and are purely decorative.
- `js/main.js` — renderer, camera controls, pointer interaction and the animation loop.

## Inspired by NeDO

The project started from the principles of [Neural Deformable Optimizer (NeDO)](https://zhoujingyu.com/nedo/) ([code](https://github.com/zhojyu/nedo)): solve deformable scenes by iteratively minimizing an incremental potential (inertia + elastic energy + contacts). This build keeps the interactive-water part of that idea in a form that runs at 60 fps in a browser: the pond is a real-time heightfield simulation driven by your pointer, with no machine learning involved.

## Run locally

ES modules need a server (browsers block module imports from `file://`):

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## License

MIT. three.js is © three.js authors, also MIT.