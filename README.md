# Project Manager for Obsidian

A plugin for managing 3D printing projects directly inside [Obsidian](https://obsidian.md). Track parts, filament budgets, print schedules, and design iterations — all integrated with [Spoolman](https://github.com/donkie/spoolman) and the [Kanban](https://github.com/mgmeyers/obsidian-kanban) plugin.

![Obsidian](https://img.shields.io/badge/Obsidian-%23483699.svg?style=flat&logo=obsidian&logoColor=white)
![License](https://img.shields.io/github/license/itCarl/obsidian-project-manager)

---

## Features

### Parts List (`pm-parts`)

Define your project parts in a code block and get a live dashboard with:

- Print progress tracking (synced from Kanban board)
- Per-part weight and filament assignment
- Spool chips with color indicators and hover details
- Design iteration tracking with version counter (`v1`, `v2`, `v3`...)
- One-click Kanban integration

````markdown
```pm-parts
block: parts-list
- name: Base Plate
    count: 2
    weight: 45.5
    spool: 12
    time: 2h30m
- name: Bracket
    count: 4
    weight: 12
    spool: 12
    time: 45m
```
````

### Filament Summary (`pm-filament-summary`)

Aggregates filament usage across all parts, grouped by spool:

- Remaining filament vs. required amount
- Cost estimation per spool
- Visual progress bars with verdict (enough / not enough)

````markdown
```pm-filament-summary
```
````

### Print Schedule (`pm-time-summary`)

Plans your prints into days based on a configurable work window:

- Automatic scheduling with multiple strategies (largest-first, smallest-first, in-order)
- Pre-print (setup) and post-print (cooldown) overhead
- Overflow detection for prints exceeding daily capacity
- "Today" section showing remaining capacity

````markdown
```pm-time-summary
```
````

### Print History (`pm-print-history`)

Chronological timeline of completed prints, extracted from your Kanban board:

- Grouped by date with relative labels (Today, Yesterday, 3 days ago)
- Color-coded dots for normal prints vs. design iterations

````markdown
```pm-print-history
```
````

### Inline Spool References

Type `spool:42` anywhere in your notes to render an interactive spool chip showing the filament color, name, and material. Hover for full details (remaining weight, price/g, temperatures, vendor, location).

### Design Iterations

Track design changes per part directly from the parts table:

- Click the **🔼** button to log a new design iteration
- Automatically creates a sub-task on the Kanban card (`🔼 v2 Print 1`)
- Version counter and iteration badge update in the parts table
- Iteration sub-tasks don't count toward print progress

### Kanban Integration

Works with the [Obsidian Kanban](https://github.com/mgmeyers/obsidian-kanban) plugin. The plugin looks for a file ending in `Dashboard` or `Kanban` with `kanban-plugin: board` in its frontmatter.

- **Add to queue**: Click `+` in the parts table to create a Kanban card with sub-tasks
- **Progress sync**: Checked sub-tasks on the board update the parts table progress
- **Done column**: Cards moved to the done column count all prints as completed
- **Print dates**: Mark sub-tasks with `✅ YYYY-MM-DD` to track completion dates

### Commands

| Command | Description |
|---------|-------------|
| **Clear API cache** | Manually invalidate cached Spoolman responses |
| **Export parts list as CSV** | Export all parts from `pm-parts` blocks to a CSV file |
| **Add to print queue** | Open a modal to add items to the Kanban board |

---

## Requirements

- [Spoolman](https://github.com/donkie/spoolman) instance running on your network
- [Obsidian Kanban](https://github.com/mgmeyers/obsidian-kanban) plugin (optional, for progress tracking and print queue)

## Installation

### From Community Plugins

1. Open Obsidian Settings
2. Go to **Community plugins** and click **Browse**
3. Search for **Project Manager**
4. Click **Install**, then **Enable**

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/itCarl/obsidian-project-manager/releases)
2. Create a folder `obsidian-project-manager` inside your vault's `.obsidian/plugins/` directory
3. Copy the downloaded files into that folder
4. Reload Obsidian and enable the plugin in Settings > Community plugins

## Configuration

Open Settings > Project Manager to configure:

| Setting | Default | Description |
|---------|---------|-------------|
| Spoolman URL | `http://192.168.178.250:7912` | Base URL of your Spoolman instance |
| Cache TTL | `60s` | How long API responses are cached (10–300s) |
| Default density | `1.24 g/cm³` | Fallback filament density (PLA) |
| Default diameter | `1.75 mm` | Fallback filament diameter |
| Currency | `€` | Symbol for cost display |
| Schedule strategy | `largest-first` | Print order optimization |
| Detailed scheduling | `off` | Toggle 24h timeline vs. proportional bars |
| Print window | `6:00–22:00` | Daily printing hours |
| Pre-print time | `15 min` | Setup time per print |
| Post-print time | `15 min` | Cooldown/removal time per print |
| Kanban column | `ToDo` | Target column for new print queue cards |
| Done column | `Done` | Column that marks prints as completed |

## Development

```bash
# Install dependencies
npm install

# Build for development (with sourcemaps)
npm run dev

# Build for production
npm run build
```

## License

[MIT](LICENSE)
