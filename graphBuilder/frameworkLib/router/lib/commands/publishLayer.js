'use strict';

// Publishes a person's mapping set as a version of a mapping layer.

const moduleFunction =
	({ toolByName }) =>
	({ layerName, versionTag, sssomFile, layerDeclarationFile, dryRun }, callback) => {
		toolByName.publishing.run({ actionName: 'publishLayer', layerName, versionTag, sssomFilePath: sssomFile, layerDeclarationFilePath: layerDeclarationFile, dryRun }, callback);
	};

module.exports = moduleFunction;
