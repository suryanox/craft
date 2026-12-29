# craft

Building things, breaking them, and writing down what I learned.

## Run locally

```sh
yarn install
yarn dev
```

## Write a post

Add a Markdown file to `src/content/posts/` with `title`, `description` and `date`. Set `draft: true` to keep it off the site.

## Deploy

Set Settings → Pages → Source to GitHub Actions, then push to `main`.
