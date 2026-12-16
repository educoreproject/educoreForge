#!/bin/bash

# Gives a new worktree the files that git doesn't carry: node_modules, and the source files whose
# licences keep them out of a public repository. Run it once in each new worktree:
#
#     graphBuilder/devTools/prepareWorktree.sh
#
# It clones them from the worktree that has the branch graphBuilderRewrite (cp -c takes no space),
# checks every source file against its SHA256SUMS, and ends with git status, which must show nothing.

mainBranchName=graphBuilderRewrite

stopWith() {
	echo "prepareWorktree: $1" >&2
	exit 1
}

# --------------------------------------------------
# FIND THE TWO WORKTREES

worktreePath=$(cd "$(dirname "${BASH_SOURCE[0]}")" && git rev-parse --show-toplevel) || stopWith "this is not a git worktree"

mainWorktreePath=$(git -C "$worktreePath" worktree list --porcelain | awk -v wantedBranch="branch refs/heads/$mainBranchName" '
	/^worktree / { path = substr($0, 10) }
	$0 == wantedBranch { print path }')

[ -n "$mainWorktreePath" ] || stopWith "no worktree has the branch $mainBranchName"
[ "$mainWorktreePath" != "$worktreePath" ] || stopWith "this is the worktree that the others are prepared from"

# --------------------------------------------------
# CLONE WHAT GIT IGNORES

while IFS= read -r -d '' ignoredPath; do
	relativePath=${ignoredPath%/}
	[ "$(basename "$relativePath")" = .DS_Store ] && continue
	[ -e "$worktreePath/$relativePath" ] && continue

	mkdir -p "$(dirname "$worktreePath/$relativePath")"
	cp -cR "$mainWorktreePath/$relativePath" "$worktreePath/$relativePath" || stopWith "could not clone $relativePath"
	echo "cloned $relativePath"
done < <(git -C "$mainWorktreePath" ls-files -z --others --ignored --exclude-standard --directory -- \
	graphBuilder/node_modules graphBuilder/standardLib)

# --------------------------------------------------
# CHECK THE SOURCE FILES

checkedCount=0
while IFS= read -r -d '' checksumFilePath; do
	snapshotPath=$(dirname "$checksumFilePath")
	checkReport=$(cd "$snapshotPath" && shasum -a 256 -c SHA256SUMS 2>&1) ||
		stopWith "wrong or missing source files in $snapshotPath
$(grep -v ': OK$' <<<"$checkReport")"
	checkedCount=$((checkedCount + $(wc -l <"$checksumFilePath")))
done < <(find "$worktreePath/graphBuilder/standardLib" -name SHA256SUMS -print0)

[ "$checkedCount" -gt 0 ] || stopWith "no source files found to check"
echo "$checkedCount source files are right"

# --------------------------------------------------
# NOTHING FOR GIT

gitStatus=$(git -C "$worktreePath" status --short)
[ -z "$gitStatus" ] || stopWith "git status should show nothing, but shows:
$gitStatus"
echo "git status is clean"
