'use strict';

// The permanent ID of a construct, and where it is in the source.
//
// The type is part of the ID, because an extension has the name of what it extends.

const stableIdOfConstruct = ({ constructType, constructName }) => `edfi:${constructType}/${constructName}`;

const placeOf = ({ sourceFileRelativePath, sourceLineNumber }) => `${sourceFileRelativePath}, line ${sourceLineNumber}`;

module.exports = { stableIdOfConstruct, placeOf };
