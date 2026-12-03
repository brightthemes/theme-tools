import { existsSync } from 'fs';
import { join } from 'path';
import { root } from './config.mjs';

// Checks for Bright Themes' own theme repos, never for a buyer's copy (so neither zip nor test runs them):
// CI and release do. AGENTS.md tells a buyer's AI assistant to log its changes in CUSTOMIZATIONS.md, and our
// own sessions read AGENTS.md too (CLAUDE.md loads it): a log in the repo would ship in the zip as if it were
// the buyer's. The theme's DEVELOPMENT.md says not to create one.
export function repo() {
  if (existsSync(join(root, 'CUSTOMIZATIONS.md'))) {
    throw new Error('CUSTOMIZATIONS.md is in the repo: it is the log a buyer\'s assistant keeps (AGENTS.md, "Keeping your changes through updates"), not part of the theme. Remove it; changes here are the theme itself.');
  }
  console.log('✓ No buyer files in the repo');
}
