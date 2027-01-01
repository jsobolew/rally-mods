---
name: rally-mod
description: Make, check and publish content for RallySim (worldrallysim.com), a realistic rally simulator in the browser - a stage of a real or invented road, with real terrain, houses, woods and landmarks, a car from a .glb model, pacenotes (a co-driver's recorded calls), a livery, or sponsor boards. Use when someone wants to drive a road they know in a game, or to add a car, road, location, co-driver, pacenotes, livery or advertiser to RallySim, fix a mod that fails its check, or update or take off one they published.
---

# RallySim mods

A mod is a folder with `mod.json` and the files it names. It is only data: the game never runs anything from it. Publishing sends the folder to RallySim's own server, and the mod is in the game for everybody at once. It needs no account, no Git repository and nobody's approval.

The whole job is: settle whose it is, make it, check it, let the person drive it, ask, publish.

Every command below is `node <this skill's folder>/scripts/rally-mod.mjs …`, written `rally-mod`. It needs Node 20 or newer and nothing to install; `look` needs Node 22 and Chrome. `rally-mod --help` lists the options.

## 1. Settle what it is and whose it is

One mod does one thing: `stage`, `car`, `pacenotes`, `livery` or `sponsors`. A car with its own livery is a car.

Ask where the material comes from if you were not told. Do not go on with:

- models, tracks, textures or sounds taken out of another game or somebody else's mod, unless its maker agreed;
- a voice that imitates a real person, or a recording of somebody who has not agreed;
- a real company's name or logo without its permission. This covers car makers, sponsors and events. Offer invented names instead.

If the person may not share something in the mod, a real maker's car for example, set `"private": true` and leave `rights` out: it plays in their own browser and cannot be published. Otherwise `rights` in `mod.json` is `own`, `permission` or `licensed`, and `sources` has one true line for each thing used. Never guess these. Use the author name the person gives you, not one found on their computer.

`licence` says what others may do with the mod. It is `CC-BY-4.0` unless you add `--licence`: anybody may use and change it if they name the author. Tell the person, and use another if they want one; `--help` lists them.

## 2. Make it

### Stage

A stage people want to drive looks like a place, not like a line through a field. The command fetches the real place, and that is the start. The rest is your work: **look at the pictures, find the dullest stretch, make it better, look again.** Do not stop at the first build.

**1. Know the place.** Find out what somebody driving there would see: villages, landmarks, what grows, what the houses are built of. Without a route file, `rally-mod roads 48.87,16.65` finds the roads with the most bends near a place, writes each as a GPX file and prints the command that builds it; `--km`, `--near` and `--surface` narrow it down. For one certain road, and for which open services to ask for more, see [references/data.md](references/data.md). Never make up the coordinates of a real road.

**2. Build it.**

```sh
rally-mod stage route.gpx "Forest Loop" --author "Name" --surface gravel --width 5.5 --source "Route recorded by Name"
rally-mod stage --invent 7 --km 2 "Forest Loop" --author "Name"
```

- The route is a GPX, KML or GeoJSON file, 0.5 to 30 km long, driven in the order it is drawn. `templates/stage/route.gpx` in this skill is one to try, with `--plain`.
- It fetches lidar heights, a photograph from above, land cover, single trees and the map, and makes hills, houses, gardens, pavements, side roads, crops, woods, fences, lamps, signs, parked cars and spectators from them. It takes about half a minute. For this the coordinates of the road go to the public map services in [references/data.md](references/data.md). Say so first if the route could be private, such as one from somebody's home. `--plain` asks nobody, makes up the hills, woods and side roads, and looks plain.
- The look comes from the climate, the land cover and the colour of the ground in the photograph, anywhere on Earth: `northern` (green fields and woods, with the trees of the climate), `mediterranean` (umbrella pines, olives, scrub), `savanna` (high golden grass, flat-topped trees), `steppe` (open hills of tussock and stones, such as Iceland or Otago) or `desert` (bare earth, boulders, brush). The road and the earth take the place's own colour. The command says what it chose; `--look` chooses another.
- **The back roads are baked with the stage, always.** Every road and track on the map of the land around is in it, out to the edge, not only those that meet the rally road. They are drawn, not driven. An invented or `--plain` stage gets made-up ones. There is nothing to switch on. The command prints `side roads` and `side road km`: a real place usually has 4 to 7 km for each km of the stage, and far fewer in a wilderness. If it says there are none, look at the map before you believe it.
- If no map server answers it stops, because a stage without the map has no houses, side roads or fields. Wait some minutes and run it again: what has arrived is kept. Do not publish a stage made with `--without-map`.
- `--surface` and `--width` should be the real road's. A narrower road drives better than a wide one.
- `--invent` makes up a road, a different one for each number from 1 to 9999. Make a few with `--out`, compare them and keep one. For an invented road of a certain shape write the GPX yourself and add `--plain`. An invented place has nothing to fetch, so it needs the most of steps 3 to 5.

**3. Look.** `rally-mod look <folder>` photographs the stage in the game, from eight places along the road, into `pictures/`. It needs Chrome and Node 22 and uploads nothing. **Open every picture.** `--at 1.2,3.45` chooses places in kilometres, `--views road,left,right,over` the direction. Judge each as a player would:

- Is there something to remember in it, or only grass and road?
- Does it look like the real place? Compare with `aerial.jpg` and with photographs of it.
- Do side roads leave the rally road where they do on `aerial.jpg`, and run on into the land? `--views over` shows it best.
- Is anything wrong: floating, half buried, hidden in a tree, too big, facing the wrong way?
- Can one tell this kilometre from the last one?

The build also lists the stretches with hardly anything beside the road, and what the place is known by: each landmark's name, its kilometre, side and distance. Start with those.

**4. Make it better.** Write `scene.json` in the stage's folder and run `rally-mod stage <folder>`. It places props, fences, trees, bushes, signs, spectators and your own models, and takes things away: [references/scene.md](references/scene.md). `rally-mod things` lists over a hundred props. What works:

- The places where a side road meets the rally road. Nobody forgets a junction with a shrine, a signpost, a bus stop or a few spectators.
- Something every few hundred metres that belongs there: a shrine at a fork, a log stack in a wood, bales on a stubble field, a stork's nest in a village.
- Things in groups and rows, not one by one. An avenue of limes or a wall along a bend changes a whole stretch.
- Corners somebody will remember: spectators, a barrier, a farm close to the road.
- A crowd: `spectators` for a loose row, a few `ev_crowd_barrier` for a full one.
- One to three models of what the place is known for, its church, castle, dam or bridge, built to their real size. `rally-mod model` makes a `.glb` from described shapes, without Blender.

Try the road the other way round as well, or start it a little earlier: driving towards the church or the castle does more than any prop.

**5. Repeat** steps 3 and 4 until no picture is dull, twice at the least.

**6. Its picture in the menu** is what makes people choose it. `look` takes one by itself, a car on the road where there is the most to see, as `thumbnail.jpg`, and `publish` takes a new one if the stage was built again since. Open it. If another picture shows better what the stage is about, such as its castle, copy that to `preview.jpg`, 16:9, and set `"preview": "preview.jpg"` in `mod.json`: then it stays as it is.

Good to know:

- **Credits.** The game shows the stage's author, licence and `sources` to whoever drives it. The map licences require that, so every line must be true and complete: what, whose, licence, link. The command adds the lines for all it fetched; never remove them. Add one with `--source` for the route and for whatever else you used. Use nothing from Google Maps, Google Earth or another source that does not allow it.
- It ends with a test drive of the first 20 seconds. "Could not stay on the road" means corners too tight or a road too narrow: raise `--width` or smooth the route. Only somebody driving checks the rest.
- `rally-mod stage <folder>` keeps what you edited in `mod.json`. It also gives an older stage today's scenery and all its back roads, from the road inside it: raise `version` and publish it again. Stages made before January 2027 have only the side roads within 260 m of the rally road.
- Keep it under 60 MB. `look` prints what the heaviest picture costs: stay below 1,000 draws and 10 million triangles.
- There are no bridges, tunnels or snow. Where a road crosses itself at another height, one level cuts through the other.

### Car

`rally-mod new car "Morav Kestrel" --author "Name" --source "Model made by me in Blender"`, makes a plain car that already drives. Replace its `car.glb`, or change `make_car.py` and run it with Blender: it shows every name and size the game looks for. Then say in `sources` where the new model came from.

- One glTF 2.0 binary in metres, textures inside, no Draco.
- The nose points along +Z, which is −Y in Blender with the exporter's "+Y Up" on. Left is +X in both.
- `car.base` is whose engine, gears, weight and sound it uses. The game lines the body up by the middle of the wheels and puts the wheels where the base car has them, so match these or they sit wrong in the arches:

| `base` | Wheelbase | Track, hub to hub | Tyre radius | What it is |
| --- | --- | --- | --- | --- |
| `rally2` | 2.56 m | 1.56 m | 0.325 m | Rally2, 1.6 turbo, about 290 hp |
| `rally1` | 2.63 m | 1.60 m | 0.325 m | Rally1, the fastest |
| `wrc` | 2.62 m | 1.55 m | 0.325 m | World Rally Car of 2001, 2.0 turbo |

- Name the wheels `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, each with its tyre and rim and nothing that must stay still. With none, the game's wheels are used.
- Materials: "glass" in the name makes a window, "brake" a brake light, and "livery" or "paint" lets others make liveries for the car.
- An empty called `driver_eye` places the inside camera. An object called `steering_wheel` turns round its local Y axis.
- Aim for under 250,000 triangles with all four wheels counted. The most is 800,000, and 4096 pixels for a texture.
- Render the car from the front quarter, 16:9, as `preview.jpg` and add `"preview": "preview.jpg"`.

### Pacenotes

A co-driver: a recording of every call. The game works out from the road what to call and when, so there is nothing to write for a stage, and the same mod reads all of them. If the person wants other calls for one stage, say that this is not possible yet.

```sh
rally-mod pacenotes --words                       # 75 calls: the name of the recording, a tab, what is said in English
rally-mod pacenotes recordings "Calm Anna" --author "Name" --source "Spoken by <program and voice>, <licence>, <link>"
```

- Settle the voice first: who it sounds like, how it speaks, which language. For another language translate the calls the way its co-drivers say them, short, and show the person the list before you record it. The file names stay as they are.
- Make one file for each call: 16-bit WAV, all with the same rate, 24,000 samples a second is plenty. `hp_left.wav` is enough; `hp_left1.wav` and `hp_left2.wav` are two takes, read in turn. After a number the take needs a line: `100_1.wav`. `ffmpeg -i in.mp3 -ar 24000 -ac 1 -c:a pcm_s16le out.wav` turns anything into one.
- With a speech program, the terms of the program and of the voice must both allow sharing the result. Kokoro and Qwen3-TTS (Apache 2.0) run on the person's own computer; Piper's voices each have their own licence. The voices that come with macOS are for personal use only. Say each call alone, brisk and clear, under about a second.
- With the person's own voice, give them the list and have them record a file for each call, or one long recording that you cut at the pauses.
- All 20 corners are required. Another call without a recording is left out when the notes are read, and the check says which. `crash_oops1.wav`, or any other name after `crash_`, is said after a crash and may be left out.
- The command cuts the silence, evens the loudness and writes `voice.wav` and `words.json`. Run it again to change them.
- `--source` says whose voice it is or what made it. Add a 16:9 `preview.jpg` and `"preview": "preview.jpg"` if you can make one.
- To hear it, the person adds the folder on the **Mods** page and presses **Drive with this co-driver**. Later it is under Settings, Sound, Voice.

### Livery

`rally-mod new livery "Midnight" --author "Name"`, then paint over its `livery.jpg`, which starts as the Skarvane's own sheet. Keep the layout and size. `livery.for` is `skarvane` or the id of a car mod. The sheets of the game's own cars (`rally2`, `rally1`, `wrc`) are not handed out. For a car mod, start from its own sheet.

### Sponsor boards

`rally-mod new sponsors "Local garages" --author "Name"`, then replace its two boards. They are 1296 × 360 pixels, and one is enough. They line the start of every stage but Karowa. `sponsors.event` may rename the event, in at most 24 letters.

## 3. Check it, then have it driven

`rally-mod check <folder>` must end with "Ready to share." Fix every ✗. Read each ! and say which ones you leave.

The check cannot see whether it looks right. Ask the person to choose **Mods**, then **Open a folder** in the game's main menu, pick the folder and drive. For a car, ask about wheels in the arches, the direction it faces, and the glass. For pacenotes, ask whether every call is clear over the engine. If they would rather not, go on, and say that nobody has driven it.

## 4. Publish

Ask first, unless they have already told you to publish. Ask who should see it: everybody, or only people with its link. Either way tell them what it means. A public mod is in everybody's menu, with the author name in `mod.json`, and anybody can download its files under its licence. One that is not public is on no list, but whoever gets the link can play it and pass it on. Say that by publishing they confirm that:

- they may share everything in it;
- nothing in it comes from another game;
- it carries no real company's marks without permission.

The rules: https://github.com/jsobolew/rally-mods/blob/main/RULES.md. When they agree:

```sh
rally-mod publish <folder>                 # for everybody
rally-mod publish <folder> --not-public    # only for people with its link
```

It checks the mod, uploads it and has the server check it again. It worked only if it ends with "Published:" or "Uploaded:". The line after that says PUBLIC or NOT PUBLIC. Then tell the person:

- whether the mod is public or not, in those words, and its link;
- that they can change it: `rally-mod hide <id>` takes it off the list and `rally-mod show <id>` puts it back. In the game it is the tick under **Mods**, **Share**, once they have added the mod there with its key;
- its **key** is in `~/.rally-mods/keys.json`. Only that key can update the mod or take it off. There is no other proof that the mod is theirs and nobody can send it again, so they should keep a copy. Do not print the key, commit it or put it in the mod.

If it is refused:

| It says | Do this |
| --- | --- |
| The id is taken | Theirs, from another computer or from the game: ask for the key and add `--key <key>`. Otherwise choose another `id`. |
| Raise "version" | Raise `version` in `mod.json`. A version is published once. |
| The most is 60 MB | Make textures smaller, or the stage shorter. |
| 10 uploads in a day | Stop and go on tomorrow. Check and drive locally instead of publishing to try things. |
| This mod was taken off | We took it down after a complaint. Do not publish it again under another id. |
| The register is full, or cannot be reached | Keep the folder and try later. Until then others can play it from the folder, or from a public Git repository whose address they paste on the Mods page. |

## Update one, or take it off

Change the files or the texts in `mod.json`, such as `description`, raise `version` there, check, and run `rally-mod publish <folder>` again. It stays public or not public, as it was. Never change `id`: that would be a second mod.

`rally-mod remove <id>` takes it off and deletes its files from the server. Copies people already have keep working. Ask before you run it, unless they asked for it. The id stays theirs: keep the key, and `publish` puts the mod back, with any version.

`rally-mod list` shows what is in the game, and the mods whose key is on this computer, public or not.
