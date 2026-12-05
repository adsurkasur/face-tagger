# Contributing to Face Tagger Gallery

Thank you for your interest in improving **Face Tagger Gallery**!

## Development Setup

1. Follow the platform setup in [README.md](README.md) (`./setup.sh` on macOS/Linux or `.\setup.ps1` on Windows).
2. Run the frontend dev server with hot reload against the FastAPI backend:
   ```bash
   # Terminal 1: FastAPI backend on :8765
   python -m src.app

   # Terminal 2: Vite dev server on :5173 (proxies /api and /thumbs to :8765)
   cd frontend
   npm run dev
   ```
3. Before opening a pull request, ensure:
   - `cd frontend && npm run build` passes cleanly with zero TypeScript (`tsc -b`) errors.
   - Any changes affecting user-facing behavior maintain strict **read-only integrity** on source media files unless explicitly gated and documented.
   - Commit messages follow [Conventional Commits](docs/SEMVER.md#commit-convention-conventional-commits---semver).

## Privacy & Ethics Standards

- Never introduce external telemetry, remote model uploads, or non-local API calls for user photos or face embeddings.
- If a contribution relies significantly on generative AI tooling, briefly note it in the pull request description and ensure all generated code has been locally tested and reviewed.
