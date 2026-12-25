<div align="center">
  <img src="https://github.com/user-attachments/assets/12754ced-aa32-4c01-94b2-8490f2876c57" width="150" alt="Quartz Logo" />
  <h3>Quartz</h3>
  <p>Quartz is open-core presentation software for 3D and interactive slides.</p>
  <div>
    <img src="https://img.shields.io/github/stars/StudioSonetto/Quartz?style=for-the-badge" alt="Stars" />
    <img src="https://img.shields.io/github/license/StudioSonetto/Quartz?style=for-the-badge" alt="License" />
  </div>
</div>

<br />

Quartz is a fast and modern slides editor for presentations that move, with features such as: timelines, states, node sync, live presenting in Discord, and real 3D scenes.

![3D Rendering](web/public/images/product-3d.png)
![Atelier](https://github.com/user-attachments/assets/dd3a378a-bf63-446f-844c-17bc443656f1)
![Landing](https://github.com/user-attachments/assets/d3caa9ea-4b18-4101-a749-67c95be8ec46)

## Current Features

- **Keyboard-first editor**: built to be driven from the keyboard
- **Animation**: states, a timeline with easing, and click or hover events
- **Linked nodes**: edit once, update on every slide
- **Present in Discord**: everyone in the voice channel follows your slides live
- **Media**: images, GIFs and video
- **3D scenes**: models and cameras inside your slides, plus shaders and particles with Pro

## Open core

The app is licensed with Apache-2.0, but the 3D module is not inside this repository. Quartz runs fully without it; 3D nodes simply don't render.

## Run it locally

You need [Bun](https://bun.sh) and a [Supabase](https://supabase.com) project.

1. Copy `.env.example` to `.env` and fill in your Supabase values.
2. In the Supabase SQL editor, run `create extension if not exists ltree with schema extensions;`.
3. Create the tables:

   ```bash
   cd web
   bun install
   bun run db:push
   ```

4. In the SQL editor, run [`web/server/db/setup.sql`](web/server/db/setup.sql). It adds the sign-up trigger, the storage buckets and the access rules.
5. Set the allowed file types and start the app:

   ```bash
   bun run storage:push
   bun run dev
   ```

> `web/server/db/storage-limit.sql` is for the hosted version only. Skip it, or your users get 10 MB each.

Built with Nuxt 4, Vue 3, Supabase, Drizzle and UnoCSS.

## Contributing

Contributions are welcome. Please read the [Code of Conduct](CODE_OF_CONDUCT.md) and [Contributing](CONTRIBUTING.md) guide first.
