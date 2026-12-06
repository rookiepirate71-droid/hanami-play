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
leaf.html           sakura leaf viewer (linked from the garden)
js/main.js          renderer, camera, pointer interaction, camera debug presets (keys 1-4), loop
js/garden.js        orchestrator: pond SDF (single source of truth), sky, sun, clouds, lights, path, sanity asserts, scale audit
js/terrain.js       graded 640 m radial terrain carved by the pond SDF, layered ground colours, 120k grass ribbons, stepping-stone path, fallen petals, hills
js/flora.js         recursive sakura: Catmull-Rom swept tapered tubes, root-flare radius profile, instanced five-petal blossoms + cluster cards
js/structures.js    Myojin torii (4.2 m) and ishidoro stone lanterns (1.6 m large / 0.5 m small)
js/pond.js          bank rocks in three tiers, pebbles, lily pads, lotus, caustics, animated patterned koi
js/water.js         damped wave equation + cloth-style grab and slope constraints, organic polar surface
js/petals.js        tumbling falling petals that land on the water, dust motes, light shafts
js/leaf.js          procedural sakura leaf used by leaf.html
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