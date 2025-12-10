export interface SchemaObject {
  $id?: string;
  $schema?: string;
  [key: string]: any;
}

export type Callback = (
  schema: SchemaObject,
  jsonPointer: string,
  rootSchema: SchemaObject,
  parentJsonPointer?: string,
  parentKeyword?: string,
  parentSchema?: SchemaObject,
  indexOrProp?: string | number
) => void;

export interface TraverseOptions {
  allKeys?: boolean;
  cb: Callback | {
    pre?: Callback;
    post?: Callback;
  };
}

export interface Traverse {
  (schema: SchemaObject, options: TraverseOptions, callback?: Callback): void;
  (schema: SchemaObject, callback: Callback): void;

  keywords: {
    [key: string]: boolean;
  };

  arrayKeywords: {
    [key: string]: boolean;
  };

  propsKeywords: {
    [key: string]: boolean;
  };

  skipKeywords: {
    [key: string]: boolean;
  };
}

declare const traverse: Traverse;
export default traverse;
