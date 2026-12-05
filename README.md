# Alana Viola: Portfolio

This is the code for my personal website, live at [alanaviola.com](https://alanaviola.com). The homepage shows a running track twisted into a Möbius band, slowly turning, with one runner on it. The menu opens my projects, my CV and my contact details. When you choose one, the camera flies down behind the runner.

![The homepage: a blue Möbius running track between the menu and my name](docs/homepage.png)

## How the track works

The track is a Möbius band: a formula turns "how far around the loop" and "how far across the track" into a 3D point, and the track turns half a twist on the way round. The band is cut into small four-sided tiles, which are painted from the farthest to the nearest so the near ones cover the far ones. A camera either circles the band from above or follows just behind the runner, and it flies smoothly between those two positions. Perspective projection turns each 3D point into a spot on the screen by dividing by its distance, so far parts look smaller. The runner always stands at right angles to the track surface, using the surface normal (the direction the surface faces), which is why it can run upside down on the underside of the band.

## Project structure

- `index.html`: the page itself: menu, panel, project cards and my name.
- `src/`: the website's JavaScript and styles. `panel.js` opens and closes the panel; `style.css` is the look.
- `src/track/`: the animated track: the band formula, the camera, the layout, the drawing and the runner.
- `analysis/`: Python scripts that explore my Strava runs, and the first chart.
- `docs/`: pictures for this README.
- `data/raw/`: my own Strava export. It stays on my computer and is not part of this repository.

## Run it locally

You need [Node.js](https://nodejs.org). Then, in this folder:

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## Projects

These are work in progress:

- **Strava analysis**: am I actually getting faster? My own runs, tested against weather, heart rate and the kind of run.
- **Run planner**: suggests my next run from the weather, my free time, last week's form and my goal.
- **Rocket launch map**: upcoming launches in your own time zone, where to watch them, and how likely they are to slip.

## How I built this

I am learning to code while building this site. I build it step by step with Claude Code as a coding assistant: I decide what each step should do, Claude Code helps write the code and explains it, and I check the result before saving it. I can explain every part of it.
