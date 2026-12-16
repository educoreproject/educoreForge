'use strict';

// What one MetaEd file says: readModelText({ text, fileName }) gives { fault, statementList }.
//
// It is a second reader beside the forge's, so that a mistake of the forge's reader shows. It knows
// no order of clauses: it goes from phrase to phrase, and each says something of the construct, the
// property or the option that was opened last.

const { makeUnitReader } = require('./makeUnitReader');
const phrases = require('./phrases.json');
const { splitUnits } = require('./splitUnits');
const { modelPlace, placeOfConstruct, placeOfOption } = require('./statementForms');
const { writePart } = require('./writePart');

const { constructTypeByPhrase, headerByPhrase, clauseByPhrase } = phrases;
const { memberByPhrase, componentByPhrase, propertyByPhrase } = phrases;

const openingsByConstructType = {
	domain: memberByPhrase,
	subdomain: memberByPhrase,
	interchange: componentByPhrase,
	interchangeExtension: componentByPhrase,
};
const tableFor = (constructType) => ({
	...clauseByPhrase,
	...(openingsByConstructType[constructType] || propertyByPhrase),
});

const splitName = (text) => {
	const [localName, namespaceName] = text.split('.').reverse();
	return { localName, namespaceName };
};

const boundPredicateList = ['minValue', 'maxValue'];
const decimalTypeList = ['decimal', 'sharedDecimal'];

const readModelText = ({ text, fileName }) => {
	const reader = makeUnitReader({ unitList: splitUnits({ text }), fileName });
	const partList = [];
	let construct;
	let openPart;

	const open = (part) => {
		openPart = { sayingList: [], ...part };
		partList.push(openPart);
		return openPart;
	};
	const say = (part, predicate, object) =>
		object !== undefined && part.sayingList.push({ predicate, object, lineNumber: reader.lineNumber() });

	// --------------------------------------------------
	// WHAT OPENS A PART

	const openConstruct = (firstType) => {
		const fullName = reader.take('word');
		const { localName, namespaceName } = splitName(fullName);
		const { typeEnd = '', predicate = 'extends', takes } = reader.takePhrase(headerByPhrase) || {};
		const constructType = `${firstType}${typeEnd}`;
		const place = placeOfConstruct({ constructType, constructName: localName });
		construct = open({ type: constructType, name: localName, place, ownerPlace: modelPlace });
		say(construct, 'declaredAs', constructType);
		say(construct, 'constructNamespace', namespaceName);
		if (takes) {
			say(construct, predicate, reader.take(takes));
		} else if (typeEnd) {
			say(construct, predicate, fullName);
		}
	};

	const openProperty = ({ propertyType, says = {} }) => {
		const fullName = reader.take('word');
		const { localName, namespaceName } = splitName(fullName);
		const isShared = propertyType.startsWith('shared');
		const ownName = reader.takePhrase({ named: true }) && reader.take('word');
		const property = open({
			...{ type: propertyType, owner: construct, localName: ownName || localName },
			leadsToName: isShared ? localName : ownName || localName,
		});
		say(property, ...(isShared ? ['sharedType', fullName] : ['propertyNamespace', namespaceName]));
		Object.entries(says).forEach(([predicate, object]) => say(property, predicate, object));
	};

	const openOption = () => {
		const optionText = reader.take('prose');
		const option = open({ place: placeOfOption({ ownerPlace: construct.place, optionText }), ownerPlace: construct.place });
		say(option, 'itemOf', construct.name);
		say(option, 'itemText', optionText);
		say(option, 'itemOrigin', construct.type === 'enumeration' ? 'enumerationItem' : 'mapTypeItem');
	};

	// --------------------------------------------------
	// WHAT IS SAID OF ONE

	const readMember = ({ componentKind }) => {
		const { localName, namespaceName } = splitName(reader.take('word'));
		const member = { memberName: localName, memberNamespace: namespaceName, componentKind };
		construct.sayingList.push({ member: { ...member, metaEdId: reader.takeIf('metaEdId') }, lineNumber: reader.lineNumber() });
	};

	const readMerge = () => {
		const sourcePath = reader.take('word');
		if (!reader.takePhrase({ with: true })) {
			reader.noteFault('with');
		}
		openPart.sayingList.push({ merge: { sourcePath, targetPath: reader.take('word') }, lineNumber: reader.lineNumber() });
	};

	const readClause = ({ says = {}, takes, predicate, ofConstruct }) => {
		const part = ofConstruct ? construct : openPart;
		Object.entries(says).forEach(([saidPredicate, object]) => say(part, saidPredicate, object));
		if (takes) {
			const isDecimalBound = boundPredicateList.includes(predicate) && decimalTypeList.includes(part.type);
			say(part, isDecimalBound ? `${predicate}Decimal` : predicate, reader.take(takes));
		}
	};

	const readerByOpening = { property: openProperty, option: openOption, member: readMember, merge: readMerge };

	// --------------------------------------------------
	// FROM PHRASE TO PHRASE

	while (!reader.isDone()) {
		const constructType = reader.takePhrase(constructTypeByPhrase);
		const entry = !constructType && construct && reader.takePhrase(tableFor(construct.type));
		const metaEdId = !constructType && !entry && construct ? reader.takeIf('metaEdId') : undefined;
		if (constructType) {
			openConstruct(constructType);
		} else if (entry) {
			(readerByOpening[entry.opens] || readClause)(entry);
		} else if (metaEdId) {
			say(openPart, 'metaEdId', metaEdId);
		} else {
			reader.noteFault('a MetaEd phrase');
		}
	}

	const statementList = partList.flatMap((part) => writePart({ part, fileName }));
	return { fault: reader.fault(), statementList };
};

module.exports = { readModelText };
