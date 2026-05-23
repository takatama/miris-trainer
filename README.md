# MirIS Trainer

MirIS Trainer is a static learning app for Rubik's Cube beginners. The first version focuses on helping learners connect cube notation with physical layer movement, starting with the daisy, moving into the white cross, and practicing right-hand and left-hand inverse sexy moves.

The app is intentionally not a solver. Its first goal is to help a learner say, "This layer moves this way," while holding a real cube.

## Audience

- People who are new to the Rubik's Cube
- Learners who are not comfortable with U / R / L notation yet
- Teachers helping children or adult beginners
- People who want to practice slowly with a real cube in hand

## Learning Stages

1. Daisy: learn why centers matter and how to collect white edges around the yellow center.
2. Inverse Sexy Practice: practice right-hand `U R U' R'` and left-hand `U' L' U L`, including the 6-repeat mode that returns the cube to its starting state.
3. White Cross And White Face Entry: connect the daisy and inverse sexy practice to the first white face ideas.

## File Structure

```text
/
  index.html
  README.md
  ja/
    index.html
  en/
    index.html
  src/
    styles.css
    app.js
    lessons.js
    animation-adapter.js
    cube-animation.js
    animation-demo.html
  assets/
    icons/
```

## Local Preview

Install dependencies once:

```bash
npm install
```

Start the local static dev server:

```bash
npm run dev
```

Then open the URL shown in the terminal. The main app paths are:

- Japanese app: `/ja/`
- English placeholder: `/en/`

You can also open `index.html` directly in a browser. The root page forwards to the Japanese app at `ja/index.html`.

If you do not want to use npm, any small static server also works. For example, if Python is installed:

```bash
python -m http.server 8080
```

Then open:

- Japanese app: `http://localhost:8080/ja/`
- English placeholder: `http://localhost:8080/en/`

Commit messages, pull request titles, and pull request descriptions for this project should be written in English.

## Cloudflare Pages

1. Push this repository to GitHub.
2. In Cloudflare Pages, create a new project connected to the GitHub repository.
3. Use these build settings:
   - Framework preset: None
   - Build command: leave empty
   - Build output directory: `/`
4. Deploy the project.

Cloudflare Pages does not need to run `npm run dev`. That script is only for local preview.

The app URLs are:

- `/ja/` for the Japanese app
- `/en/` for the English placeholder
- `/` redirects to `/ja/`

## Existing Animation Code

The original prototype is kept at `src/animation-demo.html` as a reference.

The app integration lives in:

- `src/cube-animation.js`: the adapted cube renderer and playback engine
- `src/animation-adapter.js`: the app-facing wrapper used by `src/app.js`

The integration keeps the original animation responsibilities intact: 3D-style cube rendering, layer highlighting, grayed-out inactive layers, triangular direction indicators, and right/left inverse sexy sequences.

## Future Plans

- Cover all MirIS method steps
- Add manual six-face cube input
- Add camera recognition
- Guide the learner from the current cube state
