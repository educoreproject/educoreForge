#!/bin/bash

# Runs one command that starts a graph, under a docker lease.
#
#     graphBuilder/devTools/withDockerLease.sh --memoryGiB=2 --label="replay CASE" -- node devTools/benchTests/replayOne.js ...
#
# --memoryGiB    the most memory the graph will use. Required
# --label        what it is for. Required
# --holder       who asks. Without it, the name of this qBot session
# --waitMinutes  how long to wait for room. Without it, docker-lease's own limit
#
# The lease belongs to this script's process and is renewed while the command runs. When either ends,
# the lease goes. Without a lease the command isn't started. The exit status is the command's, or 3
# when the lease was refused.

stopWith() {
	echo "withDockerLease: $1" >&2
	exit 2
}

# --------------------------------------------------
# READ THE COMMAND LINE

waitArgumentList=()
while [ $# -gt 0 ]; do
	case "$1" in
		--memoryGiB=*) memoryGiB=${1#*=} ;;
		--label=*) label=${1#*=} ;;
		--holder=*) holder=${1#*=} ;;
		--waitMinutes=*) waitArgumentList=("$1") ;;
		--) shift; break ;;
		*) stopWith "unknown option $1. The command comes after --" ;;
	esac
	shift
done

[ -n "$memoryGiB" ] || stopWith "--memoryGiB is missing"
[ -n "$label" ] || stopWith "--label is missing"
[ $# -gt 0 ] || stopWith "there is no command after --"
[ -n "$holder" ] || holder=$(cat "$(qbotSessionFile sessionName)") || stopWith "--holder is missing, and this isn't a qBot session"

# --------------------------------------------------
# TAKE THE LEASE AND KEEP IT RENEWED

takeLease() {
	docker-lease -take --holder="$holder" --label="$label" --memoryGiB="$memoryGiB" --pid=$$ "${waitArgumentList[@]}"
}

# 5 also means that docker couldn't say how much memory is free, as while some container is just ending
leaseText=$(takeLease)
leaseStatus=$?
for try in 1 2 3; do
	[ $leaseStatus -eq 5 ] || break
	sleep 3
	leaseText=$(takeLease)
	leaseStatus=$?
done
[ $leaseStatus -eq 0 ] || exit 3
leaseRefId=$(jq -r .leaseRefId <<<"$leaseText")

docker-lease -renewLoop --leaseRefId="$leaseRefId" --pid=$$ >/dev/null 2>&1 &
renewPid=$!

endLease() {
	kill "$renewPid" 2>/dev/null
	docker-lease -release --leaseRefId="$leaseRefId" >/dev/null 2>&1
}
trap endLease EXIT
trap 'kill "$commandPid" 2>/dev/null' INT TERM

echo "withDockerLease: $memoryGiB GiB for '$label'" >&2

# --------------------------------------------------
# RUN THE COMMAND

"$@" <&0 &
commandPid=$!
wait "$commandPid"
commandStatus=$?
# a signal ends the wait early: wait again for the command's own end
kill -0 "$commandPid" 2>/dev/null && wait "$commandPid"
exit "$commandStatus"
