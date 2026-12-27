# RallySim mods

Cars, stages, liveries and sponsor boards made by the people who play RallySim. This repository is the guide and the tools. The mods themselves are stored by the game.

## Play one

In the game press Esc and choose **Mods**.

## Make one

Let an AI agent do it. Tell yours:

> Get the RallySim mod skill from https://github.com/jsobolew/rally-mods (skills/rally-mod), read its SKILL.md and follow it. Make me a stage from this GPX file.

[`skills/rally-mod`](skills/rally-mod) is a skill for Claude Code, Codex and other agents that read skills. Copy the folder to where yours keeps them, for Claude Code:

```sh
git clone --depth 1 https://github.com/jsobolew/rally-mods && mkdir -p ~/.claude/skills && cp -R rally-mods/skills/rally-mod ~/.claude/skills/
```

Then say what you want, for example "make a RallySim stage from this GPX file" or "turn this Blender model into a RallySim car and publish it".

By hand, the same commands work on their own with Node 20:

```sh
npx github:jsobolew/rally-mods stage route.gpx "Forest Loop"
npx github:jsobolew/rally-mods stage --invent 7 --km 2 "Copper Hollow"
npx github:jsobolew/rally-mods new car "Morav Kestrel"
npx github:jsobolew/rally-mods check morav-kestrel
npx github:jsobolew/rally-mods publish morav-kestrel
```

`new` starts from a [template](skills/rally-mod/templates) that already works, so there is always something to drive while you change it. The [Morav Skarvane](https://github.com/jsobolew/morav-skarvane) is a finished one.

## Put yours in the game

- With the command: `npx github:jsobolew/rally-mods publish <folder>`.
- Or in the game: **Mods**, **Share**, choose the folder, **Publish**.

It is checked and on everybody's Mods page at once. You need no account and no repository, and nobody has to approve it. By publishing you say that it keeps to the [rules](RULES.md).

The first time you get a key, kept in `~/.rally-mods/keys.json`, or in the browser if you published from the game. Only that key can change the mod or take it off, so keep a copy.

- **A new version:** raise `version` in `mod.json` and publish again.
- **Take it off:** `npx github:jsobolew/rally-mods remove <id>`, or **Take off** under **Share** in the game.
- **Limits:** 60 MB a mod, 10 uploads a day.

To try a mod before that, choose **Open a folder** on the Mods page. It also plays mods from any public GitHub, GitLab or Codeberg repository whose address you paste.

## What goes in mod.json

```json
{
  "format": 1,
  "id": "morav-kestrel",
  "type": "car",
  "name": "Morav Kestrel",
  "version": "1.0.0",
  "author": "Your name",
  "description": "An invented hatchback from the eighties.",
  "licence": "CC-BY-4.0",
  "rights": "own",
  "sources": ["Model and livery made by me in Blender"],
  "preview": "preview.jpg",
  "car": { "model": "car.glb", "base": "fabia" }
}
```

`rights` is `own`, `permission` or `licensed`. The last line depends on `type`:

| Type | Its line | Notes |
| --- | --- | --- |
| `car` | `"car": { "model": "car.glb", "base": "fabia", "setup": "setup.json" }` | `base` is `fabia`, `yaris` or `focus`: whose engine, gears and sound it uses. `setup` may be left out. |
| `livery` | `"livery": { "for": "skarvane", "image": "livery.jpg" }` | `for` is `skarvane`, `yaris` or the id of a car mod. |
| `sponsors` | `"sponsors": { "boards": ["a.png", "b.png"], "event": "Harvest Rally" }` | Boards are 1296 × 360 pixels. `event` may be left out. |
| `stage` | `"stage": { "pack": ["stage.pack.gz"], "sky": "baranowo" }` | Made by `rally-mod stage`. A big stage comes in parts, listed in order. `aerial` can name a picture from above. `"look": "mediterranean"` grows umbrella pines, olives, scrub, rocks and dry grass instead of northern woods. |

## A car model

- One `.glb` (glTF 2.0 binary) in metres, textures inside, no Draco compression.
- The nose points along +Z. In Blender that is −Y, with the exporter's "+Y Up" left on.
- Wheels are objects called `wheel_fl`, `wheel_fr`, `wheel_rl` and `wheel_rr`. Without them the game's own wheels are used. The car is placed by its wheels, so its height and origin do not matter.
- Materials: "glass" in the name makes a window, "brake" a brake light.
- An empty called `driver_eye` gives an inside camera. An object called `steering_wheel` turns; its local Y axis is the column.
- Under 250,000 triangles, all four wheels counted, runs well everywhere; 800,000 is the most. Textures up to 4096 pixels.

## Looking after the mods

[`skills/rally-review`](skills/rally-review) helps an agent look into a report. `skills/rally-mod/scripts/lib`, `scripts/physics`, `templates/car/car.glb` and `templates/livery/livery.jpg` come from the game: change them there and export again.
