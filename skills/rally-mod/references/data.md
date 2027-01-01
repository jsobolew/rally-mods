# Where the real place comes from

`rally-mod stage` fetches all of this by itself for the strip along the road, keeps it for a week, and writes the credits into `sources`:

| What | From | Where |
| --- | --- | --- |
| Heights, 0.5 to 10 m | The national surveys' lidar or best model | Poland, France, North Rhine-Westphalia, Switzerland, Czechia, Spain, Norway, the Netherlands, Flanders, Italy (10 m), the United States |
| Heights, about 30 m | Terrain Tiles on AWS | everywhere else, and in the distance |
| Photograph from above | The national surveys | Poland, France, Spain, Switzerland, the Netherlands, Belgium, Czechia, Slovakia, most of Germany, Tuscany, Helsinki, the United States |
| Satellite picture, 10 m | Sentinel-2 cloudless | everywhere else |
| Land cover, 10 m | ESA WorldCover | everywhere |
| Single trees and their heights | Meta and WRI canopy heights | everywhere |
| Climate, about 10 km: which look, which trees | Köppen-Geiger maps by Beck et al. | everywhere, in the skill itself |
| Every road and track on the stage's land | OpenStreetMap | everywhere, as well as people have drawn it |
| Houses and their storeys, walls, fences, fields, woods, water, lamps, bus stops, benches, crosses, towers, power lines, place names | OpenStreetMap | everywhere, as well as people have drawn it |

It prints what it found and what it did not. A service that is down is left out: run the command again later.

`aerial.jpg` in the folder is the photograph, north up. **Open it.** It shows what the map does not: orchards, yards, quarries, tracks, the colour of the ground, and where the woods really end.

## Get a road when nobody gave you a file

Never make up the coordinates of a real road. Take them from OpenStreetMap, and check the road with the person if more than one could be meant.

`rally-mod roads <latitude,longitude>` does it for a place: it joins the map's roads from junction to junction, keeps those with the most bends and writes `roads/road-1.gpx` and so on. `--surface gravel` leaves out sealed ones. Where it says "the map does not say", the surface is a guess: look at the photograph, or ask.

For one certain road, ask for it by its number or name:

```sh
curl -s https://overpass-api.de/api/interpreter -A stage-maker --data-urlencode 'data=[out:json];way["highway"]["ref"="SP29"](42.73,10.13,42.81,10.25);out tags geom;'
```

The box is south, west, north, east; `name` works as well as `ref`. Join the ways end to end in the order they are driven, half a kilometre to 30 km in all, and write them as a GPX track. `surface`, `width` and `tracktype` in the tags tell you `--surface` and `--width`. For an unpaved road ask for `["surface"~"gravel|compacted|unpaved|dirt"]`. Pass `--source "Route © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright"`.

## Look up more by hand

Use these to learn what stands there and how big it is, then build it with `scene.json` and models. Reading is always fine. Copying a picture or a model into the mod needs a licence that allows it, and a line in `sources`.

- **What is worth seeing:** `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=<lat>|<lon>&gsradius=5000&gslimit=50&format=json`, in the local language too. Wikidata has heights and years of towers, dams and churches.
- **Photographs with a place and a licence:** Wikimedia Commons, `https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gscoord=<lat>|<lon>&gsradius=2000&gsnamespace=6&gslimit=50&format=json`. Panoramax and Mapillary have pictures from the road itself.
- **One building or field:** Overpass, `[out:json];nwr(around:80,<lat>,<lon>);out tags geom;`. Look for `height`, `building:levels`, `building:colour`, `roof:shape`, `roof:colour`, `material`, `species`, `crop`.
- **Heights of buildings:** the Netherlands 3D BAG, Poland's and Germany's LoD2 models, Overture Maps. A surface model minus a terrain model gives the height of anything.
- **Free models and textures:** Poly Haven, ambientCG and Kenney are CC0. On Sketchfab filter for CC BY or CC0, read who made the model and from what, and leave those taken out of games.

Do not use Google Maps, Google Earth, Street View, Bing or Apple Maps for anything that goes into the stage: their terms forbid it. Ask no service more often than a person would, and send no names or addresses with a request.
