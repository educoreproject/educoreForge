'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// roundTripPair.js — the two sides of the PESC release round trip (DESIGN-pescForge.md §5; WORKORDER
// §3 F4). The SOURCE side reads only the snapshot's .xsd bytes; the GRAPH side reads only the graph
// reader, regenerates every .xsd file of the release as text, and reads that text with the SAME
// canonicalizer. Both produce Map<statementKey, statement>; diffStatements compares values.
//
//   makeRoundTripPair({ labelPrefix })
//     → { canonicalizeSource, emitFromGraph, diffStatements, semanticValidationLimit,
//         regenerateFromGraph, lastRegeneration }
//   canonicalStatementsOfXsdText({ fileName, xsdText, includeOmitted }) → { statementList, omittedCountByKind } | { faultText }
//   regenerateXsdTextByFileName({ nodes, edges, labelPrefix }) → { fileTextByName, stats } | { fault }
//
// THE CANONICALIZER IS NOT THE FORGE'S PARSER (WORKORDER F4 rule). It is a second, small sax walk
// written for this proof: it requires neither xsdTree.js, xsdParser.js nor resolutionTable.js, refuses
// nothing, and resolves every QName-valued attribute (type, base, ref, substitutionGroup) through the
// xmlns bindings in scope at that element, by its own reading. So a fault in the forge's reading
// cannot hide behind the same fault in the proof.
//
// STATEMENTS, one per XSD element, keyed '<file>|<path>' where the path's segments are: under
// xs:schema, 'import:<namespace>', '<tag>:<name>' for a named definition, 'annotation'; elsewhere
// 'annotation', 'documentation#<k>', 'enumeration#<k>' (k-th of its kind), 'facet:<tag>' (a facet's
// order does not matter to XSD; a repeat is refused by the forge's parser), and '<ordinal>:<tag>' for
// every other child, the ordinal counted among those children: so the compositor tree, nested
// xs:choice inside xs:sequence included (NOTES-supervisor item 6), is a set of positioned statements.
// A statement's value is { tag, attributeList } (sorted name/value pairs, xmlns declarations left out,
// QNames resolved to '{namespace}local', and a prefixed attribute NAME resolved the same way);
// documentation adds its text, verbatim. One statement
// '<file>|schemaChildOrder' lists xs:schema's children in order.
// COMMENTS ARE CONTENT ⟪forgeClean lane CLEAN, PLAN G20, 2026-10-08⟫: PESC keeps its change logs and its model notes
// ("AgencyAssignedID should be indicated as deprecated ...") in comments and nowhere else, so the graph carries every one
// and the proof compares every one. A comment inside an element is '<parentPath>/comment#<k>' (k-th in that parent),
// value { tag '#comment', text verbatim, beforeSegment: the segment of the element child that follows it, or '#end' };
// one outside xs:schema is 'prologComment#<k>' or 'epilogComment#<k>', value { tag, text }. So a comment moved, dropped,
// reworded or reattached to another element is a content gap.
// Source only, each flagged explicitlyOmitted (the verdict's explicitlyOmittedTotal): every whitespace-only text run
// outside documentation and every processing instruction (the XML declaration): formatting, and nothing else. A comment
// is never omitted: its kind is not on OMISSION_DECLARATION's kindList, so the verdict assembler refuses one filed as
// omitted. Non-whitespace text outside documentation would be a content statement.
//
// THE EMITTER classifies every node by GRAPH_LABEL_SUFFIX_DISPOSITION_TABLE and reads only the SOURCE
// kinds; Root, Release, Occurrence and EmbedText are DERIVED_STRUCTURE and are never read (gate F20).
// A node with no classified label, or two, is an emission FAULT; so is a source node the regeneration did not emit
// exactly once (Build 5a, F-10: a node the walk never reaches would otherwise be invisible to the proof). It writes, per schema file, the
// schema element (schemaAttributeList; a '{namespace}local' attribute under a prefix the emitter binds),
// then imports, definitions and schema-level annotations in document order (an annotation after the
// documentPosition it follows, fileAnnotationList) and its comments (fileCommentList: the prolog's after the XML
// declaration, the schema's before the schema child whose index they name, the epilog's after it); an element's
// precedingCommentList right before the element; inside a definition its annotation (every
// documentationValueList entry), its derivation (contentStyle wrapper, base from baseTypeQName, the
// derivation's own annotation, facets, codes in codePosition order),
// its compositor tree from contentModelShape (elements by sequencePosition, group references
// resolved through the owner's REFERENCES edges, wildcards as written), its attributes; inside an
// element, attribute or global element its annotation (every documentationValueList entry, an empty
// and a second one included) and its anonymous type. Prefixes are the emitter's own (xs, ns1, ns2, …): the graph keeps
// resolved names, not the files' xmlns bindings, and the canonicalizer compares resolved names.
// A one-element list read back from a live graph is a scalar (the replay engine's storage); every list
// property is widened.
//
// BORROWED TEXT IS NOT THE RELEASE (phase F-B, DESIGN-pescForge.md §2.7). The exclusion is by name, on
// both sides: the SOURCE side never reads a file in the snapshot's DONOR_FOLDER_NAME folder (the
// later-edition files a release borrows text from are verified like every snapshot byte, but they are
// not the release), and the EMITTER reads none of BORROWED_PROPERTY_NAME_LIST (it writes an element's
// annotation from documentationValueList alone). The name is kept here, not required from
// documentationDonorSet.js, because the canonicalizer requires none of the forge's readers; gate F21
// holds the two names equal.

const fs = require('fs');
const path = require('path');
const sax = require('sax');

