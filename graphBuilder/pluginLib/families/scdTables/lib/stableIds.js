'use strict';

// The permanent IDs, made of the names in the tables:
//
//     xyz:Shape/kind/vocab/round        xyz:namespace:abc

const makeStableIds = ({ stableIdPrefix }) => {
	const forClass = ({ className }) => `${stableIdPrefix}${className}`;
	const forProperty = ({ className, propertyName }) => `${forClass({ className })}/${propertyName}`;
	const forOptionSet = ({ className, propertyName }) => `${forProperty({ className, propertyName })}/vocab`;
	const forOptionValue = ({ className, propertyName, valueName }) =>
		`${forOptionSet({ className, propertyName })}/${valueName}`;
	const forNamespace = ({ namespacePrefix }) => `${stableIdPrefix}namespace:${namespacePrefix}`;

	return { forClass, forProperty, forOptionSet, forOptionValue, forNamespace };
};

module.exports = makeStableIds;
