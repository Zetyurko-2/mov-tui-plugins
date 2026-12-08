# mov-tui-plugins

Categorized plugin repository for [`mov-tui`](https://github.com/Zetyurko/mov-tui), organized by media category:

- `plugins/movie/`
- `plugins/series/`
- `plugins/anime/`
- `plugins/drama/`
- `extractors/`

## Usage

Add this repository in `mov-tui`:

```bash
mov-tui repo add https://raw.githubusercontent.com/Zetyurko-2/mov-tui-plugins/main/repo.json
mov-tui repo update
```

## Adding a New Plugin

1. Place the `.js` plugin file into the appropriate category folder (following the `apiVersion: 1` contract).
2. Add an optional comment at the top of the file if you want a custom description:
   ```js
   // @description Short description of the provider
   ```
3. Run the generator to update `repo.json` and `sha256` hashes:
   ```bash
   python scripts/build_repo.py
   ```
4. Test the plugin before committing:
   ```bash
   mov-tui plugin test plugins/anime/anikage.js --home --search "naruto"
   ```

## Automated Manifest Updates

Pushing changes under `plugins/`, `extractors/`, `repo.config.json`, or `scripts/build_repo.py` to `main` triggers the `Build repo.json` GitHub Actions workflow to regenerate and commit `repo.json` automatically.
