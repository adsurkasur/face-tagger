# Semantic Versioning & Release Policy

**Face Tagger Gallery** strictly follows **[Semantic Versioning 2.0.0](https://semver.org/)**.

---

## Version Format: `MAJOR.MINOR.PATCH`

Given a version number `X.Y.Z`:

- **MAJOR (`X`)** — Incompatible database schema breaks without migration, breaking HTTP API removals, or incompatible Python version floor bumps.
- **MINOR (`Y`)** — Backwards-compatible new features (e.g., Soft/Hard Album Management, Trash/Recycle Bin, new clustering algorithms, UI views).
- **PATCH (`Z`)** — Backwards-compatible bug fixes, performance improvements, security patches, and documentation updates.

Pre-release identifiers (when needed) follow `-alpha.N`, `-beta.N`, `-rc.N` (e.g., `1.1.0-beta.1`).

---

## Commit Convention (Conventional Commits -> SemVer)

| Commit Type | SemVer Bump | Example |
|---|---|---|
| `feat:` | `MINOR` | `feat(albums): add virtual soft albums and smart person rules` |
| `fix:` / `perf:` | `PATCH` | `fix(media): rotate portrait video posters by orientation metadata` |
| `feat!:` / `BREAKING CHANGE:` | `MAJOR` | `feat!: drop Python 3.9 and require SQLite FTS5` |
| `docs:` / `chore:` / `style:` | *None* (included in next release) | `docs: add cross-platform Linux and macOS guide` |

---

## Single-Source Version Sync Checklist

Every tagged release (`vX.Y.Z`) must keep the version string synchronized across:

1. `VERSION` (plain `X.Y.Z` read at runtime by `src/__init__.py` and `/api/system`)
2. `pyproject.toml` (`version = "X.Y.Z"`)
3. `frontend/package.json` (`"version": "X.Y.Z"`)
4. `README.md` version badge
5. `CHANGELOG.md` release heading (`## [X.Y.Z] - YYYY-MM-DD`)
6. Git annotated tag (`git tag -a vX.Y.Z -m "Release vX.Y.Z"` and `git push origin vX.Y.Z`)
