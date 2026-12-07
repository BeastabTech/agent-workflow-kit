'use strict';
/**
 * Finds what makes finished work "look done, but isn't", in added lines only:
 *   - secret:     a key, or a literal like `secret: 'abc...'`, still in code (from lib/secrets.js);
 *   - blocking:   a synchronous call that freezes the whole Node.js server, in request code
 *                 (controllers, services, routes, handlers, middleware);
 *   - unfinished: a marker that a fix was put off (TODO, FIXME, "known issue", "fix later", ...).  (awk-allow-leftover)
 *
 * Why a check and not a sentence in a skill: in a reviewed exercise the agent left
 * `secret: 'linklock-default-secret'` with the comment "Known issue, fixed in its own step" and a  (awk-allow-leftover)
 * blocking `Atomics.wait` in the email service. Both were known and still shipped.
 *
 * Pure: takes [{ file, line, text }] and returns findings. Used by .agents/tools/leftovers.js
 * (scripts/agent-leftovers.js) and by the PR check. A line with `awk-allow-leftover` is skipped.
 * Test files are skipped: their fixtures are full of fake secrets and marker words, and the
 * commit-time secret scan already covers real keys there.
 */
const { scanLines } = require('./secrets');

const ALLOW = 'awk-allow-leftover';
const CODE = /\.(m?[jt]sx?|cjs|py|go|rb|java|kt|cs|php|rs)$/;
const TEST = /(^|\/)(tests?|__tests__|spec|e2e)\/|\.(spec|test|e2e-spec)\.[^/]+$|(^|\/)test_[^/]+\.py$/;
const REQUEST_CODE = /(^|\/)(controllers?|services?|routes?|routers?|handlers?|middlewares?|resolvers?|api)\/|\.(controller|service|routes?|router|handler|middleware|resolver)\.[jt]sx?$/;
const BLOCKING = /\bAtomics\.wait\s*\(|\b(?:execSync|execFileSync|spawnSync|readFileSync|writeFileSync|appendFileSync|readdirSync|pbkdf2Sync|scryptSync|hashSync|compareSync)\s*\(/; // awk-allow-leftover
const UNFINISHED = /\b(?:TODO|FIXME|XXX|HACK)\b|known issue|fix(?:ed)? (?:it )?later|in (?:its|a) own step|for now\b|temporary (?:fix|hack|workaround)|not (?:yet )?(?:implemented|handled)/i; // awk-allow-leftover
/** Only comments count as markers, so a string like "for now" in a message is not flagged. */ // awk-allow-leftover
const COMMENT = /(^|\s)(\/\/|#|\/\*|\*)\s?/;

const ADVICE = {
  secret: 'Read it from the environment and stop at start when it is missing in production. Rotate it if it was ever real.',
  blocking: 'This freezes every request on the server while it runs. Use the async version (await), or move the work to a background job.',
  unfinished: 'Fix it now, or move it to the hand-off or NOTES.md as deferred with the reason. A comment in code reads as done.',
};

/** Findings for the given added lines: [{ file, line, kind, name, advice }], in input order. */
function findLeftovers(lines) {
  const out = [];
  const usable = lines.filter((l) => l && l.file && typeof l.text === 'string' && !l.text.includes(ALLOW) && !TEST.test(l.file));
  const { block, ask } = scanLines(usable.filter((l) => CODE.test(l.file)));
  for (const s of [...block, ...ask]) out.push({ file: s.file, line: s.line, kind: 'secret', name: s.name, advice: ADVICE.secret });
  for (const l of usable) {
    if (!CODE.test(l.file)) continue;
    if (REQUEST_CODE.test(l.file) && BLOCKING.test(l.text)) {
      out.push({ file: l.file, line: l.line, kind: 'blocking', name: `blocking call: ${BLOCKING.exec(l.text)[0].replace(/\s*\($/, '')}`, advice: ADVICE.blocking });
    }
    const comment = COMMENT.exec(l.text);
    if (comment && UNFINISHED.test(l.text.slice(comment.index))) {
      out.push({ file: l.file, line: l.line, kind: 'unfinished', name: `put-off marker: ${UNFINISHED.exec(l.text.slice(comment.index))[0]}`, advice: ADVICE.unfinished });
    }
  }
  const order = { secret: 0, blocking: 1, unfinished: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}

module.exports = { findLeftovers, ADVICE };
