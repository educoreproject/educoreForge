'use strict';

// A definition of the graph as XSD text, with all that stands inside it. Which child goes where is in
// the node's contentModelShape, and in the positions of its children.
//
// Each node it writes goes into writtenIds. One that isn't there at the end stands nowhere in a file.

const { escapeText, writeTag, writeComment } = require('./writeXml');
const {
	tagByNodeKind,
	propertyByAttributeByNodeKind,
	qualifiedPropertyByAttributeByNodeKind,
} = require('./writtenProperties.json');

const localName = (writtenName) => writtenName.replace(/^[^:]*:/, '');
const byPosition = (propertyName) => (left, right) => left.propertyByName[propertyName] - right.propertyByName[propertyName];
const mapValues = (valueByName, change) =>
	Object.fromEntries(Object.entries(valueByName).map(([name, value]) => [name, change(value)]));

const writeAnnotation = (documentationValueList = []) =>
	documentationValueList.length === 0
		? ''
		: writeTag({
				tag: 'xs:annotation',
				// a tag in full even for an empty text
				inner: documentationValueList.map((text) => `<xs:documentation>${escapeText(text)}</xs:documentation>`).join(''),
			});

const writeOccurs = ({ minOccursAsWritten, maxOccursAsWritten }) => ({ minOccurs: minOccursAsWritten, maxOccurs: maxOccursAsWritten });

// writeName: '<namespace>#<name>' with the file's prefix. listGroups: the groups that a node refers to.
const makeDefinitionWriter = ({ listChildren, listGroups, writeName, writtenIds, faultList }) => {
	// --------------------------------------------------
	// THE CONTENT MODEL

	const writeGroupReference = ({ particle, owner }) => {
		const nameList = listGroups(owner)
			.filter(({ propertyByName }) => propertyByName.name === localName(particle.groupRef))
			.map(({ propertyByName }) => `${propertyByName.targetNamespace}#${propertyByName.name}`);
		const [groupName, ...otherNameList] = [...new Set(nameList)];
		if (!groupName || otherNameList.length > 0) {
			faultList.push(`${owner.stableId}: one group has to be its ${particle.groupRef}. It refers to ${nameList.length}`);
			return '';
		}
		return writeTag({ tag: 'xs:group', attributes: { ref: writeName(groupName), ...writeOccurs(particle) } });
	};

	const writeElementAt = ({ sequencePosition, owner }) => {
		const element = listChildren({ ...owner, nodeKind: 'localElement' }).find(
			({ propertyByName }) => propertyByName.sequencePosition === sequencePosition,
		);
		if (!element) {
			faultList.push(`${owner.stableId} has no element ${sequencePosition}`);
			return '';
		}
		return `${(element.propertyByName.precedingCommentList || []).map(writeComment).join('')}${writeNode(element)}`;
	};

	const writeParticle = ({ particle, owner }) => {
		if (particle.element !== undefined) {
			return writeElementAt({ sequencePosition: particle.element, owner });
		}
		if (particle.groupRef !== undefined) {
			return writeGroupReference({ particle, owner });
		}
		if (particle.any !== undefined) {
			const { namespaceAsWritten, processContents } = particle.any;
			return writeTag({ tag: 'xs:any', attributes: { namespace: namespaceAsWritten, processContents, ...writeOccurs(particle.any) } });
		}
		return writeCompositor({ shape: particle, owner });
	};

	const writeCompositor = ({ shape, owner }) =>
		writeTag({
			tag: `xs:${shape.compositor}`,
			attributes: writeOccurs(shape),
			inner: shape.particles.map((particle) => writeParticle({ particle, owner })).join(''),
		});

	// --------------------------------------------------
	// WHAT STANDS INSIDE A TYPE

	const writeChildren = ({ owner, nodeKind, positionName }) =>
		listChildren({ ...owner, nodeKind }).sort(byPosition(positionName)).map(writeNode).join('');

	const writeBody = (owner) => {
		const { contentModelShape, baseTypeQName, derivationVariety, contentStyle, facets, derivationDocumentationValueList } =
			owner.propertyByName;
		const memberText = [
			contentModelShape ? writeCompositor({ shape: JSON.parse(contentModelShape), owner }) : '',
			writeChildren({ owner, nodeKind: 'attribute', positionName: 'sequencePosition' }),
		].join('');
		if (!derivationVariety) {
			return memberText;
		}
		const facetText = Object.entries(JSON.parse(facets || '{}')).map(([facetName, value]) =>
			writeTag({ tag: `xs:${facetName}`, attributes: { value } }),
		);
		const derivationText = writeTag({
			tag: `xs:${derivationVariety}`,
			attributes: { base: baseTypeQName && writeName(baseTypeQName) },
			inner: [
				writeAnnotation(derivationDocumentationValueList),
				...facetText,
				writeChildren({ owner, nodeKind: 'code', positionName: 'codePosition' }),
				memberText,
			].join(''),
		});
		return contentStyle ? writeTag({ tag: `xs:${contentStyle}`, inner: derivationText }) : derivationText;
	};

	// The type without a name that a declaration has in it.
	const writeInlineType = (owner) =>
		['anonymousType', 'codeList', 'dataType']
			.flatMap((nodeKind) => listChildren({ ...owner, nodeKind }))
			.map(writeNode)
			.join('');

	// --------------------------------------------------
	// ONE NODE

	const writeNode = (node) => {
		const { stableId, nodeKind, propertyByName } = node;
		writtenIds.add(stableId);
		const attributes = {
			...mapValues(propertyByAttributeByNodeKind[nodeKind], (propertyName) => propertyByName[propertyName]),
			...mapValues(qualifiedPropertyByAttributeByNodeKind[nodeKind] || {}, (propertyName) =>
				propertyByName[propertyName] && writeName(propertyByName[propertyName]),
			),
			// a property can't be empty, so an empty code says it is
			...(propertyByName.valueIsEmptyString && { value: '' }),
		};
		const inner = [
			writeAnnotation(propertyByName.documentationValueList),
			writeBody(node),
			writeInlineType(node),
		].join('');
		return writeTag({ tag: `xs:${tagByNodeKind[nodeKind]}`, attributes, inner });
	};

	return { writeNode };
};

module.exports = { makeDefinitionWriter, writeAnnotation };
