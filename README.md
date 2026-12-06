# Hanami Play · 花見の遊庭

An interactive dusk garden: a koi pond you can stir with the mouse, surrounded by sakura trees, a pagoda, a torii gate and stone lanterns. Built with three.js at real-world scale (1 unit = 1 m), with fully procedural geometry and textures - no external assets.

## Controls

| action | input |
| --- | --- |
| stir the pond | click + drag on the water |
| calm the water | press `R` or use the button |
| orbit / zoom | drag the background / scroll |

## Architecture

```
index.html          page shell, HUD, import map
js/main.js          renderer, camera, pointer interaction, loop
js/garden.js        orchestrator: pond outline, sky, sun, clouds, lights, path
js/terrain.js       400 m terrain, layered ground shader, 120k instanced grass, path stones, fallen petals, distant hills
js/flora.js         recursive sakura trees: swept tapered branches, root flare, bark, instanced five-petal blossoms
js/pagoda.js        three-storey pagoda with tiled curved roofs, plaster walls, shoji windows
js/structures.js    Myojin torii, ishidoro stone lanterns, floating paper lanterns
js/pond.js          organic basin, shoreline rocks, lily pads, lotus, caustics, animated koi
js/water.js         damped 2D wave equation on a heightfield, organic polar surface mesh
js/petals.js        tumbling falling petals, dust motes, light shafts
js/util.js          seeded RNG, value noise, canvas textures, normal maps, tube sweeping, geometry merging
vendor/             three.js r186 + OrbitControls
```

## Simulation notes

- **Water** - a damped 2D wave equation on a rectangular heightfield (112×80) combined with a cloth-style constraint layer: curvature smoothing plus a hard slope limit keep the surface coherent (no stringy spikes), and you can grab the surface like fabric - pull it up or down - and release it to launch ripples. The rendered surface is a polar mesh whose boundary follows the pond's noise-perturbed spline, so the shoreline is organic while the physics stays simple.
- **Petals** - instanced curved, notched, cupped petals 1.2-2.2 cm. They tumble with flutter, share a gusty wind field, and those that land on the pond spawn a ripple and drift on the surface.

Inspired by [Neural Deformable Optimizer (NeDO)](https://zhoujingyu.com/nedo/) ([code](https://github.com/zhojyu/nedo)): iteratively minimizing an incremental potential over elastic and contact energies. This build is a classical real-time reinterpretation for the water surface - no machine learning.

## Tunable constants

| what | where |
| --- | --- |
| pond size | `js/garden.js` → `RX`, `RZ` |
| sun direction | `js/garden.js` → `sunDir` |
| fog density | `js/main.js` → `FogExp2` |
| grass count / radius | `js/terrain.js` → `GRASS_COUNT`, `GRASS_RADIUS` |
| falling petals | `js/petals.js` → `COUNT` |
| water clarity | `js/water.js` → `material.opacity`, `roughness`, `normalScale` |
| wave damping | `js/water.js` → `_wave()` → `c2`, `damp` |
| tree shapes | `js/flora.js` → `TREE_LAYOUT` |

## Run locally

ES modules need a server:

```bash
python -m http.server 8000
# open http://localhost:8000
```

## License

MIT. three.js is © three.js authors, also MIT.