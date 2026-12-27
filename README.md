# RallySim mods

Cars, stages, liveries and sponsor boards made by the people who play RallySim. This repository is only the list: every mod lives in its author's own repository.

## Play one

In the game press Esc and choose **Mods**.

## Make one

Let an AI agent do it. [`skills/rally-mod`](skills/rally-mod) is a skill for Claude Code, Codex and other agents that read skills. Copy the folder to where yours keeps them, for Claude Code:

```sh
git clone --depth 1 https://github.com/jsobolew/rally-mods && mkdir -p ~/.claude/skills && cp -R rally-mods/skills/rally-mod ~/.claude/skills/
```

Then say what you want, for example "make a RallySim stage from this GPX file" or "turn this Blender model into a RallySim car and register it".

By hand, the same commands work on their own with Node 20:

```sh
npx github:jsobolew/rally-mods stage route.gpx "Forest Loop"
npx github:jsobolew/rally-mods new car "Morav Kestrel"
npx github:jsobolew/rally-mods check morav-kestrel
```

`new` starts from a [template](skills/rally-mod/templates) that already works, so there is always something to drive while you change it. The [Morav Skarvane](https://github.com/jsobolew/morav-skarvane) is a finished one.

## Add yours

This register is a folder of small files, one for each mod. Yours is `mods/<id>.json`, with the `id` from your `mod.json` and the address of your public repository on GitHub, GitLab or Codeberg:

```json
{
  "address": "https://github.com/you/your-mod"
}
```

Add it yourself in whichever way you like:

- on the game's Mods page, under **Register**, which checks your mod and opens GitHub with the file written;
- with `npx github:jsobolew/rally-mods register <address>`, if you have the GitHub CLI;
- by hand, with a pull request.

It is checked, and goes in by itself when it passes and the repository is yours or you have commits in it. New ones are picked up every few minutes, and the game shows the mod soon after. If something is wrong, the answer on the pull request says what. A mod that isn't yours waits for a person.

For a new version, raise `version` in your `mod.json` and push. The register takes it in within about an hour. To take your mod off, delete the file.

By adding a mod you say that it keeps to the [rules](RULES.md).

## The list

<!-- mods -->
| Mod | Kind | By | Licence |
| --- | --- | --- | --- |
| [Morav Skarvane](https://github.com/jsobolew/morav-skarvane) 1.0.0 | Car | RallySim | CC-BY-4.0 |
<!-- /mods -->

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
| `stage` | `"stage": { "pack": ["stage.pack.gz"], "sky": "baranowo" }` | Made by `rally-mod stage`. A big stage comes in parts, listed in order. `aerial` can name a picture from above. |

## A car model

- One `.glb` (glTF 2.0 binary) in metres, textures inside, no Draco compression.
- The nose points along +Z. In Blender that is −Y, with the exporter's "+Y Up" left on.
- Wheels are objects called `wheel_fl`, `wheel_fr`, `wheel_rl` and `wheel_rr`. Without them the game's own wheels are used. The car is placed by its wheels, so its height and origin do not matter.
- Materials: "glass" in the name makes a window, "brake" a brake light.
- An empty called `driver_eye` gives an inside camera. An object called `steering_wheel` turns; its local Y axis is the column.
- Under 250,000 triangles, all four wheels counted, runs well everywhere; 800,000 is the most. Textures up to 4096 pixels.

## Looking after the register

- **New mods** go in by themselves. Pull requests that stay open need a person: [`skills/rally-review`](skills/rally-review) helps an agent do the looking.
- **Taking one off:** delete `mods/<id>.json` and add `{ "id": "<id>", "reason": "…" }` to `blocked.json`. Use `"address"` instead of `"id"` to block a whole repository.
- `skills/rally-mod/scripts/lib`, `scripts/physics` and `templates/livery/livery.jpg` come from the game. Change them there and export again.
