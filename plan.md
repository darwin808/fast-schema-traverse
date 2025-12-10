https://github.com/epoberezkin/json-schema-traverse

i want to build this in more optimize waye 2x speed and less memory

this is an npm package, i want a drop in replacement all exisiting api should work

so user will download our package instead of that old one

already ask opus here its suggestion

const SCHEMA_KEYWORDS = new Set([
'properties', 'patternProperties', 'additionalProperties',
'items', 'additionalItems', 'contains',
'allOf', 'anyOf', 'oneOf', 'not',
'if', 'then', 'else',
'$defs', 'definitions'
]);

function traverse(schema, opts) {
const cb = typeof opts === 'function' ? opts : opts.cb;
const pre = cb?.pre ?? cb;
const post = cb?.post;

// Iterative with explicit stack instead of recursion
const stack = [{ schema, pointer: '', parent: null, key: '', root: schema }];
// ...
}
