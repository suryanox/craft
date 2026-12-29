# craft

Building things, breaking them, and writing down what I learned.

## Run locally

```sh
yarn install
yarn dev
```

## Write a post

Add a Markdown file to `src/content/posts/` with `title`, `description` and `date`. Set `draft: true` to keep it off the site.

Images: put the file in `src/content/posts/images/` and write `![What it shows](./images/name.png)`.

Code: wrap it in triple backticks with the language name, such as `rust` or `python`.

## Deploy

Set Settings → Pages → Source to GitHub Actions, then push to `main`.
