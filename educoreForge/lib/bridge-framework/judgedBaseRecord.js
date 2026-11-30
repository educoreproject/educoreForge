'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// judgedBaseRecord.js — PURE: the schema block ids of the base blocks a decision block judged (F-45 part 2, D18 "record and
// refuse", Build 22). build.js hands the framework the stored refId of the source standard's base block and of the hub's
// (the hub's cards are folded into its base block, so the hub id covers the cards), as run config. A re-judge freezes the
// pair into the block header; replay compares it with the run's pair.
//
//   JUDGED_BASE_HEADER_NAME_LIST   the two header members, which are also the two run config keys
//   judgedBaseFor({ runConfig }) → { recorded, baseBlockRefIdByHeaderName, confirmedBridgeNameList } | { error }
//       recorded false when the caller names neither id (a caller that does not know its bases: a test double, a probe);
//       a block frozen by such a run carries no base ids, exactly like every block frozen before this build
//
// ONE PAIR OR NONE. Naming one id without the other is refused: a half-recorded block would be protected on one side only
// and look protected on both.
//
// confirmJudgedBaseChangeBridgeNameList — the bridges the operator confirmed (--confirmJudgedBaseChange=<bridgeName>[,...]):
// for them a changed base replays, and the run report says so with both ids.

const DIGEST_TEXT_PATTERN = /^[0-9a-f]{64}$/;
const JUDGED_BASE_HEADER_NAME_LIST = Object.freeze(['sourceBaseBlockRefId', 'hubBaseBlockRefId']);
const CONFIRMATION_CONFIG_NAME = 'confirmJudgedBaseChangeBridgeNameList';

const judgedBaseFor = ({ runConfig }) => {
	const suppliedCount = JUDGED_BASE_HEADER_NAME_LIST.filter((oneName) => runConfig[oneName] !== undefined).length;
	const confirmation = runConfig[CONFIRMATION_CONFIG_NAME];
	if (confirmation !== undefined && !(Array.isArray(confirmation) && confirmation.every((oneName) => typeof oneName === 'string' && oneName !== ''))) {
		return { error: `${moduleName}: ${CONFIRMATION_CONFIG_NAME} must be a list of bridge names (got ${JSON.stringify(confirmation)})` };
	}
	const confirmedBridgeNameList = confirmation === undefined ? [] : confirmation.slice();
	if (suppliedCount === 0) {
		return { recorded: false, baseBlockRefIdByHeaderName: null, confirmedBridgeNameList };
	}
	if (suppliedCount !== JUDGED_BASE_HEADER_NAME_LIST.length) {
		return { error: `${moduleName}: the run must be handed sourceBaseBlockRefId and hubBaseBlockRefId as one pair, or neither (got ${JUDGED_BASE_HEADER_NAME_LIST.map((oneName) => `${oneName} ${JSON.stringify(runConfig[oneName])}`).join(', ')})` };
	}
	const malformedName = JUDGED_BASE_HEADER_NAME_LIST.find((oneName) => typeof runConfig[oneName] !== 'string' || !DIGEST_TEXT_PATTERN.test(runConfig[oneName]));
	if (malformedName !== undefined) {
		return { error: `${moduleName}: ${malformedName} must be a 64-hex schema block refId (got ${JSON.stringify(runConfig[malformedName])})` };
	}
	const baseBlockRefIdByHeaderName = JUDGED_BASE_HEADER_NAME_LIST.reduce((soFar, oneName) => ({ ...soFar, [oneName]: runConfig[oneName] }), {});
	return { recorded: true, baseBlockRefIdByHeaderName, confirmedBridgeNameList };
};

module.exports = {
	JUDGED_BASE_HEADER_NAME_LIST,
	CONFIRMATION_CONFIG_NAME,
	judgedBaseFor,
	moduleName,
};
