# Page guide

What each page shows, why it's useful, and how to control it. Every picture comes from the running program with its two fictional demo stations.

[العربية](README-AR.md) · [Back to the project](../../README.md)

## On every page

- **Station menu** (top left) switches station.
- **Eye button** turns on privacy mode, which hides locations, names and aircraft before you share your screen.
- **Moon button** changes between light and dark; the **bell** opens Alerts.
- Analysis pages share one filter bar: **period**, **sector width**, **altitude** and **range method**. *Date, distance, comparison and reference* sets exact dates and a second station.

A blank area can mean no aircraft flew there, not only poor reception. Most pages print their sample size (n); treat small samples with care.

## Pages

[Fleet overview](#fleet) · [Live coverage](#live) · [Timeline](#timeline) · [Altitude & 3D](#altitude) · [Coverage map](#map) · [Geographic map · 3D](#atlas) · [Flight replay](#replay) · [Directional range](#direction) · [Detection matrix](#matrix) · [Signal quality](#signal) · [Gain analysis](#gain) · [Compare](#compare) · [Fleet comparison](#overlap) · [Experiment lab](#experiments) · [Terrain & antenna](#terrain) · [Markers](#markers) · [Alerts](#alerts) · [Diagnostics](#diagnostics) · [Reports](#reports) · [Report studio](#exports) · [Equipment](#equipment) · [Stations](#stations) · [Storage & endurance](#storage) · [Settings](#settings)

## Monitor

<a id="fleet"></a>

### Fleet overview

The state of every station at a glance: fresh feeds, aircraft in view, messages per second and open alerts, then one row per station, and the selected station's coverage and receiver readings.

![Fleet overview](images/fleet.png)

**Why it matters.** Start here each day. It shows quickly whether every receiver is alive and being saved, and which one needs attention.

**Controls**

- **Customize**: chooses which cards appear.
- **Station name**: selects that station for every page.
- **Manage**: opens Stations to add, pause or edit one.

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

Recorded positions on a 10 km grid around the station, with no geographic background, so it can be used without showing where the station is.

![Coverage map](images/map.png)

**Why it matters.** Compares stations cell by cell and shows where only one of them hears traffic.

**Controls**

- **Layer**: density, altitude, RSSI, unique cells, overlap, track handover, 3D altitude, reference gaps, direction or live aircraft.
- **Opacity, Zoom, Reset**: adjust the picture; drag to pan.
- **Station boxes**: show or hide each station.
- **PNG**: saves the picture.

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

**Why it matters.** Shows where tracks start, break and end, and separates a reception gap from a recording gap.

**Controls**

- **Play / pause and slider**: run or seek.
- **1× to 120×**: sets the speed.
- **ICAO / Callsign**: follows one aircraft.
- **Gap buttons**: jump to each recording gap.

## Analysis

<a id="direction"></a>

### Directional range

Typical (P50) and long-distance (P95) range for each direction, with the sample size behind each figure.

![Directional range](images/direction.png)

**Why it matters.** A steadier measure than the single farthest aircraft, which one lucky reception can inflate.

**Controls**

- **Sector**: 5° to 30° wide.
- **Range method**: each position, peak per aircraft or peak per pass.
- **Direction list**: opens one sector's details.

<a id="matrix"></a>

### Detection matrix

Direction against distance, with passes and samples in every cell. With a second station as reference it also gives a detection rate.

![Detection matrix](images/matrix.png)

**Why it matters.** Pinpoints the exact direction and distance where coverage is weak. One station alone can't tell missing reception from missing traffic.

**Controls**

- **Cell**: click for its sample and confidence interval.
- **Reference**: choose a second station under *Date, distance, comparison and reference*.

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

A simulator for antenna height and position: horizon, line of sight to an aircraft, and the first obstacle.

![Terrain & antenna](images/terrain.png)

**Why it matters.** Estimates what a taller mast might gain before you buy one. It's geometry, not a promise of range.

**Controls**

- **Height, aircraft, bearing, profile**: set the case; **+2 / +5 / +10 m** are shortcuts.
- **Candidate latitude / longitude**: test another site.
- **SRTM · HGT**: loads terrain files from your computer.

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

Outages, storage problems, sudden drops and weak sectors, with when each began and ended.

![Alerts](images/alerts.png)

**Why it matters.** Lets you learn of a dead receiver in minutes instead of finding a hole in the data weeks later.

**Controls**

- **Enable notifications**: browser notices while the page is open.
- **Rules & delivery**: turn each rule on or off, set sensitivity, delay and quiet hours.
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
