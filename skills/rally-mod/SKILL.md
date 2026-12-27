---
name: rally-mod
description: Make, check, publish and register a mod for the RallySim browser game - a stage from a GPX/KML/GeoJSON route, a car from a .glb model, a livery, or sponsor boards. Use when someone wants to add a car, road, location, livery or advertiser to RallySim, fix a mod that fails its check, update one, or register a repository as a RallySim mod.
---

# RallySim mods

A mod is a public Git repository with `mod.json` at its top and the files it names. It is only data. The register is a public list that links to the repository at one exact commit.

Every command below is `node <this skill's folder>/scripts/rally-mod.mjs …`, written `rally-mod`. It needs Node 20 or newer and nothing to install. `rally-mod --help` lists the options.

## 1. Settle what it is and whose it is

One mod does one thing: `stage`, `car`, `livery` or `sponsors`. A car with its own livery is a car.

Ask where the material comes from if you were not told. Do not go on with:

- models, tracks, textures or sounds taken out of another game or somebody else's mod, unless its maker agreed;
- a real company's name or logo without its permission. This covers car makers, sponsors and events. Offer invented names instead.

`rights` in `mod.json` is `own`, `permission` or `licensed`, and `sources` has one true line for each thing used. Never guess these. Use the author name the person gives you, not one found on their computer.

## 2. Make it

### Stage

```sh
rally-mod stage route.gpx "Forest Loop" --author "Name" --surface gravel --width 5.5
rally-mod stage --invent 7 "Forest Loop" --author "Name"
```

- `templates/stage/route.gpx` in this skill is a road to try it with, using `--plain`.
- The route is 0.5 to 30 km long and is driven in the order it is drawn. Any map or running app exports one. If you have only a description of a road, ask for a file: do not make up coordinates for a real road.
- A real route gets its real hills, houses, woods and lakes. This sends the route's coordinates to AWS Terrain Tiles and OpenStreetMap, so say so first if the route could be private, such as one from somebody's home. `--plain` asks nobody.
- `--woods` counts only where no real woods were found.
- It ends with a test drive. "Could not stay on the road" means corners too tight or a road too narrow: raise `--width` or smooth the route.
- Run the same command again to change it. What you edited in `mod.json` stays.
- There are no bridges, tunnels or snow. Where a road crosses itself at another height, one level cuts through the other.

### Car

`rally-mod new car "Morav Kestrel" --author "Name" --source "Model made by me in Blender"`, makes a plain car that already drives. Replace its `car.glb`, or change `make_car.py` and run it with Blender: it shows every name and size the game looks for. Then say in `sources` where the new model came from.

- One glTF 2.0 binary in metres, textures inside, no Draco.
- The nose points along +Z, which is −Y in Blender with the exporter's "+Y Up" on. Left is +X in both.
- `car.base` is whose engine, gears, weight and sound it uses. The game lines the body up by the middle of the wheels and puts the wheels where the base car has them, so match these or they sit wrong in the arches:

| `base` | Wheelbase | Track, hub to hub | Tyre radius | What it is |
| --- | --- | --- | --- | --- |
| `fabia` | 2.56 m | 1.56 m | 0.325 m | Rally2, 1.6 turbo, about 290 hp |
| `yaris` | 2.63 m | 1.60 m | 0.325 m | Rally1, the fastest |
| `focus` | 2.62 m | 1.55 m | 0.325 m | World Rally Car of 2001, 2.0 turbo |

- Name the wheels `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, each with its tyre and rim and nothing that must stay still. With none, the game's wheels are used.
- Materials: "glass" in the name makes a window, "brake" a brake light, and "livery" or "paint" lets others make liveries for the car.
- An empty called `driver_eye` places the inside camera. An object called `steering_wheel` turns round its local Y axis.
- Aim for under 250,000 triangles with all four wheels counted. The most is 800,000, and 4096 pixels for a texture.
- Render the car from the front quarter, 16:9, as `preview.jpg` and add `"preview": "preview.jpg"`.

### Livery

`rally-mod new livery "Midnight" --author "Name"`, then paint over its `livery.jpg`, which starts as the Skarvane's own sheet. Keep the layout and size. `livery.for` is `skarvane`, `yaris` or the id of a car mod. For a car mod, start from its own sheet.

### Sponsor boards

`rally-mod new sponsors "Local garages" --author "Name"`, then replace its two boards. They are 1296 × 360 pixels, and one is enough. They line the start of every stage but Karowa. `sponsors.event` may rename the event, in at most 24 letters.

## 3. Check it, then have it driven

`rally-mod check <folder>` must end with "Ready to share." Fix every ✗. Read each ! and say which ones you leave.

The check cannot see whether it looks right. Ask the person to open the game's **Mods** page, choose **Open a folder**, pick the folder and drive. For a car, ask about wheels in the arches, the direction it faces, and the glass.

## 4. Publish

Ask before you publish, and say which account and repository name you will use: it makes the files and that account public. Then, in the mod's folder:

```sh
git init -b main && git add -A && git commit -m "Forest Loop 1.0.0"
gh repo create forest-loop --public --source . --push
```

GitLab and Codeberg work too. Do not use Git LFS: the game cannot read it. No file may be over 95 MB.

From here anyone can play it by pasting the address on the Mods page. Registering is a separate choice.

## 5. Register

```sh
rally-mod register <folder or address>
```

It checks the published version and adds one small file with the repository's address to the register, `mods/<id>.json` in https://github.com/jsobolew/rally-mods. That is all a registration is. It uses the person's GitHub CLI and is public under their name, so ask first. Without `gh`, `--link` prints a link that opens GitHub with the file already written.

Registering says that they may share what is in the mod, that nothing in it comes from another game, and that it carries no real company's marks without permission. Tell them so when you ask. The rules: https://github.com/jsobolew/rally-mods/blob/main/RULES.md

A pull request for the person's own repository is picked up on a timer, checked and merged by itself; allow a quarter of an hour. After a fix it is checked again by itself, with no need to reopen it. If it stays open, the answer on it says what to fix or that somebody has to look. Do not say the mod is listed until it is.

## A new version

Change the files, raise `version` in `mod.json`, check and push. The register takes it in within about an hour, if it passes; until then, and if it does not, players keep the last good version. Never change `id` after registering. To take a mod off, delete its file from the register the same way.
