# amanjhunjhunwala.github.io

A Jekyll site, built by GitHub Pages from `master`. There is no other build step and no JavaScript dependency.

## Editing

- Introduction, email and social links: `_data/profile.yml`
- Jobs, patents, education and honours: `_data/cv.yml`
- Project write-ups on the home page: `_pages/index.html`
- Photo: `images/aman.jpg`. If you replace it, update `FACE` in `assets/js/focus.js` to where the face is
- A new post: add `_posts/YYYY-MM-DD-title.md` with a `title` in the front matter

## Demos

Each is one file in `assets/js`, and `util.js` holds the shared canvas loop and colours.

- `focus.js`: the opening photo, which sharpens where the pointer goes
- `maze.js`: the robot on the 404 page that learns its way around the digits
- `sonar.js`: occupancy mapping from ultrasonic echoes
- `road.js`: lane-change planner
- `room.js`: labelled point cloud
- `scientist.js`: genetic programming that rediscovers physical laws
- `star.js`: period finding for a pulsating star

## Running locally

    bundle install
    bundle exec jekyll serve

The Overpass fonts are used under the SIL Open Font License, in `assets/fonts/OFL.txt`.