const XSD_NAMESPACE = 'http://www.w3.org/2001/XMLSchema';
const XSD_PREFIX = 'xs';
const XSD_FILE_NAME_RE = /\.xsd$/i;
const STATEMENT_SEPARATOR = '|';
const PATH_SEPARATOR = '/';
const QNAME_ATTRIBUTE_NAME_LIST = Object.freeze(['type', 'base', 'ref', 'substitutionGroup']);
// the one prefix bound without a declaration (Namespaces in XML 1.0)
const XML_PREFIX_BINDING = Object.freeze({ xml: 'http://www.w3.org/XML/1998/namespace' });
// a namespaced attribute name in a statement and in the graph: '{namespace}local'
const NAMESPACED_ATTRIBUTE_NAME_RE = /^\{([^}]+)\}(.+)$/;
const FACET_TAG_LIST = Object.freeze(['length', 'minLength', 'maxLength', 'pattern', 'whiteSpace', 'maxInclusive', 'maxExclusive', 'minInclusive', 'minExclusive', 'totalDigits', 'fractionDigits']);
// annotations after one position are placed at position + k / divisor, before the next whole position
const FILE_ANNOTATION_POSITION_DIVISOR = 1000;
// ⟪G20⟫ a comment is no omitted kind: it is content (COMMENT_STATEMENT_TAG)
const OMITTED_KIND = Object.freeze({ WHITESPACE: 'whitespace', PROCESSING_INSTRUCTION: 'processingInstruction' });
const COMMENT_STATEMENT_TAG = '#comment';
const END_OF_PARENT_SEGMENT = '#end';
// where a comment outside every definition stands on a SchemaFile's fileCommentList; xsdParser.js writes the same three
// words (this module may require no reader of the forge), and the emitter refuses a placement it does not know
const COMMENT_PLACEMENT = Object.freeze({ PROLOG: 'prolog', SCHEMA: 'schema', EPILOG: 'epilog' });
const LOST_REASON = Object.freeze({ ABSENT_FROM_GRAPH: 'absentFromGraph', VALUE_DIFFERS: 'valueDiffers' });
// ⟪G21⟫ the declaration the verdict carries: THIS module is the rule, and the OMITTED_KIND words are the only kinds it may
// omit. ⟪G21b⟫ made a comment entry carry its text because comments held content the graph did not (PLAN G20). ⟪G20,
// forgeClean lane CLEAN⟫ the graph now carries every comment, so 'comment' left the kindList and no omitted kind bears
// text: whitespace runs and the XML declaration are formatting, and the caveat says where the comments went.
const OMISSION_DECLARATION = Object.freeze({
	rule: 'lib/pesc-release-forge/roundTripPair.js',
	kindPropertyName: 'omittedKind',
	kindList: Object.freeze(Object.values(OMITTED_KIND)),
	textBearingKindList: Object.freeze([]),
	textPropertyName: '',
	caveatText: 'formatting only: comments are carried and compared as content (PLAN G20), never omitted',
});
const DONOR_FOLDER_NAME = 'donorLibraries';
const DONOR_RELATIVE_PATH_RE = new RegExp(`^${DONOR_FOLDER_NAME}[\\\\/]`);
const BORROWED_PROPERTY_NAME_LIST = Object.freeze(['borrowedDocumentation', 'borrowedFrom']);

const NODE_DISPOSITION = Object.freeze({ SOURCE: 'source', DERIVED_STRUCTURE: 'derivedStructure' });
// what the proof does with each node kind, by label suffix (the bundle's labelPrefix + suffix)
const GRAPH_LABEL_SUFFIX_DISPOSITION_TABLE = Object.freeze({
	SchemaFile: NODE_DISPOSITION.SOURCE,
	Type: NODE_DISPOSITION.SOURCE,
	AnonymousType: NODE_DISPOSITION.SOURCE,
	Element: NODE_DISPOSITION.SOURCE,
	Attribute: NODE_DISPOSITION.SOURCE,
	GlobalElement: NODE_DISPOSITION.SOURCE,
	CodeList: NODE_DISPOSITION.SOURCE,
	Code: NODE_DISPOSITION.SOURCE,
	DataType: NODE_DISPOSITION.SOURCE,
	Group: NODE_DISPOSITION.SOURCE,
	Root: NODE_DISPOSITION.DERIVED_STRUCTURE,
	Release: NODE_DISPOSITION.DERIVED_STRUCTURE,
	Occurrence: NODE_DISPOSITION.DERIVED_STRUCTURE,
	EmbedText: NODE_DISPOSITION.DERIVED_STRUCTURE,
});

const SEMANTIC_VALIDATION_LIMIT =
	'CONTENT-LEVEL regeneration of every .xsd file of the release from the graph alone, compared with the snapshot ' +
	'by an independent sax reading (not the forge parser): every top-level definition and import in document order; ' +
	'every local element, attribute, group reference and wildcard in its compositor position, nested compositors ' +
	'included, with every attribute as written; every derivation with its base, facets and enumeration values in ' +
	'order; every documentation string, verbatim; the schema element\'s attributes. QName-valued attributes (type, base, ' +
	'ref, substitutionGroup) are compared RESOLVED to {namespace}local, so a prefix is not content; every XML comment, ' +
	'verbatim and in its place (the schema file\'s fileCommentList, an element\'s precedingCommentList; PLAN G20). NOT ' +
	'modelled, listed from the source as explicitlyOmitted: whitespace runs between elements and processing instructions ' +
	'(the XML declaration). Not modelled and not listed: ' +
	'the xmlns prefix declarations (the regenerated files bind their own prefixes) and the order of facets inside one ' +
	'restriction (not significant to XSD). Occurrences, HAS_INSTANCE, HAS_CHILD, the release record, text nodes and the ' +
	'stamped ordinals are derived structure, proved by the reachability, identity and sequence gates, not here.';

