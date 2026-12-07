# JandiKit

Turn your GitHub contribution calendar into a miniature 3D forest and export it as an image for your profile README.

JandiKit is a local browser studio built with Vue, Vite, TypeScript, and Three.js. It opens in **Forest** mode. Rotate or zoom the scene, then hover over a plant or tap a date to inspect the original date and contribution count.

![Forest rendered from high-activity sample data](docs/images/forest-influence/high-after-readme.png)

<sub>Example from an offline Forest comparison using sample data. The current studio may render it differently.</sub>

## Run locally

Use Node.js 20.19+ in the Node 20 line, or Node.js 22.12 or later, and a browser with WebGL support.

```bash
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). The studio uses a labelled sample calendar when no GitHub calendar is supplied. To force a sample in development, append `?sample=low`, `?sample=high`, or `?sample=zero`.

### Load your GitHub calendar

In the development studio, enter a **GitHub username**, **Start date**, and **End date** under **GitHub data**, then select **Load contributions**. Vite proxies the public contribution calendar request locally. This flow requires no GitHub token and depends on the public calendar GitHub exposes.

The production build reads a prepared calendar from `data/contributions.json`. To generate one, supply `GITHUB_TOKEN` to your local shell, then run:

```bash
npm run fetch:data -- --login <github-username>
```

The script writes `public/data/contributions.json`, which Git ignores. Vite copies it into the production output, so review the data before sharing or hosting that build. See [the data contract](docs/05-data-contract.md) for the calendar format.

## Design your forest

- **Absolute** is the default. It assigns fixed contribution bands of 0, 1–3, 4–9, 10–19, and 20+.
- **Adaptive** sets bands from the activity distribution in the loaded calendar. **Custom** lets you define your own cutoffs.
- Use the **Plant lineup** and palette to browse and select Kenney plant models. Adjust the color theme, flower tint, plant finish, soil color, lighting, spacing, canopy width, and ground cover.
- Switch to Points, Wireframe, Ocean, Carpet, or Image to visualize the same calendar in a different style.
- Use **Save design JSON** and **Load design JSON** to restore settings, camera, and export options. Keep the source calendar and any uploaded image separately for reproduction.

## Add the forest to your GitHub profile

1. Open **Export** and choose **README banner** at 1200×400, 1200×500, or 1200×600. For a transparent Forest image with dedicated framing, use **README PNG**.
2. Place the exported image at `images/jandikit-forest.png` in your GitHub profile repository, whose name matches your username.
3. Add this line to the profile repository's README:

```markdown
![My GitHub contribution calendar as a miniature forest](images/jandikit-forest.png)
```

Forest also offers an experimental **Download GIF** with full rotation or a left–right swing. See the [profile README snippet](examples/profile-readme.md) and the [PNG/GIF comparison notes](docs/product/core-rendering-policy.md#readme와-gif-검증).

## Development

```bash
npm run typecheck
npm test
npm run build
```

See the [rendering policy](docs/product/core-rendering-policy.md), the [expansion plan](docs/product/expansion-plan.md), and the [asset credits](THIRD_PARTY_ASSETS.md). JandiKit is in local development. Hosted profile lookup and automated image refresh are future work, and a project license is pending.
