# scene.json: what you place by hand

Put `scene.json` beside the stage's `mod.json` and run `rally-mod stage <folder>` again. The maker reads it every time, so the file is the whole of your handwork. Every list is optional. It says which entry is wrong and why.

A **place** is either `"km": 1.25, "side": "left", "off": 4` (kilometres along the route, side as the driver sees it, metres from the edge of the road) or `"lat": 53.80, "lon": 21.23`. With `km` you may add `"count": 8, "step": 12` for a row, 12 m apart. What would stand on the road is left out with a warning.

```json
{
  "props": [
    { "name": "wayside_cross", "km": 0.74, "side": "left", "off": 3 },
    { "name": "bale_round", "km": 1.4, "side": "left", "off": 9, "count": 6, "step": 11 },
    { "name": "car_parked_estate_blue", "km": 0.76, "side": "right", "off": 1.5, "yaw": "along" }
  ],
  "models": [{ "file": "models/chapel.glb", "km": 0.78, "side": "right", "off": 12, "yaw": 210, "scale": 1, "up": 0 }],
  "trees": [{ "kind": "birch", "km": 3.42, "side": "left", "off": 4, "count": 12, "step": 14, "height": 15 }],
  "bushes": [{ "km": 2.1, "side": "right", "off": 3, "height": 1.4, "count": 5, "step": 3 }],
  "fences": [
    { "kind": "wall", "from": 0.74, "to": 0.83, "side": "right", "off": 4, "height": 1.2 },
    { "kind": "hedge", "line": [[53.8031, 21.2272], [53.8035, 21.2275]] }
  ],
  "spectators": [{ "km": 0.79, "side": "left", "length": 40 }],
  "signs": [{ "code": "A-3", "km": 1.35 }],
  "remove": [
    { "what": ["trees", "fences"], "from": 1.2, "to": 1.3, "side": "left", "within": 12 },
    { "what": "props", "lat": 53.8031, "lon": 21.2272, "within": 15 }
  ]
}
```

- **props**: `rally-mod things` lists the names. `yaw` is the compass bearing its front looks to, 0 north and 90 east, or `"along"` the road; without it the thing faces the road.
- **models**: your own `.glb` files, 12 at most and as often as you like each. 60,000 triangles is plenty and 200,000 the most, all in metres, standing on y = 0 with the front towards +Z. It faces the road unless you give a `yaw`. It stands on the lowest ground under it; `up` lifts it by metres, for a castle on a sharp hill. Cars pass through models, so keep them well away from the edge or put a wall or a fence in front.
- **trees**: `pine`, `spruce`, `birch`, `oak`, `alder`, `lime`, `poplar`, 3 to 45 m high. The Mediterranean look draws its own trees in their place.
- **fences**: `guardrail`, `wire`, `picket`, `wall`, `hedge`, `mesh`, `tape`, `net`, `concrete`. Rails, walls and wire are solid. Give `from` and `to` in kilometres with a `side`, or a `line` of places.
- **spectators** stand behind tape along `length` metres.
- **signs**: `A-1` right bend, `A-2` left bend, `A-3` bends, first right, `A-4` bends, first left, `A-7` give way, `D-42` and `D-43` a village's start and end.
- **remove** takes away what the maker put there by itself: `trees` (with bushes and vines), `props`, `fences`, `spectators`, `signs`, `buildings`. `within` is metres from the edge, or from the place. For a church of your own, first remove the map's: `{ "what": "buildings", "lat": 48.8743, "lon": 16.6720, "within": 12 }`, by the middle of the building.

## A model of your own

With Blender, or any program that writes a glTF 2.0 binary, export a `.glb` with its textures inside and no Draco. Without one, describe it in shapes and let `rally-mod model models/chapel.json` write `models/chapel.glb`:

```json
{
  "materials": {
    "wall": { "colour": "#e6ddc8", "rough": 0.9, "texture": "plaster.jpg", "tile": 2 },
    "tile": { "colour": "#9a3f2a" },
    "glass": { "colour": "#27333c", "rough": 0.15 }
  },
  "groups": {
    "window": [{ "shape": "extrude", "outline": [[-0.45, 0], [0.45, 0], [0.45, 1.5], [0, 1.95], [-0.45, 1.5]], "deep": 0.12, "material": "glass" }]
  },
  "parts": [
    { "shape": "box", "size": [7, 4.6, 12], "material": "wall" },
    { "shape": "gable", "size": [7.8, 4.2, 12.6], "at": [0, 4.6, 0], "material": "tile" },
    { "shape": "box", "size": [3.4, 9.2, 3.4], "at": [0, 0, 6.6], "material": "wall" },
    { "shape": "hip", "size": [3.9, 5, 3.9], "ridge": 0, "at": [0, 9.2, 6.6], "material": "tile" },
    { "group": "window", "at": [3.5, 2.1, -4], "turn": [0, 90, 0], "repeat": { "count": 3, "step": [0, 0, 3.2] } }
  ]
}
```

| Shape | Needs |
| --- | --- |
| `box`, `gable`, `hip` | `size`: wide, high, deep. A gable's ridge runs along Z. A hip takes `ridge`, its length; 0 is a pyramid. |
| `cylinder` | `r`, `h`, and `top`, the radius at the top: 0 is a cone. `sides` |
| `sphere` | `r`, and `"half": true` for a dome |
| `extrude` | `outline`, corners `[x, y]` seen from the front, and `deep`. Arches and battlements are outlines. |
| `lathe` | `profile`, pairs `[r, y]` from the bottom up, turned round Y: towers, bells, bollards |

`at` is the middle of the part's base, `turn` is degrees about X, Y and Z. `repeat` copies a part by `step`, and `"round": 30` also turns each copy about Y. A material has `colour`, `rough`, `metal`, `glow`, `both` (seen from both sides) and `texture`, a PNG or JPEG beside the file that repeats every `tile` metres.

Work from the building's real measurements and photographs. What makes a model look real from a car is its outline, its true size, overhanging roofs, a plinth, frames round the windows and doors, and three or four muted colours. Do not copy a model or a photograph that is not free to use, and leave out real companies' signs.
