'use strict';

const { contentDigest } = require('./contentDigest');
const { findShapeFault } = require('../findShapeFault');
const { objectKeywordList } = require('./dereferencedKeywords.json');

const isObjectSchema = (shape) =>
	shape.type === 'object' || objectKeywordList.some((keywordName) => shape[keywordName] !== undefined);

// The publisher's tool replaced every reference by a copy of what it refers to. So a shape with the content of a component is
// a reference to it. Its title is no proof: some components carry another one's title. Beware of a component that says no more
// than { "type": "string" }: every plain text of its document would become a reference to it.
const makeRecognizeShape = ({ componentList }) => {
	const componentListByDigest = new Map();
	componentList.forEach((component) => {
		const digest = contentDigest({ shape: component.shape });
		componentListByDigest.set(digest, [...(componentListByDigest.get(digest) || []), component]);
	});

	// { kind }: 'component' (with the component), 'object' (a class of its own), 'plain', or 'fault' (with the fault)
	const recognizeShape = ({ shape, place }) => {
		const shapeFault = findShapeFault({ shape });
		if (shapeFault) {
			return { kind: 'fault', fault: `${place}: ${shapeFault}` };
		}
		const sameList = componentListByDigest.get(contentDigest({ shape })) || [];
		const [component] = sameList.length > 1 ? sameList.filter(({ schemaName }) => schemaName === shape.title) : sameList;
		if (component) {
			return { kind: 'component', component };
		}
		if (sameList.length > 1) {
			const nameText = sameList.map(({ schemaName }) => schemaName).join(', ');
			return { kind: 'fault', fault: `${place}: it has the content of ${nameText}, and its title names none of them` };
		}
		return { kind: isObjectSchema(shape) ? 'object' : 'plain' };
	};

	return recognizeShape;
};

module.exports = makeRecognizeShape;
