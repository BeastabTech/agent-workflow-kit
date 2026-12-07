'use strict';
/**
 * Finds other Claude Code plugins that check every Write, Edit or Bash call before it runs.
 *
 * Why: two plugins that both gate file writes make every new file cost an extra turn. In one timed
 * exercise a "fact-forcing" gate from another plugin blocked 30 writes; the agent lost minutes
 * answering it. The session-start hook names such plugins once, with the line that turns one off
 * for the current project only.
 *
 * Reads (never writes): <home>/.claude/settings.json, <root>/.claude/settings.json and
 * settings.local.json (later files win, as in Claude Code), <home>/.claude/plugins/installed_plugins.json,
 * and each enabled plugin's hooks/hooks.json. Any unreadable file counts as empty: this never throws.
 */
const fs = require('fs');
const path = require('path');

const OWN = /^agent-workflow-kit@/;
const TOOLS = ['Write', 'Edit', 'Bash'];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return null;
  }
}

/** Enabled state per plugin id ("name@marketplace"), user settings first, project settings on top. */
function enabledPlugins(home, root) {
  const files = [path.join(home, '.claude', 'settings.json'), path.join(root, '.claude', 'settings.json'), path.join(root, '.claude', 'settings.local.json')];
  const state = {};
  for (const f of files) Object.assign(state, (readJson(f) || {}).enabledPlugins || {});
  return state;
}

/** True when a hook matcher applies to the tool. No matcher, "" and "*" mean every tool. */
function matches(matcher, tool) {
  if (matcher === undefined || matcher === '' || matcher === '*') return true;
  try {
    return new RegExp(`^(?:${matcher})$`).test(tool);
  } catch (_) {
    return String(matcher).split('|').includes(tool);
  }
}

/** Number of PreToolUse hook commands in a hooks.json that run before Write, Edit or Bash. */
function gateCount(hooksFile) {
  const json = readJson(hooksFile);
  const pre = ((json && (json.hooks || json)) || {}).PreToolUse;
  if (!Array.isArray(pre)) return 0;
  let n = 0;
  for (const entry of pre) {
    if (!entry || !TOOLS.some((t) => matches(entry.matcher, t))) continue;
    n += Array.isArray(entry.hooks) ? entry.hooks.length : 1;
  }
  return n;
}

/**
 * Other enabled plugins with write or shell gates: [{ id, hooks }], most hooks first.
 * A plugin installed in several places counts once (its newest install).
 */
function gatingPlugins(home, root) {
  const enabled = enabledPlugins(home, root);
  const installed = (readJson(path.join(home, '.claude', 'plugins', 'installed_plugins.json')) || {}).plugins || {};
  const out = [];
  for (const [id, on] of Object.entries(enabled)) {
    if (on !== true || OWN.test(id)) continue;
    const installs = Array.isArray(installed[id]) ? installed[id] : [];
    const latest = installs[installs.length - 1];
    if (!latest || !latest.installPath) continue;
    const hooks = gateCount(path.join(latest.installPath, 'hooks', 'hooks.json'));
    if (hooks) out.push({ id, hooks });
  }
  return out.sort((a, b) => b.hooks - a.hooks);
}

/** One note for the session, or '' when nothing else gates writes. */
function gateNote(home, root) {
  const list = gatingPlugins(home, root);
  if (!list.length) return '';
  const names = list.map((p) => `${p.id} (${p.hooks} hook${p.hooks === 1 ? '' : 's'})`).join(', ');
  const off = JSON.stringify(Object.fromEntries(list.map((p) => [p.id, false])));
  return `Other plugins also check Write/Edit/Bash before they run: ${names}. If one keeps blocking (for example a gate that asks for facts before each new file), every block costs a turn. Tell the user once, and offer to turn it off for this project only: .claude/settings.json "enabledPlugins": ${off}.`;
}

module.exports = { enabledPlugins, matches, gateCount, gatingPlugins, gateNote };
