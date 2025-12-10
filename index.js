'use strict';

// Keyword type enumeration for fast dispatch
const KEYWORD_TYPE = {
  SKIP: 0,      // Keywords to skip (not schemas)
  SINGLE: 1,    // Single schema keywords
  ARRAY: 2,     // Array of schemas keywords
  PROPS: 3      // Object with named schemas
};

// Unified keyword classification map for O(1) lookup
const KEYWORD_MAP = new Map([
  // Type 3: propsKeywords (objects with named schemas)
  ['properties', 3],
  ['patternProperties', 3],
  ['definitions', 3],
  ['$defs', 3],
  ['dependencies', 3],

  // Type 2: arrayKeywords (arrays of schemas)
  ['allOf', 2],
  ['anyOf', 2],
  ['oneOf', 2],

  // Type 1: keywords containing single schemas
  ['additionalItems', 1],
  ['items', 1],
  ['contains', 1],
  ['additionalProperties', 1],
  ['propertyNames', 1],
  ['not', 1],
  ['if', 1],
  ['then', 1],
  ['else', 1],

  // Type 0: skipKeywords (not schemas, just validation rules)
  ['default', 0],
  ['enum', 0],
  ['const', 0],
  ['required', 0],
  ['maximum', 0],
  ['minimum', 0],
  ['exclusiveMaximum', 0],
  ['exclusiveMinimum', 0],
  ['multipleOf', 0],
  ['maxLength', 0],
  ['minLength', 0],
  ['pattern', 0],
  ['format', 0],
  ['maxItems', 0],
  ['minItems', 0],
  ['uniqueItems', 0],
  ['maxProperties', 0],
  ['minProperties', 0]
]);

// Escape cache for JSON Pointer segments (bounded to prevent memory leak)
const escapeCache = new Map();
const MAX_CACHE_SIZE = 10000;

// Object pool for stack frames (reuse up to 100 frames)
const framePool = [];
const MAX_POOL_SIZE = 100;