const widenedList = (listOrScalar) => (listOrScalar === undefined || listOrScalar === null ? [] : Array.isArray(listOrScalar) ? listOrScalar : [listOrScalar]);
const localNameOf = (tagName) => (tagName.indexOf(':') === -1 ? tagName : tagName.slice(tagName.indexOf(':') + 1));
const compareStrings = (leftText, rightText) => (leftText < rightText ? -1 : leftText > rightText ? 1 : 0);

// =====================================================================
// THE CANONICALIZER (both sides)
// =====================================================================

const canonicalStatementsOfXsdText = ({ fileName, xsdText, includeOmitted }) => {
	const statementList = [];
	const omittedCountByKind = { [OMITTED_KIND.WHITESPACE]: 0, [OMITTED_KIND.PROCESSING_INSTRUCTION]: 0 };
	const statementKeyOf = (pathText) => `${fileName}${STATEMENT_SEPARATOR}${pathText}`;
	const addOmitted = (omittedKind, omittedText) => {
		omittedCountByKind[omittedKind]++;
		if (includeOmitted) {
			statementList.push([statementKeyOf(`${omittedKind}#${omittedCountByKind[omittedKind]}`), { omittedKind, omittedText, explicitlyOmitted: true }]);
		}
	};
	const frameStack = [];
	const schemaChildSegmentList = [];
	let contentTextCount = 0;
	let faultText = null;
	let rootElementOpened = false;
	const outsideCommentCountByPlacement = { prolog: 0, epilog: 0 };
	// a frame's comments wait for the element child that follows them (or the frame's end) to learn their beforeSegment
	const flushPendingComments = (frame, beforeSegment) => {
		frame.pendingCommentTextList.forEach((commentText) => {
			statementList.push([statementKeyOf(`${frame.pathText}/comment#${++frame.commentCount}`), { tag: COMMENT_STATEMENT_TAG, text: commentText, beforeSegment }]);
		});
		frame.pendingCommentTextList = [];
	};

	const resolvedQNameOf = (writtenValue, bindingByPrefix) => {
		const colonIndex = writtenValue.indexOf(':');
		const prefix = colonIndex === -1 ? '' : writtenValue.slice(0, colonIndex);
		const namespace = bindingByPrefix[prefix];
		return `{${namespace === undefined ? `UNBOUND:${prefix}` : namespace}}${writtenValue.slice(colonIndex + 1)}`;
	};

	const parser = sax.parser(true, { trim: false, normalize: false, xmlns: false, position: true });
	parser.onerror = (parseError) => {
		faultText = faultText || `${fileName}: ${parseError.message.split('\n')[0]}`;
		parser.resume();
	};
	parser.onprocessinginstruction = (instruction) => addOmitted(OMITTED_KIND.PROCESSING_INSTRUCTION, `${instruction.name} ${instruction.body}`);
	parser.oncomment = (commentText) => {
		const frame = frameStack[frameStack.length - 1];
		if (frame !== undefined) {
			frame.pendingCommentTextList.push(commentText);
			return;
		}
		const placementName = rootElementOpened ? 'epilog' : 'prolog';
		statementList.push([statementKeyOf(`${placementName}Comment#${++outsideCommentCountByPlacement[placementName]}`), { tag: COMMENT_STATEMENT_TAG, text: commentText }]);
	};
	const onText = (textValue) => {
		const frame = frameStack[frameStack.length - 1];
		if (frame !== undefined && frame.tag === 'documentation') {
			frame.textPartList.push(textValue);
			return;
		}
		if (textValue.trim() === '') {
			addOmitted(OMITTED_KIND.WHITESPACE, textValue);
			return;
		}
		contentTextCount++;
		statementList.push([statementKeyOf(`${frame === undefined ? '' : frame.pathText}/text#${contentTextCount}`), { tag: '#text', text: textValue }]);
	};
	parser.ontext = onText;
	parser.oncdata = onText;

	parser.onopentag = (saxNode) => {
		const parentFrame = frameStack[frameStack.length - 1];
		const bindingByPrefix = { ...(parentFrame === undefined ? {} : parentFrame.bindingByPrefix) };
		Object.keys(saxNode.attributes).forEach((attributeName) => {
			if (attributeName === 'xmlns') {
				bindingByPrefix[''] = saxNode.attributes[attributeName];
			} else if (attributeName.startsWith('xmlns:')) {
				bindingByPrefix[attributeName.slice('xmlns:'.length)] = saxNode.attributes[attributeName];
			}
		});
		const tag = localNameOf(saxNode.name);
		// a prefixed attribute NAME is resolved like a QName value ('{namespace}local'), so a prefix is not
		// content here either; an unprefixed name is in no namespace (phase F6: ePortfolio's vc:minVersion)
		const resolvedAttributeNameOf = (attributeName) => (attributeName.indexOf(':') === -1 ? attributeName : resolvedQNameOf(attributeName, { ...XML_PREFIX_BINDING, ...bindingByPrefix }));
		const attributeList = Object.keys(saxNode.attributes)
			.filter((attributeName) => attributeName !== 'xmlns' && !attributeName.startsWith('xmlns:'))
			.map((attributeName) => [resolvedAttributeNameOf(attributeName), QNAME_ATTRIBUTE_NAME_LIST.indexOf(attributeName) !== -1 ? resolvedQNameOf(saxNode.attributes[attributeName], bindingByPrefix) : saxNode.attributes[attributeName]])
			.sort((left, right) => compareStrings(left[0], right[0]));

		let segment;
		if (parentFrame === undefined) {
			segment = tag;
		} else if (parentFrame.tag === 'schema' && parentFrame.depthFromRoot === 0) {
			segment = tag === 'import' ? `import:${saxNode.attributes.namespace}` : saxNode.attributes.name !== undefined ? `${tag}:${saxNode.attributes.name}` : tag === 'annotation' ? 'annotation' : `${tag}#${++parentFrame.ordinalCount}`;
			schemaChildSegmentList.push(segment);
		} else if (tag === 'annotation') {
			segment = 'annotation';
		} else if (tag === 'documentation') {
			segment = `documentation#${++parentFrame.documentationCount}`;
		} else if (tag === 'enumeration') {
			segment = `enumeration#${++parentFrame.enumerationCount}`;
		} else if (FACET_TAG_LIST.indexOf(tag) !== -1) {
			segment = `facet:${tag}`;
		} else {
			segment = `${++parentFrame.ordinalCount}:${tag}`;
		}
		const pathText = parentFrame === undefined ? segment : `${parentFrame.pathText}${PATH_SEPARATOR}${segment}`;
		if (parentFrame !== undefined) {
			flushPendingComments(parentFrame, segment);
		}
		rootElementOpened = true;
		frameStack.push({ tag, pathText, attributeList, bindingByPrefix, ordinalCount: 0, documentationCount: 0, enumerationCount: 0, textPartList: [], depthFromRoot: frameStack.length, pendingCommentTextList: [], commentCount: 0 });
	};
	parser.onclosetag = () => {
		const frame = frameStack.pop();
		flushPendingComments(frame, END_OF_PARENT_SEGMENT);
		statementList.push([statementKeyOf(frame.pathText), frame.tag === 'documentation' ? { tag: frame.tag, attributeList: frame.attributeList, text: frame.textPartList.join('') } : { tag: frame.tag, attributeList: frame.attributeList }]);
	};

	parser.write(xsdText).close();
	if (faultText !== null) {
		return { faultText };
	}
	statementList.push([statementKeyOf('schemaChildOrder'), { schemaChildSegmentList }]);
	return { statementList, omittedCountByKind };
};

