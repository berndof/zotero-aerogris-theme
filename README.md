# zotero-aerogris-theme

Token-First **AeroGris Sol** (`#874864` / `#c484a1` plum-burgundy on Oxygen Studio Glass slate `#13171d`–`#232a35`) theme for **Zotero 11** (Gecko 153 ESR), matching `aerogris-theme`, `firefox-aerogris-theme`, and `ytmusic-aerogris-theme`.

## Source of Truth
`scripts/tokens_sync.py` reads `~/workspace/aerogris-theme/presets/{aerogris,aerogris-sol}.toml` (with an embedded v2.0.0 fallback snapshot) and combines them with `presets/zotero.toml`.

## Commands
```bash
make build   # generate dist/{tokens.generated,userChrome,userContent}.css
make check   # verify balanced braces, zero -moz-bool-pref, zero /home leaks, defined tokens
make apply   # install into active Zotero profile (~/.config/zotero/zotero/*/chrome) + user.js block
make status  # check installation state
make revert  # remove installed CSS and managed user.js block
```

Restart Zotero after `make apply` to reload `userChrome.css`.
