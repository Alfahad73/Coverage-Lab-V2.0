# Page guide

What each page shows, why it's useful, and how to control it. Every picture comes from the running program with its two fictional demo stations.

[Back to the project](../../README.md)

## On every page

- **Station menu** (top left) switches station.
- **Eye button** turns on privacy mode, which hides locations, names and aircraft before you share your screen.
- **Moon button** changes between light and dark; the **bell** opens Alerts.
- Analysis pages share one option bar: **period**, **altitude**, **layer** or **directions**, and a button for each other station. **Latest** reads the newest data, **Export** saves the page, and **More options** holds exact dates, distance, range method, the previous period and a reference station.
- **Show on a real map**, on Coverage map and Flight replay, loads a street or satellite map only when pressed.

A blank area can mean no aircraft flew there, not only poor reception. Most pages print their sample size (n); treat small samples with care.

## Pages

[Fleet overview](#fleet) · [Live coverage](#live) · [Timeline](#timeline) · [Altitude & 3D](#altitude) · [Coverage map](#map) · [Geographic map · 3D](#atlas) · [Flight replay](#replay) · [Directional range](#direction) · [Detection matrix](#matrix) · [Signal quality](#signal) · [Gain analysis](#gain) · [Compare](#compare) · [Fleet comparison](#overlap) · [Experiment lab](#experiments) · [Terrain & antenna](#terrain) · [Markers](#markers) · [Alerts](#alerts) · [Diagnostics](#diagnostics) · [Reports](#reports) · [Report studio](#exports) · [Equipment](#equipment) · [Stations](#stations) · [Storage & endurance](#storage) · [Settings](#settings)

## Monitor

<a id="fleet"></a>

### Fleet overview

One sentence says whether anything needs you. Each station then has its own verdict, compared with what is usual for that station at this hour, followed by what happened since your last visit.

![Fleet overview](images/fleet.png)

**Why it matters.** Start here each day. It shows quickly whether every receiver is alive and being saved, and which one needs attention.

**Controls**

- **Check this direction**: appears when one direction is weaker, and opens it. **Compare with yesterday** puts the day before beside it.
- **Ignore until tomorrow**: puts that warning aside in this browser.
- **Live coverage / Today's report**: open those pages for that station.
- **All readings**: every number in cards you can choose, and a row for each station.

The comparison starts after three days of recording. Until then the page says so.

**Dark theme**: the moon button at the top, on every page.

![Dark theme](images/fleet-dark.png)

<a id="live"></a>

### Live coverage

What the receiver hears now: coverage by bearing, the farthest position in each direction, signal and noise, and the aircraft in view.

![Live coverage](images/live.png)

**Why it matters.** The quickest check after touching an antenna or cable: a weak direction shows up within minutes.

**Controls**

- **10 / 30 / 60 min**: sets the window.
- **Color by**: positions, signal, position rate, messages or lowest altitude.
- **Altitude**: limits the plot to one band.
- **Sector row**: shows only that direction's aircraft; **Expand** enlarges the plot.
- **Search**: finds an aircraft by callsign or ICAO address.

<a id="timeline"></a>

### Timeline

The same coverage for any past period, with positions over time, aircraft count, gain, signal and noise.

![Timeline](images/timeline.png)

**Why it matters.** Tells you when something changed, and whether the record for that period is complete.

**Controls**

- **10 min to 7 d**: sets the length of the window.
- **Slider and arrows**: move through history; **Latest** returns to now.
- **Saved blocks**: counts the 10-minute blocks recorded out of those expected.

<a id="altitude"></a>

### Altitude & 3D

The lowest altitude heard at each distance, as a 2D profile or a 3D shape around the station.

![Altitude & 3D](images/altitude.png)

**Why it matters.** A floor that rises close to the station in one direction suggests something blocks the view there. Little traffic can look the same, so compare longer periods.

**Controls**

- **2D / 3D**: switches the view.
- **Direction**: shows one of eight directions or all.
- **Period and slider**: choose the window.

<a id="map"></a>

### Coverage map

Recorded positions on a 10 km grid around the station. It opens as a plain drawing, which does not show where the station is, and can be laid over a real map.

![Coverage map](images/map.png)

The same cells over satellite imagery:

![Coverage on a real map](images/map-real.png)

**Why it matters.** Compares stations cell by cell and shows where only one of them hears traffic.

**Controls**

- **Layer**: density, altitude, signal, only this station, shared cells, track handover, raised altitude, against the reference, range by direction or live aircraft.
- **Click a cell**: shows its positions, lowest altitude and average signal.
- **Show on a real map**: needs internet; **Satellite** switches the background and **Turn off map** releases it.
- **Station buttons**: show or hide each station.
- **Drag, wheel, + and −**: move and zoom. **PNG** saves the drawing.

<a id="atlas"></a>

### Geographic map · 3D

The station in its real surroundings: terrain, satellite imagery, roads and buildings, with reception layers, aircraft and line of sight on top.

![Geographic map · 3D](images/atlas.png)

**Why it matters.** Shows what stands between the antenna and the sky, and what raising it might change. Many buildings have no recorded height and are drawn at an assumed one, so check on site before deciding.

**Controls**

- **Start 3D map / Turn off map**: nothing loads until started. Turning it off, or hiding the tab for a minute, releases the map.
- **Scene buttons**: street, satellite, hybrid, topographic, 3D terrain, 3D buildings, coverage and Cesium 3D.
- **Mouse**: drag to move, wheel to zoom, right-drag or Ctrl-drag to turn and tilt; click a building or point for its details.
- **Layers & lighting**: imagery, buildings, roads, place names, height colours, contours, relief and building shadows, radio paths, sun position, rotation, tilt and opacity. **Day / Sunset / Night** sets the light.
- **Around antenna, 500 m to 10 km**: frames the area around the antenna and lists the highest obstacles.
- **Reception layers & period**: heatmap, altitude, RSSI, exclusive and shared cells, reference detection, handover and station colours, for the chosen period and altitude.
- **Live aircraft**: on in every scene until you turn it off. Each plane points along its track, at its reported altitude in 3D and coloured by it. Grey means the altitude is unknown, a round dot that the direction is.
  ![Live aircraft](images/atlas-aircraft.png)
- **Show all aircraft / Back to station**: close to the antenna most aircraft are outside the view. The line under the map counts them, and the button widens the view to fit them all.
- **Tracks · last 15 min**: recorded paths, under Reception layers & period.
- **Sight line**: checks the view to an aircraft and compares it with a raised antenna. Enter the antenna height first. It uses terrain only, not buildings.
- **High detail (Esri)**: sharper imagery with your own ArcGIS key, kept in this browser.
- **Quality**: lower it on an older computer.

**The eight scenes**

| | |
|---|---|
| Street<br>![Street](images/atlas-street.png) | Satellite<br>![Satellite](images/atlas-satellite.png) |
| Hybrid<br>![Hybrid](images/atlas-hybrid.png) | Topographic<br>![Topographic](images/atlas-topo.png) |
| 3D terrain<br>![3D terrain](images/atlas-terrain.png) | 3D buildings<br>![3D buildings](images/atlas-buildings.png) |
| Coverage<br>![Coverage](images/atlas-coverage.png) | Cesium 3D<br>![Cesium 3D](images/atlas-globe.png) |

**Before starting**: the page loads nothing until you press the button.

![Start screen](images/atlas-start.png)

**Sight line**: the result for one direction, with the terrain profile under the map.

![Sight line](images/atlas-sightline.png)

<a id="replay"></a>

### Flight replay

Recorded flights played back over the chosen period, for one or more stations.

![Flight replay](images/replay.png)

The same moment on a real map:

![Flight replay on a real map](images/replay-real.png)

**Why it matters.** Shows where tracks start, break and end, and separates a reception gap from a recording gap.

**Controls**

- **Play / pause and timeline**: run or jump to a moment. Bar height is the number of aircraft, and an empty stretch is a recording gap.
- **Speed**: how fast time runs.
- **Find a flight**: by callsign or ICAO address. **Click an aircraft** for its details and to follow it.
- **Previous gap / Next gap**: jump to each recording gap.
- **Show on a real map**: the same replay over streets or satellite imagery.

## Analysis

<a id="direction"></a>

### Directional range

Typical (P50) and long-distance (P95) range for each direction, with the sample size behind each figure.

![Directional range](images/direction.png)

**Why it matters.** A steadier measure than the single farthest aircraft, which one lucky reception can inflate.

**Controls**

- **Directions**: how many sectors to split the circle into.
- **Range method**, in More options: each position, peak per aircraft or peak per pass.
- **Direction list**: opens one sector's details.

<a id="matrix"></a>

### Detection matrix

Direction against distance as a heatmap of passes, with the direction of shortest range named above it. With a second station as reference it shows the share of passes detected.

![Detection matrix](images/matrix.png)

**Why it matters.** Pinpoints the exact direction and distance where coverage is weak. One station alone can't tell missing reception from missing traffic.

**Controls**

- **Cell**: click for its sample, then **Show on the map** or **Check the terrain here**.
- **Independent reference**: choose a second station under **More options**.

<a id="signal"></a>

### Signal quality

Message rate, strong-signal share, noise floor, approximate SNR, and how signal strength is distributed and varies by hour.

![Signal quality](images/signal.png)

**Why it matters.** Helps tell interference from overload: a rising noise floor points to interference, many strong signals to too much gain.

**Controls**

- **Shared filters**: period, altitude and distance apply; receiver-wide figures ignore altitude and distance.

<a id="gain"></a>

### Gain analysis

The gain values the receiver actually reported in the last seven days, compared under similar traffic.

![Gain analysis](images/gain.png)

**Why it matters.** Suggests a gain worth trying only when the evidence is consistent, and otherwise says there's no clear winner. It never changes the receiver.

**Controls**

- **Gain evidence**: shows which checks passed.
- **Markers**: opens the log of gain changes.

<a id="compare"></a>

### Compare

Before and after a change, in six matching periods per direction, or two stations side by side.

![Compare](images/compare.png)

**Why it matters.** Answers whether the new antenna, cable or gain really helped, and says *inconclusive* when the data doesn't show it.

**Controls**

- **Before & after / Two stations**: chooses the kind of comparison.
- **Change**: picks the saved marker to test.
- **2 days / Week earlier**: sets the baseline day.
- **Direction row**: opens its six periods.

<a id="overlap"></a>

### Fleet comparison

Aircraft seen by every station, by only one, and the extra time each adds.

![Fleet comparison](images/overlap.png)

**Why it matters.** Shows what each station contributes, and whether two are largely duplicating each other.

**Controls**

- **Side by side**: draws the stations next to each other.
- **Layer**: as on Coverage map.

<a id="experiments"></a>

### Experiment lab

Planned A/B tests, such as an old and a new antenna, each with its dates, setups, notes and a photo.

![Experiment lab](images/experiments.png)

**Why it matters.** Keeps one change per test and records it at the right time, which makes the later comparison meaningful.

**Controls**

- **Change, Start, End**: describe the test.
- **B · comparison**: the same station's previous period or another station.
- **Independent reference**: an extra station that stayed unchanged.

<a id="terrain"></a>

### Terrain & antenna

How far the ground lets the antenna see in every direction, what blocks each one, and what raising the antenna would add.

![Terrain & antenna](images/terrain.png)

**Why it matters.** Estimates what a taller mast might gain before you buy one. It's geometry, not a promise of range.

**Controls**

- **Read the terrain**: loads ground heights around the station. Nothing loads before that.
- **Raise antenna**: compares now with 2, 5 or 10 m higher.
- **Aircraft altitude**: low aircraft disappear behind hills first.
- **Click a direction**: shows the ground along it and the rise that sets the limit. **Show on the 3D map** opens the surroundings.
- **Try another place or your own terrain files**: tests another site, or works without internet from SRTM HGT files.

<a id="markers"></a>

### Markers

A log of changes: yours, and the gain steps the recorder noticed.

![Markers](images/markers.png)

**Why it matters.** Every comparison depends on knowing when something changed, so add a marker each time you touch the station.

**Controls**

- **Add marker**: time, type and note.
- **All / Manual / Automatic**: filters the list.
- **Compare**: analyses before and after that marker.
- **CSV / JSON**: exports the log.

<a id="alerts"></a>

### Alerts

What needs you now comes first. Alerts that have ended follow, with repeats of the same thing on one line, a short explanation and when they happened.

![Alerts](images/alerts.png)

**Why it matters.** Lets you learn of a dead receiver in minutes instead of finding a hole in the data weeks later.

**Controls**

- **Look into it**: opens the page that helps with that alert.
- **Mute until tomorrow / Not a problem**: puts an alert aside in this browser.
- **Stop alerting me for this**: turns that kind off for the station.
- **Notifications**: browser notices while the page is open.
- **Quiet / Balanced / Sensitive**: one choice for how easily a station alerts. The line below it opens every kind, quiet hours, channels and reports.
- **Test locally**: checks a channel's message format without sending anything.
- **Windows, Discord, Telegram, Email**: stay off until configured on the recorder's computer.

<a id="diagnostics"></a>

### Diagnostics

Current symptoms with possible causes and the next check to make.

![Diagnostics](images/diagnostics.png)

**Why it matters.** Gives you somewhere to start when something looks wrong, and keeps what was observed apart from what is only a guess.

**Controls**

- **Experiment lab / Compare**: test a suggested cause.

<a id="reports"></a>

### Reports

Automatic daily and weekly summaries: positions, messages, farthest range, each direction and recording quality.

![Reports](images/reports.png)

**Why it matters.** A steady record for following a station over months.

**Controls**

- **Daily / Weekly and date**: choose the report.
- **CSV, Print / PDF**: save a copy.

## System

<a id="exports"></a>

### Report studio

Build a report from any analysis section, preview it, and keep scheduled HTML and PDF files.

![Report studio](images/exports.png)

**Why it matters.** For sharing results with others without giving them access to the recorder.

**Controls**

- **Section and filters**: choose the contents.
- **Privacy**: hides station details before sharing.
- **Preview & export**: CSV, JSON, HTML or PDF.
- **Save last closed period**: creates a report file now.

<a id="equipment"></a>

### Equipment

The station's device, antenna, height, cable and gain mode, and its service history.

![Equipment](images/equipment.png)

**Why it matters.** Months later, it tells you which hardware produced which results.

**Controls**

- **Save profile**: stores the record on this computer only.
- **Log maintenance**: adds work with notes and a photo, and a marker on the timeline.

<a id="stations"></a>

### Stations

Every receiver connected to this recorder, with its source, format, storage and transfer rate.

![Stations](images/stations.png)

**Why it matters.** Where you add your own stations, as many as you like.

**Controls**

- **Add station**: type a name and address, then **Test and add**.
- **Pause**: stops recording without losing history.
- **Archive**: stops a station and keeps its data.
- **Remove demo stations**: deletes the two fictional stations and their data.

**The add form**

![Adding a station](images/stations-add.png)

<a id="storage"></a>

### Storage & endurance

Disk space, database growth, memory and processor use over time.

![Storage & endurance](images/storage.png)

**Why it matters.** Warns you well before the disk fills, and shows whether the recorder stays light over weeks.

**Controls**

- **7 / 30 days**: sets the window.

<a id="settings"></a>

### Settings

Language, theme, distance unit, aircraft privacy and owner sign-in.

![Settings](images/settings.png)

**Why it matters.** Most choices are saved in this browser, so each person can have their own.

**Controls**

- **Language, Appearance, Distance**: apply at once.
- **Hide individual aircraft**: removes the aircraft list and dots.
- **Require sign-in**: protects the page with an owner password.
