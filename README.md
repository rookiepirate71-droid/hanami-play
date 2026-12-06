# Hanami Play · 花見の遊庭

An interactive floating-garden scene: **drag the petal cloths with the mouse, fling them into the koi pond, and stir the water.**

Built with three.js, a small XPBD cloth solver and a wave-equation water surface. Everything runs in the browser with no build step.

## Controls

| action | input |
| --- | --- |
| drag a petal | click + drag on any hanging petal |
| fling it | release while dragging fast — the petal keeps its momentum |
| stir the pond | click + drag on the water |
| reset the petals | press `R` or use the button |
| orbit / zoom | drag the background / scroll |

## How it works

- `js/cloth.js` — petal-shaped cloth meshes (14×10 grids) solved with **XPBD**: stretch, shear and bending constraints, pinned stem vertices, contact projection against the water and the ground, damping, gravity, wind and pointer forces.
- `js/water.js` — a damped 2D wave equation on a 72×52 heightfield, rendered as a displaced transparent surface. Pointer drags and petal impacts inject impulses.
- `js/garden.js` — the environment: gradient dusk sky with image-based lighting, instanced sakura trees, torii, stone lanterns, koi, lily pads, floating lanterns, drifting petals and motes.

## Applying the NeDO principles

This demo is inspired by [Neural Deformable Optimizer (NeDO)](https://zhoujingyu.com/nedo/) ([code](https://github.com/zhojyu/nedo)), which solves cloth simulation by *iteratively minimizing the incremental potential* of implicit Euler with a learned graph optimizer.

NeDO needs a CUDA GPU and a trained network, so Hanami Play reinterprets the same principles with a classical solver that runs at 60 fps in a browser:

| NeDO principle | Hanami Play |
| --- | --- |
| incremental potential of implicit Euler | XPBD constraint projection over elastic + contact energies |
| stretch / bending / stitch energies | distance + bending constraints with rest lengths |
| pinned vertices | the petal stem is pinned to the branch |
| penetration-free contacts via DAT truncation | direct projection against the water surface and ground |
| iterative optimization (more iterations = more accuracy) | 4 substeps × 6 solver iterations per frame |
| external forces and damping | gravity, wind, air drag and pointer impulses |

No machine learning is involved here — just the same formulation, small enough to run anywhere.

## Run locally

ES modules need a server (browsers block module imports from `file://`):

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## License

MIT. three.js is © three.js authors, also MIT.