// =====================================================================
// THE EMITTER (graph side)
// =====================================================================

const xmlEscapedText = (rawText) => String(rawText).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlEscapedAttributeValue = (rawText) => xmlEscapedText(rawText).replace(/"/g, '&quot;');
const parsedJsonOrNull = (jsonText) => (jsonText === undefined || jsonText === null ? null : JSON.parse(jsonText));

// ⟪Build 5a, F-10⟫ null when every source node was emitted exactly once; otherwise the fault, naming the first node (in
// stableId order, so a reordered graph names the same one) never emitted and the first emitted more than once
const unconsumedSourceNodeFaultTextOf = ({ emittedCountBySourceNode, kindByStableId }) => {
	const byStableId = (left, right) => compareStrings(left.stableId, right.stableId);
	const neverEmittedList = [...emittedCountBySourceNode.keys()].filter((oneNode) => emittedCountBySourceNode.get(oneNode) === 0).sort(byStableId);
	const emittedMoreThanOnceList = [...emittedCountBySourceNode.keys()].filter((oneNode) => emittedCountBySourceNode.get(oneNode) > 1).sort(byStableId);
	if (neverEmittedList.length === 0 && emittedMoreThanOnceList.length === 0) {
		return null;
	}
	const neverEmittedText = neverEmittedList.length === 0 ? '' : `${neverEmittedList.length} never emitted (first '${neverEmittedList[0].stableId}', kind ${kindByStableId[neverEmittedList[0].stableId]})`;
	const moreThanOnceText = emittedMoreThanOnceList.length === 0 ? '' : `${emittedMoreThanOnceList.length} emitted more than once (first '${emittedMoreThanOnceList[0].stableId}', kind ${kindByStableId[emittedMoreThanOnceList[0].stableId]}, ${emittedCountBySourceNode.get(emittedMoreThanOnceList[0])} times)`;
	return `the regeneration emits every source node exactly once, and of ${emittedCountBySourceNode.size} source nodes ${[neverEmittedText, moreThanOnceText].filter((oneText) => oneText !== '').join(' and ')}: the graph holds what the release's files do not declare in that place, so the round trip cannot vouch for it (F-10)`;
};

const regenerateXsdTextByFileName = ({ nodes, edges, labelPrefix }) => {
	// ---- classify every node; read only the source kinds
	const kindByStableId = {};
	const sourceNodeList = [];
	const nodeCountByDisposition = { [NODE_DISPOSITION.SOURCE]: 0, [NODE_DISPOSITION.DERIVED_STRUCTURE]: 0 };
	for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
		const oneNode = nodes[nodeIndex];
		const classifiedSuffixList = oneNode.labels.filter((oneLabel) => oneLabel.startsWith(labelPrefix) && GRAPH_LABEL_SUFFIX_DISPOSITION_TABLE[oneLabel.slice(labelPrefix.length)] !== undefined).map((oneLabel) => oneLabel.slice(labelPrefix.length));
		if (classifiedSuffixList.length !== 1) {
			return { fault: `node '${oneNode.stableId}' carries ${classifiedSuffixList.length} classified labels (${oneNode.labels.join(', ')}); every node carries exactly one of ${labelPrefix}{${Object.keys(GRAPH_LABEL_SUFFIX_DISPOSITION_TABLE).join(', ')}}` };
		}
		const disposition = GRAPH_LABEL_SUFFIX_DISPOSITION_TABLE[classifiedSuffixList[0]];
		nodeCountByDisposition[disposition]++;
		if (disposition === NODE_DISPOSITION.SOURCE) {
			kindByStableId[oneNode.stableId] = classifiedSuffixList[0];
			sourceNodeList.push(oneNode);
		}
	}

	const nodeByStableId = {};
	const childListByParent = {};
	sourceNodeList.forEach((oneNode) => {
		nodeByStableId[oneNode.stableId] = oneNode;
		(childListByParent[oneNode.properties.parentId] = childListByParent[oneNode.properties.parentId] || []).push(oneNode);
	});
	const referencedGroupListByOwner = {};
	edges.forEach((oneEdge) => {
		if (oneEdge.type === 'REFERENCES' && kindByStableId[oneEdge.toStableId] === 'Group') {
			(referencedGroupListByOwner[oneEdge.fromStableId] = referencedGroupListByOwner[oneEdge.fromStableId] || []).push(nodeByStableId[oneEdge.toStableId]);
		}
	});
	const childrenOfKind = (ownerStableId, kindName) => (childListByParent[ownerStableId] || []).filter((oneNode) => kindByStableId[oneNode.stableId] === kindName);

	let faultText = null;
	const fault = (text) => {
		faultText = faultText || text;
		return '';
	};

	// ⟪Build 5a, F-10⟫ EVERY SOURCE NODE IS EMITTED EXACTLY ONCE. The emitter reaches nodes by walking (file → definitions,
	// content model → element by sequencePosition, owner → codes and attributes, declaration → its anonymous type), so a
	// node the walk never asks for would be neither emitted nor compared: an invented Property passed clean
	// (pass2/T5-gateFamilies.md §2). Each emission site records the node it wrote; after the last file a source node
	// emitted zero times or more than once is a fault naming it. Counted per node object, so a node listed twice under
	// one stableId is caught too.
	const emittedCountBySourceNode = new Map(sourceNodeList.map((oneNode) => [oneNode, 0]));
	const consumed = (sourceNode) => {
		emittedCountBySourceNode.set(sourceNode, emittedCountBySourceNode.get(sourceNode) + 1);
		return sourceNode;
	};

	const schemaFileNodeList = sourceNodeList.filter((oneNode) => kindByStableId[oneNode.stableId] === 'SchemaFile');
	const fileTextByName = {};
	schemaFileNodeList.forEach((schemaFileNode) => {
		consumed(schemaFileNode);
		const fileName = schemaFileNode.properties.sourceFileName;
		const schemaAttributeByName = parsedJsonOrNull(schemaFileNode.properties.schemaAttributeList) || {};
		const importList = parsedJsonOrNull(schemaFileNode.properties.importList) || [];
		const prefixByNamespace = { [XSD_NAMESPACE]: XSD_PREFIX };
		// a namespaced schema attribute's namespace is bound too (the graph names it '{namespace}local')
		const schemaAttributeNamespaceList = Object.keys(schemaAttributeByName).filter((oneName) => NAMESPACED_ATTRIBUTE_NAME_RE.test(oneName)).map((oneName) => NAMESPACED_ATTRIBUTE_NAME_RE.exec(oneName)[1]);
		[schemaFileNode.properties.targetNamespace].concat(importList.map((oneImport) => oneImport.namespace), schemaAttributeNamespaceList).forEach((oneNamespace) => {
			if (prefixByNamespace[oneNamespace] === undefined) {
				prefixByNamespace[oneNamespace] = `ns${Object.keys(prefixByNamespace).length}`;
			}
		});
		const writtenQNameOf = (resolvedQName, siteText) => {
			const hashIndex = resolvedQName.lastIndexOf('#');
			const prefix = prefixByNamespace[resolvedQName.slice(0, hashIndex)];
			return prefix === undefined ? fault(`${siteText}: namespace of '${resolvedQName}' is neither ${fileName}'s own nor imported`) : `${prefix}:${resolvedQName.slice(hashIndex + 1)}`;
		};
		const attributeText = (attributePairList) => attributePairList.filter((onePair) => onePair[1] !== undefined && onePair[1] !== null).map((onePair) => ` ${onePair[0]}="${xmlEscapedAttributeValue(onePair[1])}"`).join('');
		const annotationText = (documentationList) => (documentationList.length === 0 ? '' : `<xs:annotation>${documentationList.map((oneText) => `<xs:documentation>${xmlEscapedText(oneText)}</xs:documentation>`).join('')}</xs:annotation>`);
		// a comment's text is written verbatim: the source parsed, so it holds no '--'
		const commentMarkupOf = (textList) => textList.map((oneText) => `<!--${oneText}-->`).join('');

		const compositorText = ({ shape, ownerStableId }) => {
			const particleText = shape.particles
				.map((oneParticle) => {
					if (oneParticle.element !== undefined) {
						const elementNode = childrenOfKind(ownerStableId, 'Element').find((oneNode) => oneNode.properties.sequencePosition === oneParticle.element);
						return elementNode === undefined ? fault(`${ownerStableId}: no element at sequencePosition ${oneParticle.element}`) : `${commentMarkupOf(widenedList(consumed(elementNode).properties.precedingCommentList))}${declarationText({ declarationNode: elementNode, tag: 'element' })}`;
					}
					if (oneParticle.groupRef !== undefined) {
						const localName = localNameOf(oneParticle.groupRef);
						const groupNodeList = (referencedGroupListByOwner[ownerStableId] || []).filter((oneNode) => oneNode.properties.name === localName);
						const distinctNamespaceList = [...new Set(groupNodeList.map((oneNode) => oneNode.properties.targetNamespace))];
						if (distinctNamespaceList.length !== 1) {
							return fault(`${ownerStableId}: group reference '${oneParticle.groupRef}' matches ${distinctNamespaceList.length} referenced groups by name`);
						}
						return `<xs:group${attributeText([['ref', writtenQNameOf(`${distinctNamespaceList[0]}#${localName}`, ownerStableId)], ['minOccurs', oneParticle.minOccursAsWritten], ['maxOccurs', oneParticle.maxOccursAsWritten]])}/>`;
					}
					if (oneParticle.compositor !== undefined) {
						return compositorText({ shape: oneParticle, ownerStableId });
					}
					const wildcard = oneParticle.any;
					return `<xs:any${attributeText([['namespace', wildcard.namespaceAsWritten], ['processContents', wildcard.processContents], ['minOccurs', wildcard.minOccursAsWritten], ['maxOccurs', wildcard.maxOccursAsWritten]])}/>`;
				})
				.join('');
			return `<xs:${shape.compositor}${attributeText([['minOccurs', shape.minOccursAsWritten], ['maxOccurs', shape.maxOccursAsWritten]])}>${particleText}</xs:${shape.compositor}>`;
		};

		// a code's value: as carried, or the empty string when the walk says so (valueIsEmptyString);
		// neither is a fault, never a guess
		const codeValueOf = (codeNode) => {
			if (codeNode.properties.value !== undefined) {
				return codeNode.properties.value;
			}
			return codeNode.properties.valueIsEmptyString === true ? '' : fault(`${codeNode.stableId}: a code with no value and no valueIsEmptyString`);
		};

		// a type body: derivation (with its wrapper), compositor, attributes, codes
		const typeBodyText = ({ typeNode, isSimple }) => {
			const props = typeNode.properties;
			const shape = parsedJsonOrNull(props.contentModelShape);
			const facetByName = parsedJsonOrNull(props.facets) || {};
			const facetText = Object.keys(facetByName).map((oneFacetName) => `<xs:${oneFacetName} value="${xmlEscapedAttributeValue(facetByName[oneFacetName])}"/>`).join('');
			const codeText = childrenOfKind(typeNode.stableId, 'Code')
				.sort((left, right) => left.properties.codePosition - right.properties.codePosition)
				.map((oneCode) => `<xs:enumeration value="${xmlEscapedAttributeValue(codeValueOf(consumed(oneCode)))}">${annotationText(widenedList(oneCode.properties.documentationValueList))}</xs:enumeration>`)
				.join('');
			const attributeDeclarationText = childrenOfKind(typeNode.stableId, 'Attribute')
				.sort((left, right) => left.properties.sequencePosition - right.properties.sequencePosition)
				.map((oneAttribute) => declarationText({ declarationNode: consumed(oneAttribute), tag: 'attribute' }))
				.join('');
			const innerText = `${shape === null ? '' : compositorText({ shape, ownerStableId: typeNode.stableId })}${attributeDeclarationText}`;
			if (props.derivationVariety === undefined) {
				return isSimple ? fault(`${typeNode.stableId}: a simple type with no derivation`) : innerText;
			}
			const baseText = writtenQNameOf(props.baseTypeQName, typeNode.stableId);
			const derivationText = `<xs:${props.derivationVariety} base="${xmlEscapedAttributeValue(baseText)}">${annotationText(widenedList(props.derivationDocumentationValueList))}${facetText}${codeText}${innerText}</xs:${props.derivationVariety}>`;
			return isSimple ? derivationText : `<xs:${props.contentStyle}>${derivationText}</xs:${props.contentStyle}>`;
		};

		const anonymousTypeText = (declarationStableId) => {
			const anonymousNode = nodeByStableId[`${declarationStableId}/anon`];
			if (anonymousNode === undefined) {
				return '';
			}
			consumed(anonymousNode);
			const isSimple = kindByStableId[anonymousNode.stableId] !== 'AnonymousType';
			const tag = isSimple ? 'simpleType' : 'complexType';
			return `<xs:${tag}>${annotationText(widenedList(anonymousNode.properties.documentationValueList))}${typeBodyText({ typeNode: anonymousNode, isSimple })}</xs:${tag}>`;
		};

		// a local element, an attribute or a global element, as written
		const declarationText = ({ declarationNode, tag }) => {
			const props = declarationNode.properties;
			const attributePairList = [
				['name', props.name],
				['type', props.typeQName === undefined ? undefined : writtenQNameOf(props.typeQName, declarationNode.stableId)],
				['substitutionGroup', props.substitutionGroupQName === undefined ? undefined : writtenQNameOf(props.substitutionGroupQName, declarationNode.stableId)],
				['minOccurs', props.minOccursAsWritten],
				['maxOccurs', props.maxOccursAsWritten],
				['nillable', props.nillableAsWritten],
				['form', props.formAsWritten],
				['default', props.defaultAsWritten],
				['fixed', props.fixedAsWritten],
				['use', props.useAsWritten],
				['abstract', props.abstractAsWritten],
			];
			// every documentation string as written (phase F6: an empty one and a second one included)
			const innerText = `${annotationText(widenedList(props.documentationValueList))}${anonymousTypeText(declarationNode.stableId)}`;
			return innerText === '' ? `<xs:${tag}${attributeText(attributePairList)}/>` : `<xs:${tag}${attributeText(attributePairList)}>${innerText}</xs:${tag}>`;
		};

		const DEFINITION_TEXT_BY_KIND = {
			Type: (oneNode) => `<xs:complexType${attributeText([['name', oneNode.properties.name], ['abstract', oneNode.properties.abstractAsWritten]])}>${annotationText(widenedList(oneNode.properties.documentationValueList))}${typeBodyText({ typeNode: oneNode, isSimple: false })}</xs:complexType>`,
			CodeList: (oneNode) => `<xs:simpleType name="${xmlEscapedAttributeValue(oneNode.properties.name)}">${annotationText(widenedList(oneNode.properties.documentationValueList))}${typeBodyText({ typeNode: oneNode, isSimple: true })}</xs:simpleType>`,
			DataType: (oneNode) => `<xs:simpleType name="${xmlEscapedAttributeValue(oneNode.properties.name)}">${annotationText(widenedList(oneNode.properties.documentationValueList))}${typeBodyText({ typeNode: oneNode, isSimple: true })}</xs:simpleType>`,
			Group: (oneNode) => {
				const shape = parsedJsonOrNull(oneNode.properties.contentModelShape);
				return `<xs:group name="${xmlEscapedAttributeValue(oneNode.properties.name)}">${annotationText(widenedList(oneNode.properties.documentationValueList))}${shape === null ? '' : compositorText({ shape, ownerStableId: oneNode.stableId })}</xs:group>`;
			},
			GlobalElement: (oneNode) => declarationText({ declarationNode: oneNode, tag: 'element' }),
		};

		const placedList = importList.map((oneImport) => ({ documentPosition: oneImport.documentPosition, placedText: `<xs:import${attributeText([['namespace', oneImport.namespace], ['schemaLocation', oneImport.schemaLocation]])}/>` }));
		sourceNodeList
			.filter((oneNode) => oneNode.properties.sourceFileName === fileName && oneNode.properties.documentPosition !== undefined && DEFINITION_TEXT_BY_KIND[kindByStableId[oneNode.stableId]] !== undefined)
			.forEach((oneNode) => placedList.push({ documentPosition: oneNode.properties.documentPosition, placedText: DEFINITION_TEXT_BY_KIND[kindByStableId[oneNode.stableId]](consumed(oneNode)) }));
		// each schema-level annotation where it stood: after the import or definition it follows (phase F6)
		(parsedJsonOrNull(schemaFileNode.properties.fileAnnotationList) || []).forEach((oneAnnotation, annotationIndex) => {
			placedList.push({ documentPosition: oneAnnotation.afterDocumentPosition + (annotationIndex + 1) / FILE_ANNOTATION_POSITION_DIVISOR, placedText: annotationText(widenedList(oneAnnotation.documentationValueList)) });
		});
		placedList.sort((left, right) => left.documentPosition - right.documentPosition);
		// every comment outside a definition, where it stood (G20); an unknown placement is a fault, never a guess
		const fileCommentList = parsedJsonOrNull(schemaFileNode.properties.fileCommentList) || [];
		const commentTextListOf = (placementName, beforeSchemaChildIndex) => fileCommentList.filter((oneComment) => oneComment.placement === placementName && (beforeSchemaChildIndex === undefined || oneComment.beforeSchemaChildIndex === beforeSchemaChildIndex)).map((oneComment) => oneComment.text);
		const strangePlacementComment = fileCommentList.find((oneComment) => Object.values(COMMENT_PLACEMENT).indexOf(oneComment.placement) === -1 || (oneComment.placement === COMMENT_PLACEMENT.SCHEMA && !(Number.isInteger(oneComment.beforeSchemaChildIndex) && oneComment.beforeSchemaChildIndex >= 0 && oneComment.beforeSchemaChildIndex <= placedList.length)));
		if (strangePlacementComment !== undefined) {
			fault(`${schemaFileNode.stableId}: fileCommentList entry ${JSON.stringify(strangePlacementComment)} has no place: placement is one of ${Object.values(COMMENT_PLACEMENT).join(', ')}, and a '${COMMENT_PLACEMENT.SCHEMA}' comment names a schema child index from 0 to ${placedList.length}`);
		}
		const schemaChildText = placedList.map((onePlaced, placedIndex) => `${commentMarkupOf(commentTextListOf(COMMENT_PLACEMENT.SCHEMA, placedIndex))}${onePlaced.placedText}\n`).join('');

		const namespaceDeclarationText = Object.keys(prefixByNamespace).map((oneNamespace) => ` xmlns:${prefixByNamespace[oneNamespace]}="${xmlEscapedAttributeValue(oneNamespace)}"`).join('');
		const writtenSchemaAttributeNameOf = (oneName) => (NAMESPACED_ATTRIBUTE_NAME_RE.test(oneName) ? `${prefixByNamespace[NAMESPACED_ATTRIBUTE_NAME_RE.exec(oneName)[1]]}:${NAMESPACED_ATTRIBUTE_NAME_RE.exec(oneName)[2]}` : oneName);
		const schemaAttributeText = attributeText(Object.keys(schemaAttributeByName).map((oneName) => [writtenSchemaAttributeNameOf(oneName), schemaAttributeByName[oneName]]));
		fileTextByName[fileName] = `<?xml version="1.0" encoding="UTF-8"?>\n${commentMarkupOf(commentTextListOf(COMMENT_PLACEMENT.PROLOG))}<xs:schema${namespaceDeclarationText}${schemaAttributeText}>\n${schemaChildText}${commentMarkupOf(commentTextListOf(COMMENT_PLACEMENT.SCHEMA, placedList.length))}</xs:schema>\n${commentMarkupOf(commentTextListOf(COMMENT_PLACEMENT.EPILOG))}`;
	});

	if (faultText !== null) {
		return { fault: faultText };
	}
	const unconsumedFaultText = unconsumedSourceNodeFaultTextOf({ emittedCountBySourceNode, kindByStableId });
	if (unconsumedFaultText !== null) {
		return { fault: unconsumedFaultText };
	}
	return { fileTextByName, stats: { nodeCountByDisposition, schemaFileCount: schemaFileNodeList.length } };
};

