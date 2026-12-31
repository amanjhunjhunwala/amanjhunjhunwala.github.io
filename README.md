# amanjhunjhunwala.github.io

A Jekyll site, built by GitHub Pages from `master`. There is no other build step and no JavaScript dependency.

## Editing

- Introduction, email and LinkedIn: `_data/profile.yml`
- Jobs, patents, education and honours: `_data/cv.yml`
- Project write-ups on the home page: `_pages/index.html`
- Photo: `images/aman.jpg`. The 3D effect also needs `aman-behind.jpg` (scenery with the person removed) and `aman-depth.webp` (outline, relief and hill depth in red, green and blue), so replace all three together
- A new post: add `_posts/YYYY-MM-DD-title.md` with a `title` in the front matter

## Demos

Each is one file in `assets/js`, and `stage.js` holds the shared canvas loop and colours.

- `depth.js`: the opening photo, whose viewpoint follows the pointer
- `maze.js`: the robot on the 404 page that learns its way around the digits
- `redesign.js`: one slide that rearranges itself into new designs
- `sonar.js`: occupancy mapping from ultrasonic echoes
- `road.js`: lane-change planner
- `room.js`: labelled point cloud
- `scientist.js`: genetic programming that rediscovers time dilation
- `star.js`: period finding for a pulsating star

## Running locally

    bundle install
    bundle exec jekyll serve

The Overpass fonts are used under the SIL Open Font License, in `assets/fonts/OFL.txt`.
