'use strict';

const collectTermStatements = require('./collectTermStatements');
const makeReadTermNode = require('./readTermNode');
const { edgeRuleList, forwardStatementByInverse } = require('../vocabularyRules.json');

// Nodes that the program adds for its own use. Their edges are its own too.
const ownRoleList = ['DmeEmbedText', 'HubReference', 'HubDefinition'];
const rootRole = 'DmeStandardRoot';
const readEdgePropertyNameList = ['provenanceTier', 'locator'];

const findInverse = (statementName) =>
	Object.keys(forwardStatementByInverse).find((inverseName) => forwardStatementByInverse[inverseName] === statementName);

const describeEdge = ({ edgeType, fromStableId, toStableId }) => [edgeType, fromStableId, toStableId];

// What a graph says, as statements of the kind the source gives. The forge's table of edges is read the other way. What no rule
// reads becomes a statement too, and the source has none like it.
const makeReadGraph = ({ collectStatements, vocabulary, vocabularyProfile, stableUriPropertyName }) => {
	const { statedInverseNameList } = vocabularyProfile;
	const readTermNode = makeReadTermNode({ stableUriPropertyName });

	const readRoot = ({ statements, node }) => {
		JSON.parse(node.propertyByName.foreignTermEntryList || '[]').forEach(statements.addForeign);
	};

	// --------------------------------------------------
	// EDGES

	const findRule = ({ edge, roleOf }) => {
		const { edgeType, fromStableId, toStableId, propertyByName } = edge;
		return edgeRuleList.find(({ direction, role, targetRole, edgeProperties = {}, ...rule }) => {
			const [fromRole, toRole] = direction === 'fromTarget' ? [targetRole, role] : [role, targetRole];
			return (
				rule.edgeType === edgeType &&
				fromRole === roleOf(fromStableId) &&
				toRole === roleOf(toStableId) &&
				edgeProperties.locator === propertyByName.locator
			);
		});
	};

	const readTermEdge = ({ statements, edge, rule }) => {
		const { fromStableId, toStableId } = edge;
		const [termId, targetId] = rule.direction === 'fromTarget' ? [toStableId, fromStableId] : [fromStableId, toStableId];
		const inverseName = findInverse(rule.statementName);
		statements.addTerm({ termId, statementName: rule.statementName, statedValue: targetId });
		if (statedInverseNameList.includes(inverseName)) {
			statements.addTerm({ termId: targetId, statementName: inverseName, statedValue: termId });
		}
	};

	const readEdge = ({ statements, edge, roleOf }) => {
		Object.keys(edge.propertyByName)
			.filter((propertyName) => !readEdgePropertyNameList.includes(propertyName))
			.forEach((propertyName) =>
				statements.addUnread(...describeEdge(edge), propertyName, JSON.stringify(edge.propertyByName[propertyName]))
			);
		if (roleOf(edge.fromStableId) === rootRole && vocabulary.rootEdgeTypeFor({ role: roleOf(edge.toStableId) }) === edge.edgeType) {
			return;
		}
		const rule = findRule({ edge, roleOf });
		if (!rule) {
			statements.addUnread(...describeEdge(edge));
			return;
		}
		readTermEdge({ statements, edge, rule });
	};

	// --------------------------------------------------
	// WHAT THE ROOT HOLDS

	// The source says nothing of the root's edges, so they are counted: one to each term that no other term holds.
	const findRootEdgeFaults = ({ nodeList, edgeList, roleOf }) => {
		const heldByTermSet = new Set();
		const rootEdgeCountByTerm = new Map();
		edgeList
			.filter(({ edgeType, toStableId }) => edgeType === vocabulary.rootEdgeTypeFor({ role: roleOf(toStableId) }))
			.forEach(({ fromStableId, toStableId }) => {
				if (roleOf(fromStableId) !== rootRole) {
					heldByTermSet.add(toStableId);
					return;
				}
				rootEdgeCountByTerm.set(toStableId, (rootEdgeCountByTerm.get(toStableId) || 0) + 1);
			});
		return nodeList
			.filter(({ role }) => vocabulary.rootEdgeTypeFor({ role }))
			.map(({ stableId }) => ({
				stableId,
				rootEdgeCount: rootEdgeCountByTerm.get(stableId) || 0,
				expectedCount: heldByTermSet.has(stableId) ? 0 : 1,
			}))
			.filter(({ rootEdgeCount, expectedCount }) => rootEdgeCount !== expectedCount)
			.map(({ stableId, rootEdgeCount, expectedCount }) => [stableId, `edges from the root: ${rootEdgeCount}, not ${expectedCount}`]);
	};

	// --------------------------------------------------
	// THE GRAPH

	return ({ nodeList, edgeList }) => {
		const statements = collectTermStatements({ collectStatements });
		const roleByStableId = new Map(nodeList.map(({ stableId, role }) => [stableId, role]));
		const roleOf = (stableId) => roleByStableId.get(stableId);
		const isLoose = ({ fromStableId, toStableId }) => !roleByStableId.has(fromStableId) || !roleByStableId.has(toStableId);
		const looseEdge = edgeList.find(isLoose);
		if (looseEdge) {
			statements.faultList.push(`the edge ${describeEdge(looseEdge).join(' ')} leads nowhere`);
			return statements;
		}

		nodeList
			.filter(({ role }) => !ownRoleList.includes(role))
			.forEach((node) => (node.role === rootRole ? readRoot : readTermNode)({ statements, node }));
		edgeList
			.filter(({ fromStableId, toStableId }) => ![fromStableId, toStableId].some((stableId) => ownRoleList.includes(roleOf(stableId))))
			.forEach((edge) => readEdge({ statements, edge, roleOf }));
		findRootEdgeFaults({ nodeList, edgeList, roleOf }).forEach((partList) => statements.addUnread(...partList));
		return statements;
	};
};

module.exports = makeReadGraph;
