# Video link: every place it goes

Once the film is on YouTube, put the same link in each place below. First check it opens in a private window while logged out.

| # | File or field | Find | Replace with |
|---|---|---|---|
| 1 | Superteam Earn form, "Demo video" field | (empty field) | the YouTube link only |
| 2 | `docs/SUBMISSION_FORM.md`, "Demo video" | the `{TODO video link} (see ...)` line | the YouTube link |
| 3 | `README.md`, link line near the top | `**[Watch the demo](<!-- TODO VIDEO_URL -->)**` | `**[Watch the demo]({VIDEO_URL})**` |
| 4 | `video/publish/X_THREAD.md`, post 1 | `{VIDEO_URL}` | the YouTube link |
| 5 | `docs/X_POSTS.md`, launch thread 1/5 | `Demo: {TODO video link}` | `Demo: ` + the YouTube link |
| 6 | `docs/X_POSTS.md`, standalone post 2 | `{TODO video link}` | the YouTube link |
| 7 | `docs/SUBMISSION_CHECKLIST.md`, form fields | `showing the wallet flow: {TODO}` | the YouTube link, then tick the box |

Optional: `site/index.html` has no video link today. To add one, put `<a href="{VIDEO_URL}">Watch the demo</a>` in the `<p class="small">` line under the download button.

After the swap, this search should only find this file and the instruction line at the top of `X_THREAD.md`:

```
grep -rn -E "TODO VIDEO_URL|TODO video link|\{VIDEO_URL\}|wallet flow: \{TODO\}" README.md docs video/publish
```