// Helper: Escape JSON Pointer segment per RFC 6901
function escapeJsonPtr(str) {
  if (typeof str === 'number') return String(str);

  let escaped = escapeCache.get(str);
  if (escaped === undefined) {
    // ~ must be escaped first as ~0, then / as ~1
    escaped = str.replace(/~/g, '~0').replace(/\//g, '~1');
    if (escapeCache.size < MAX_CACHE_SIZE) {
      escapeCache.set(str, escaped);
    }
  }
  return escaped;
}

// Helper: Get frame from pool or create new one
function getFrame() {
  return framePool.pop() || {
    schema: null,
    ptr: '',
    parentPtr: null,
    parentKey: null,
    parentSchema: null,
    keyIndex: null,
    phase: 0
  };
}

// Helper: Return frame to pool
function releaseFrame(frame) {
  if (framePool.length < MAX_POOL_SIZE) {
    // Reset frame for reuse
    frame.schema = null;
    frame.ptr = '';
    frame.parentPtr = null;
    frame.parentKey = null;
    frame.parentSchema = null;
    frame.keyIndex = null;
    frame.phase = 0;
    framePool.push(frame);
  }
}

// Helper: No-op function
function noop() {}

// Main traverse function - optimized iterative implementation
function traverse(schema, opts, cb) {
  // Support legacy API: traverse(schema, callback)
  if (typeof opts === 'function') {
    cb = opts;
    opts = { cb: cb };
  }

  opts = opts || {};
  cb = opts.cb || cb;

  // Normalize callback to {pre, post} format
  let pre, post;
  if (typeof cb === 'function') {
    pre = cb;
    post = noop;
  } else if (cb) {
    pre = cb.pre || cb;
    post = cb.post || noop;
  } else {
    return; // No callback provided
  }

  const allKeys = opts.allKeys;
  const rootSchema = schema;

  // Initialize explicit stack with root frame
  const stack = [];
  const rootFrame = getFrame();
  rootFrame.schema = schema;
  rootFrame.ptr = '';
  rootFrame.parentPtr = undefined;
  rootFrame.parentKey = undefined;
  rootFrame.parentSchema = undefined;
  rootFrame.keyIndex = undefined;
  rootFrame.phase = 0;
  stack.push(rootFrame);

  // Iterative traversal with explicit stack
  while (stack.length > 0) {
    const frame = stack.pop();

    if (frame.phase === 0) {
      // Pre-order: invoke pre callback
      if (frame.schema && typeof frame.schema === 'object' && !Array.isArray(frame.schema)) {
        pre(
          frame.schema,
          frame.ptr,
          rootSchema,
          frame.parentPtr,
          frame.parentKey,
          frame.parentSchema,
          frame.keyIndex
        );

        // Schedule post-order callback if needed
        if (post !== noop) {
          frame.phase = 2;
          stack.push(frame);
        }

        // Process children based on keyword type
        for (const key in frame.schema) {
          const value = frame.schema[key];
          const keywordType = KEYWORD_MAP.get(key);

          if (keywordType === KEYWORD_TYPE.PROPS) {
            // Type 3: Object with named schemas (properties, definitions, etc.)
            if (value && typeof value === 'object' && !Array.isArray(value)) {
              for (const prop in value) {
                const childFrame = getFrame();
                childFrame.schema = value[prop];
                childFrame.ptr = frame.ptr + '/' + key + '/' + escapeJsonPtr(prop);
                childFrame.parentPtr = frame.ptr;
                childFrame.parentKey = key;
                childFrame.parentSchema = frame.schema;
                childFrame.keyIndex = prop;
                childFrame.phase = 0;
                stack.push(childFrame);
              }
            }
          } else if (keywordType === KEYWORD_TYPE.ARRAY) {
            // Type 2: Array of schemas (allOf, anyOf, oneOf)
            // Also handles 'items' when it's an array (tuple validation)
            if (Array.isArray(value)) {
              // Push in reverse order so they pop in correct order
              for (let i = value.length - 1; i >= 0; i--) {
                const childFrame = getFrame();
                childFrame.schema = value[i];
                childFrame.ptr = frame.ptr + '/' + key + '/' + i;
                childFrame.parentPtr = frame.ptr;
                childFrame.parentKey = key;
                childFrame.parentSchema = frame.schema;
                childFrame.keyIndex = i;
                childFrame.phase = 0;
                stack.push(childFrame);
              }
            } else if (key === 'items' && value && typeof value === 'object') {
              // Special case: 'items' as single schema
              const childFrame = getFrame();
              childFrame.schema = value;
              childFrame.ptr = frame.ptr + '/' + key;
              childFrame.parentPtr = frame.ptr;
              childFrame.parentKey = key;
              childFrame.parentSchema = frame.schema;
              childFrame.keyIndex = undefined;
              childFrame.phase = 0;
              stack.push(childFrame);
            }
          } else if (keywordType === KEYWORD_TYPE.SINGLE) {
            // Type 1: Single schema keywords
            if (value && typeof value === 'object' && !Array.isArray(value)) {
              const childFrame = getFrame();
              childFrame.schema = value;
              childFrame.ptr = frame.ptr + '/' + key;
              childFrame.parentPtr = frame.ptr;
              childFrame.parentKey = key;
              childFrame.parentSchema = frame.schema;
              childFrame.keyIndex = undefined;
              childFrame.phase = 0;
              stack.push(childFrame);
            }
          } else if (keywordType === KEYWORD_TYPE.SKIP) {
            // Type 0: Skip these keywords (not schemas)
            continue;
          } else if (allKeys) {
            // Unknown keyword with allKeys option: traverse it
            if (value && typeof value === 'object' && !Array.isArray(value)) {
              const childFrame = getFrame();
              childFrame.schema = value;
              childFrame.ptr = frame.ptr + '/' + key;
              childFrame.parentPtr = frame.ptr;
              childFrame.parentKey = key;
              childFrame.parentSchema = frame.schema;
              childFrame.keyIndex = undefined;
              childFrame.phase = 0;
              stack.push(childFrame);
            }
          }
        }

        // If no post callback, release frame immediately
        if (post === noop) {
          releaseFrame(frame);
        }
      } else {
        // Not an object or is an array - release frame
        releaseFrame(frame);
      }
    } else if (frame.phase === 2) {
      // Post-order: invoke post callback
      post(
        frame.schema,
        frame.ptr,
        rootSchema,
        frame.parentPtr,
        frame.parentKey,
        frame.parentSchema,
        frame.keyIndex
      );
      releaseFrame(frame);
    }
  }
}

// Static properties for backward compatibility
traverse.keywords = {
  additionalItems: true,
  items: true,
  contains: true,
  additionalProperties: true,
  propertyNames: true,
  not: true,
  if: true,
  then: true,
  else: true
};

traverse.arrayKeywords = {
  items: true,
  allOf: true,
  anyOf: true,
  oneOf: true
};

traverse.propsKeywords = {
  $defs: true,
  definitions: true,
  properties: true,
  patternProperties: true,
  dependencies: true
};

traverse.skipKeywords = {
  default: true,
  enum: true,
  const: true,
  required: true,
  maximum: true,
  minimum: true,
  exclusiveMaximum: true,
  exclusiveMinimum: true,
  multipleOf: true,
  maxLength: true,
  minLength: true,
  pattern: true,
  format: true,
  maxItems: true,
  minItems: true,
  uniqueItems: true,
  maxProperties: true,
  minProperties: true
};

module.exports = traverse;
