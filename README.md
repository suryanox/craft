# craft

My personal writings: thoughts, notes and learnings from experiments.

Read them at [suryanox.github.io/craft](https://suryanox.github.io/craft/).

## Run locally

```sh
yarn install
yarn dev
```

## Write a post

Add a Markdown file to `src/content/posts/` with `title`, `description` and `date`. Set `draft: true` to keep it off the site.

Images and GIFs: put them in `public/media/` and use `/craft/media/name.gif`.

Code: wrap it in triple backticks with the language name.

## Publish

Push to `main`. CI type-checks, builds and deploys to GitHub Pages.