// =====================================================================
// THE DIFF — values, not only keys (a changed attribute keeps its statementKey)
// =====================================================================

const diffStatementsOf = ({ sourceStatements, graphStatements }) => {
	const inventedList = [];
	const lostList = [];
	graphStatements.forEach((graphStatement, statementKey) => {
		if (!sourceStatements.has(statementKey)) {
			inventedList.push({ statementKey, statement: graphStatement });
		}
	});
	sourceStatements.forEach((sourceStatement, statementKey) => {
		if (!graphStatements.has(statementKey)) {
			lostList.push({ statementKey, statement: sourceStatement, lostReason: LOST_REASON.ABSENT_FROM_GRAPH, lostCategory: sourceStatement.explicitlyOmitted === true ? 'explicitlyOmitted' : 'contentGap' });
			return;
		}
		if (JSON.stringify(sourceStatement) !== JSON.stringify(graphStatements.get(statementKey))) {
			lostList.push({ statementKey, statement: sourceStatement, graphStatement: graphStatements.get(statementKey), lostReason: LOST_REASON.VALUE_DIFFERS, lostCategory: 'contentGap' });
		}
	});
	return { inventedList, lostList, matchedCount: sourceStatements.size - lostList.length };
};

// =====================================================================
// THE PAIR
// =====================================================================

