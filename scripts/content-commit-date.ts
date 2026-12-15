import fs from 'node:fs';
import path from 'node:path';
import { readCommit, readTree, resolveRef } from 'isomorphic-git';

/**
 * When the archive content last changed, from git history. `date` is null only when the checkout
 * cannot answer: no git metadata at all, or a shallow clone (Vercel clones shallowly) whose history
 * ends before the last content change. `note` then says why, so the export never guesses a date.
 */
export type ContentCommitDate = { date: string; note: null } | { date: null; note: string };

export const NO_GIT_NOTE = 'This build had no git metadata, so the date of the last content change is unknown.';
export const SHALLOW_NOTE =
  'This build used a shallow git clone whose history ends before the last content change, so its date is unknown.';

function readOptional(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

const CONTENT_TREES = ['content', '_content'];

function hasGit(root: string): boolean {
  return fs.statSync(path.join(root, '.git'), { throwIfNoEntry: false }) !== undefined;
}

/** The repository at `root` (see hasGit). A worktree's `.git` file names its own git directory. */
function openRepo(root: string) {
  const dotGit = path.join(root, '.git');
  const dotGitStat = fs.statSync(dotGit);
  const gitdir = dotGitStat.isDirectory()
    ? dotGit
    : path.resolve(root, fs.readFileSync(dotGit, 'utf8').trim().replace(/^gitdir: /, ''));
  const common = readOptional(path.join(gitdir, 'commondir'));
  const commonDir = common === null ? gitdir : path.resolve(gitdir, common.trim());
  // A shallow clone lists the commits whose parents were not fetched.
  const shallow = new Set((readOptional(path.join(commonDir, 'shallow')) ?? '').split('\n').filter(Boolean));
  const repo = { fs, gitdir: commonDir, cache: {} };
  const head = async () => {
    const ref = fs.readFileSync(path.join(gitdir, 'HEAD'), 'utf8').trim();
    return ref.startsWith('ref: ') ? await resolveRef({ ...repo, ref: ref.slice(5) }) : ref;
  };
  return { repo, shallow, head };
}

/**
 * The UTC committer time of the most recent first-parent commit that changed `content/` or `_content/`.
 * Any failure other than missing git metadata or a too-shallow history is an error: a corrupt
 * repository must not silently produce an export without a date.
 */
export async function contentCommitDate(root: string): Promise<ContentCommitDate> {
  if (!hasGit(root)) return { date: null, note: NO_GIT_NOTE };
  try {
    const { repo, shallow, head } = openRepo(root);
    let oid = await head();
    const contentTrees = async (treeOid: string) => {
      const { tree } = await readTree({ ...repo, oid: treeOid });
      return CONTENT_TREES.map((name) => tree.find((entry) => entry.path === name)?.oid).join(':');
    };

    let { commit } = await readCommit({ ...repo, oid });
    let trees = await contentTrees(commit.tree);
    for (;;) {
      const [parent] = commit.parent;
      if (parent && shallow.has(oid)) return { date: null, note: SHALLOW_NOTE };
      const previous = parent ? (await readCommit({ ...repo, oid: parent })).commit : null;
      const previousTrees = previous ? await contentTrees(previous.tree) : ':';
      if (previousTrees !== trees) return { date: new Date(commit.committer.timestamp * 1000).toISOString(), note: null };
      if (!previous) throw new Error('no commit changes content/ or _content/');
      oid = parent;
      commit = previous;
      trees = previousTrees;
    }
  } catch (error) {
    throw new Error('Cannot read the date of the last content change from git history.', { cause: error });
  }
}

/**
 * When each content file last changed: repo-relative path (such as content/entities/person/ashoka.yaml) to the UTC
 * committer time of the most recent first-parent commit that changed it, for every file under `content/` and
 * `_content/` at HEAD. A file is left out when the history cannot say: a shallow clone (as on Vercel) whose history
 * ends before the file's last change, or no git metadata at all; `note` then says why. A file left out changed before
 * every file that is dated, so the latest dated file of a set is still the set's last change.
 */
export async function contentFileDates(root: string): Promise<{ dates: Map<string, string>; note: string | null }> {
  if (!hasGit(root)) return { dates: new Map(), note: NO_GIT_NOTE };
  try {
    const { repo, shallow, head } = openRepo(root);
    type Entry = { path: string; oid: string; type: string };
    const entries = async (treeOid: string | undefined): Promise<Map<string, Entry>> =>
      treeOid ? new Map((await readTree({ ...repo, oid: treeOid })).tree.map((e) => [e.path, e])) : new Map();
    /** Appends the blob paths under `prefix` that differ between two trees (`after` the newer, either may be absent). */
    const changed = async (after: string | undefined, before: string | undefined, prefix: string, out: string[]): Promise<void> => {
      if (after === before) return;
      const [a, b] = await Promise.all([entries(after), entries(before)]);
      for (const [name, entry] of a) {
        const old = b.get(name);
        if (old?.oid === entry.oid) continue;
        if (entry.type === 'tree') await changed(entry.oid, old?.type === 'tree' ? old.oid : undefined, `${prefix}${name}/`, out);
        else if (entry.type === 'blob') out.push(`${prefix}${name}`);
      }
    };
    const contentTrees = async (commitTree: string) => {
      const top = await entries(commitTree);
      return CONTENT_TREES.map((name) => top.get(name)?.oid);
    };
    const diff = async (after: (string | undefined)[], before: (string | undefined)[]) => {
      const files: string[] = [];
      for (const [i, name] of CONTENT_TREES.entries()) await changed(after[i], before[i], `${name}/`, files);
      return files;
    };

    let oid = await head();
    let { commit } = await readCommit({ ...repo, oid });
    let trees = await contentTrees(commit.tree);
    const none = CONTENT_TREES.map(() => undefined);
    const pending = new Set(await diff(trees, none));
    const dates = new Map<string, string>();
    // Newest first along the first parent: the first commit found to change a file is its last change.
    while (pending.size) {
      const [parent] = commit.parent;
      if (parent && shallow.has(oid)) return { dates, note: SHALLOW_NOTE };
      const previous = parent ? (await readCommit({ ...repo, oid: parent })).commit : null;
      const previousTrees = previous ? await contentTrees(previous.tree) : none;
      const date = new Date(commit.committer.timestamp * 1000).toISOString();
      for (const file of await diff(trees, previousTrees)) if (pending.delete(file)) dates.set(file, date);
      if (!previous) break;
      oid = parent;
      commit = previous;
      trees = previousTrees;
    }
    return { dates, note: null };
  } catch (error) {
    throw new Error('Cannot read the dates of content changes from git history.', { cause: error });
  }
}
