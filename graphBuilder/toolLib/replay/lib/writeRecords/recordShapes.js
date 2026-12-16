'use strict';

// The forms that all records and their edges have.

const makeRef = (label, propertyName) => (propertyValue) => ({ label, propertyName, propertyValue });

// records and content alike are found this way. Only the passport has no stableId
const refOfStableId = makeRef('ForgedNode', 'stableId');
const passportRef = makeRef('GraphProvenance', 'passportKey')('graphProvenance');

const makeRecord = ({ label, stableId, propertyByName }) => ({
	recordRef: refOfStableId(stableId),
	labels: ['ForgedNode', label, 'GraphMeta'],
	propertyByName: { ...propertyByName, _id: stableId },
});

const makeRecordEdge = ({ edgeType, fromRef, toRef }) => ({
	...{ edgeType, fromRef, toRef },
	propertyByName: { provenanceTier: 'structural' },
});

// a field without a value is a field that is absent
const withoutEmpty = (table) =>
	Object.fromEntries(Object.entries(table).filter(([, oneValue]) => ![undefined, null, ''].includes(oneValue)));

module.exports = { makeRef, refOfStableId, passportRef, makeRecord, makeRecordEdge, withoutEmpty };
