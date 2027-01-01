# RallySim mods

[RallySim](https://worldrallysim.com) is a realistic rally simulator that runs in the browser, with tyre physics calculated 1,000 times a second. This repository lets you, or your AI agent, add to it: a GPX route becomes a stage with its real hills, houses, fields and woods, a glTF model becomes a car, a folder of recordings becomes a co-driver who reads the pacenotes.

Stages, cars, pacenotes, liveries and sponsor boards made by the people who play RallySim. This repository is the guide and the tools. The mods themselves are stored by the game.

## Play one

In the game's main menu choose **Mods**: every mod is there, ready to pick and drive. The game is free, at [worldrallysim.com/play](https://worldrallysim.com/play), and needs no account.

## Make one

Let an AI agent do it. Tell yours:

> Get the RallySim mod skill from https://github.com/jsobolew/rally-mods (skills/rally-mod), read its SKILL.md and follow it. Make me a stage from this GPX file, look at the pictures of it and improve it until no kilometre is dull.

[`skills/rally-mod`](skills/rally-mod) is a skill for Claude Code, Codex and other agents that read skills. Install it with one command:

```sh
npx skills add jsobolew/rally-mods --skill rally-mod
```

Or copy the folder to where yours keeps them, for Claude Code:

```sh
git clone --depth 1 https://github.com/jsobolew/rally-mods && mkdir -p ~/.claude/skills && cp -R rally-mods/skills/rally-mod ~/.claude/skills/
```

Then say what you want, for example "make a RallySim stage from this GPX file" or "turn this Blender model into a RallySim car and publish it".

By hand, the same commands work on their own with Node 20:

```sh
npx github:jsobolew/rally-mods stage route.gpx "Forest Loop"
npx github:jsobolew/rally-mods stage --invent 7 --km 2 "Copper Hollow"
npx github:jsobolew/rally-mods look forest-loop
npx github:jsobolew/rally-mods new car "Morav Kestrel"
npx github:jsobolew/rally-mods pacenotes recordings "Calm Anna" --source "Read by me"
npx github:jsobolew/rally-mods check morav-kestrel
npx github:jsobolew/rally-mods publish morav-kestrel
```

`new` starts from a [template](skills/rally-mod/templates) that already works, so there is always something to drive while you change it. The [Morav Skarvane](https://github.com/jsobolew/morav-skarvane) is a finished one.

## Put yours in the game

- With the command: `npx github:jsobolew/rally-mods publish <folder>`.
- Or in the game: **Mods**, **Share**, choose the folder, tick **Make it public** if everybody should see it, and upload.

It is checked and there at once. You need no account and no repository, and nobody has to approve it. By publishing you say that it keeps to the [rules](RULES.md).

The first time you get a key, kept in `~/.rally-mods/keys.json`, or in the browser if you published from the game. Only that key can change the mod or take it off, so keep a copy.

- **A new version:** raise `version` in `mod.json` and publish again.
- **Who can see it:** a public mod is in everybody's menu. One that is not public is on no list, and only people with its link can play it. Upload it that way with `publish --not-public`, or change it later with `hide <id>` and `show <id>`, or with the tick under **Share** in the game. Copies people already have keep working.
- **Delete it:** `npx github:jsobolew/rally-mods remove <id>`, or **Delete** under **Share** in the game.
- **Votes:** people who have driven with a public mod can say whether they like it, and the menu shows how many do.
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
  "car": { "model": "car.glb", "base": "rally2" }
}
```

`preview` is the picture in the game's menu, 16:9. `rally-mod look` and `rally-mod publish` photograph a stage that has none; for anything else, make one.

`rights` is `own`, `permission` or `licensed`. A mod with something in it that you may not share, such as a model of a real car, takes `"private": true` instead: it plays in your own browser and cannot be published. The last line depends on `type`:

| Type | Its line | Notes |
| --- | --- | --- |
| `car` | `"car": { "model": "car.glb", "base": "rally2", "setup": "setup.json" }` | `base` is `rally2`, `rally1` or `wrc`: whose engine, gears and sound it uses. `setup` may be left out. |
| `pacenotes` | `"pacenotes": { "voice": "voice.wav", "words": "words.json" }` | Made by `rally-mod pacenotes` from one WAV recording for each call; `--words` lists them. `voice` is 16-bit mono, 40 MB at most. `words` says where each call is: `{ "hp_left": [[0, 16531]] }`, first sample and number of samples, one pair a take. |
| `livery` | `"livery": { "for": "skarvane", "image": "livery.jpg" }` | `for` is `skarvane` or the id of a car mod. |
| `sponsors` | `"sponsors": { "boards": ["a.png", "b.png"], "event": "Harvest Rally" }` | Boards are 1296 × 360 pixels. `event` may be left out. |
| `stage` | `"stage": { "pack": ["stage.pack.gz"], "sky": "baranowo" }` | Made by `rally-mod stage`. A big stage comes in parts, listed in order. `aerial` can name a picture from above. `"look"` is what grows there and what the ground is like: `mediterranean`, `savanna`, `steppe` or `desert`; without it, green fields and woods. |

## Credits of a stage

Most free map data must be credited where people can see it. The game does that for you: whoever drives your stage finds under Esc, Settings, Privacy and credits its author, its licence and every line of `sources`. Write them to be read there, one line for each thing used: what it is, whose it is, its licence and a link.

`rally-mod stage` adds the lines for the hills, houses, woods and lakes it fetches. Leave those in. Add your own for the route and anything else, in the words its owner asks for:

| You used | Write |
| --- | --- |
| A route you drew or recorded | `Route recorded by me` |
| A route or anything else from OpenStreetMap | `Route © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright` |
| CC BY data | `Aerial photo: National Land Survey of Finland, Orthophotos, 11/2026, changed. CC BY 4.0, https://creativecommons.org/licenses/by/4.0/` |
| French IGN data | `Source: IGN, BD ORTHO®, 11/2026. Licence Ouverte 2.0, https://www.data.gouv.fr/datasets/bd-ortho-r` |

A line has at most 300 characters and there can be 40. Google Maps, Google Earth and similar services do not allow their maps and pictures to be used in a game, credited or not.

## A car model

- One `.glb` (glTF 2.0 binary) in metres, textures inside, no Draco compression.
- The nose points along +Z. In Blender that is −Y, with the exporter's "+Y Up" left on.
- Wheels are objects called `wheel_fl`, `wheel_fr`, `wheel_rl` and `wheel_rr`. Without them the game's own wheels are used. The car is placed by its wheels, so its height and origin do not matter.
- Materials: "glass" in the name makes a window, "brake" a brake light.
- An empty called `driver_eye` gives an inside camera. An object called `steering_wheel` turns; its local Y axis is the column.
- Under 250,000 triangles, all four wheels counted, runs well everywhere; 800,000 is the most. Textures up to 4096 pixels.

## Looking after the mods

[`skills/rally-review`](skills/rally-review) helps an agent look into a report. `skills/rally-mod/scripts/lib`, `scripts/physics`, `templates/car/car.glb` and `templates/livery/livery.jpg` come from the game: change them there and export again.
