#!/bin/sh

# Removes the graphs a program left unfinished when it was killed.
#
#     watcher.sh PROGRAM_PID LIST_FILE
#
# Each line of the list is the random ID in the educoreForge.creationId label of one container. So only a
# container that this program made can be removed, whatever names are in use.

programPid=$1
listFilePath=$2

removeUnfinishedGraphs() {
	while read -r creationId; do
		[ -n "$creationId" ] || continue
		docker ps -aq --no-trunc --filter "label=educoreForge.program=graphBuilder" --filter "label=educoreForge.creationId=$creationId" |
			xargs -n 1 docker rm --force --volumes
	done < "$listFilePath"
}

watchProgram() {
	while kill -0 "$programPid" 2>/dev/null; do
		sleep 2
	done
	removeUnfinishedGraphs
	# a `docker create` that was under way when the program died may make its container only now
	sleep 5
	removeUnfinishedGraphs
	rm -f "$listFilePath"
	rmdir "$(dirname "$listFilePath")"
}

# In the background, and this script ends at once. So the watcher is no child of the program, and whoever
# stops the program with all its children doesn't stop the watcher too.
trap '' TERM INT HUP
watchProgram >/dev/null 2>&1 &