const makeRoundTripPair = ({ labelPrefix }) => {
	if (typeof labelPrefix !== 'string' || labelPrefix.length === 0) {
		throw new Error(`${moduleName} REFUSED: makeRoundTripPair was given labelPrefix ${JSON.stringify(labelPrefix)} — the bundle's declared label prefix, never a guess`);
	}
	// the last regeneration, kept so the validator can write the regenerated files beside its verdict
	const lastRegeneration = { fileTextByName: null };

	const canonicalizeSource = ({ snapshotPath, verifiedFileList }, callback) => {
		const snapshotDirPath = fs.existsSync(snapshotPath) && fs.statSync(snapshotPath).isDirectory() ? snapshotPath : path.dirname(snapshotPath);
		const xsdRelativePathList = verifiedFileList.filter((oneRelativePath) => XSD_FILE_NAME_RE.test(oneRelativePath) && !DONOR_RELATIVE_PATH_RE.test(oneRelativePath)).sort(compareStrings);
		if (xsdRelativePathList.length === 0) {
			callback(`${moduleName} REFUSED: the verified snapshot ${snapshotDirPath} lists no .xsd file`);
			return;
		}
		const statements = new Map();
		const omittedCountByKind = {};
		const readNext = (fileIndex) => {
			if (fileIndex >= xsdRelativePathList.length) {
				callback('', { statements, stats: { xsdFileCount: xsdRelativePathList.length, omittedCountByKind, statementCount: statements.size } });
				return;
			}
			const relativePath = xsdRelativePathList[fileIndex];
			fs.readFile(path.join(snapshotDirPath, relativePath), 'utf8', (readError, xsdText) => {
				if (readError) {
					callback(`${moduleName}: reading ${relativePath} failed: ${readError.message}`);
					return;
				}
				const canonical = canonicalStatementsOfXsdText({ fileName: path.basename(relativePath), xsdText, includeOmitted: true });
				if (canonical.faultText !== undefined) {
					callback(`${moduleName}: the source ${relativePath} is not well-formed XML: ${canonical.faultText}`);
					return;
				}
				canonical.statementList.forEach((onePair) => statements.set(onePair[0], onePair[1]));
				Object.keys(canonical.omittedCountByKind).forEach((omittedKind) => {
					omittedCountByKind[omittedKind] = (omittedCountByKind[omittedKind] || 0) + canonical.omittedCountByKind[omittedKind];
				});
				readNext(fileIndex + 1);
			});
		};
		readNext(0);
	};

	const regenerateFromGraph = ({ reader }, callback) => {
		reader.readAll((readError, graph) => {
			if (readError) {
				callback(`${moduleName}: reading the graph failed: ${readError}`);
				return;
			}
			callback('', regenerateXsdTextByFileName({ nodes: graph.nodes, edges: graph.edges, labelPrefix }));
		});
	};

	const emitFromGraph = ({ reader }, callback) => {
		regenerateFromGraph({ reader }, (regenerateError, regenerated) => {
			if (regenerateError) {
				callback(regenerateError);
				return;
			}
			if (regenerated.fault !== undefined) {
				callback('', { fault: regenerated.fault });
				return;
			}
			const statements = new Map();
			const fileNameList = Object.keys(regenerated.fileTextByName).sort(compareStrings);
			for (let fileIndex = 0; fileIndex < fileNameList.length; fileIndex++) {
				const canonical = canonicalStatementsOfXsdText({ fileName: fileNameList[fileIndex], xsdText: regenerated.fileTextByName[fileNameList[fileIndex]], includeOmitted: false });
				if (canonical.faultText !== undefined) {
					callback('', { fault: `the regenerated ${fileNameList[fileIndex]} is not well-formed XML: ${canonical.faultText}` });
					return;
				}
				canonical.statementList.forEach((onePair) => statements.set(onePair[0], onePair[1]));
			}
			lastRegeneration.fileTextByName = regenerated.fileTextByName;
			callback('', { statements, stats: { ...regenerated.stats, regeneratedFileCount: fileNameList.length, statementCount: statements.size } });
		});
	};

	const diffStatements = ({ sourceStatements, graphStatements }, callback) => callback('', diffStatementsOf({ sourceStatements, graphStatements }));

	return { canonicalizeSource, emitFromGraph, diffStatements, semanticValidationLimit: SEMANTIC_VALIDATION_LIMIT, omissionDeclaration: OMISSION_DECLARATION, regenerateFromGraph, lastRegeneration };
};

module.exports = {
	makeRoundTripPair,
	canonicalStatementsOfXsdText,
	regenerateXsdTextByFileName,
	diffStatementsOf,
	GRAPH_LABEL_SUFFIX_DISPOSITION_TABLE,
	NODE_DISPOSITION,
	OMITTED_KIND,
	COMMENT_STATEMENT_TAG,
	COMMENT_PLACEMENT,
	OMISSION_DECLARATION,
	LOST_REASON,
	SEMANTIC_VALIDATION_LIMIT,
	DONOR_FOLDER_NAME,
	BORROWED_PROPERTY_NAME_LIST,
	moduleName,
};
