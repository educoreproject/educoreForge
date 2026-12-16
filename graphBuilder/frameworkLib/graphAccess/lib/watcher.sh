#!/bin/sh

# Removes the graphs a program left unfinished when it was killed.
#
#     watcher.sh PROGRAM_PID LIST_FILE
#
# Each line of the list is a graph's name, a space, and the time in its educoreForge.createdAt label.
# Both must fit, so a graph of the same name that another run made is never touched.

programPid=$1
listFilePath=$2

removeUnfinishedGraphs() {
	while read -r graphName createdAt; do
		docker ps -aq --filter "name=^/$graphName\$" --filter "label=educoreForge.createdAt=$createdAt" |
			xargs -n 1 docker rm -f -v
	done < "$listFilePath"
}

watchProgram() {
	while kill -0 "$programPid" 2>/dev/null; do
		sleep 2
	done
	removeUnfinishedGraphs
	# a `docker run` that was under way when the program died may make its container only now
	sleep 5
	removeUnfinishedGraphs
	rm -f "$listFilePath"
	rmdir "$(dirname "$listFilePath")"
}

# In the background, and this script ends at once. So the watcher is no child of the program, and whoever
# stops the program with all its children doesn't stop the watcher too.
trap '' TERM INT HUP
watchProgram >/dev/null 2>&1 &
