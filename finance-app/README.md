# finance-app

React + TypeScript + Vite finance dashboard comparing **IBM** with **Microsoft, Oracle, SAP and Salesforce**
(current day, last 7 days, last quarter). Part of the IBM Bob GitHub SDLC lab; see the repository root
`README.md` and `WORKSHOP-part1-BUILD.md` / `WORKSHOP-part2-GITHUB-AUTOMATION.md`.

> Status: **scaffold only**. Data layer and dashboards are not implemented yet.

## Requirements

- Node.js >= 22.12

## Scripts

| Command             | Purpose                                              |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | Start proxy (127.0.0.1:3001) and Vite (127.0.0.1:5173) |
| `npm run lint`      | ESLint                                               |
| `npm run typecheck` | `tsc -b` (app, node, server projects)                |
| `npm test`          | Vitest (single run)                                  |
| `npm run build`     | Type-check, then production build to `dist/`         |

## Layout

- `src/` – React app (components, hooks, services, views – added in later steps)
- `server/` – Node proxy for Yahoo Finance (`yahoo-finance2`) with fixture fallback
- `.env.example` – configuration template (copy to `.env`; never commit `.env`)
