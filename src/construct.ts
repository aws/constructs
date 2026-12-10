import type { IDependable } from './dependency';
import { Dependable } from './dependency';
import type { MetadataEntry } from './metadata';
import type { IMixin } from './mixin';
import { ADDR_SEP, addressOf } from './private/node-addr';
import { captureStackTrace } from './private/stack-trace';

const CONSTRUCT_SYM = Symbol.for('constructs.Construct');

/**
 * Represents a construct.
 */
export interface IConstruct extends IDependable {
  /**
   * The tree node.
   */
  readonly node: Node;

  /**
   * Applies one or more mixins to this construct.
   *
   * Mixins are applied in order. The list of constructs is captured at the
   * start of the call, so constructs added by a mixin will not be visited.
   *
   * @param mixins The mixins to apply
   * @returns This construct for chaining
   */
  with(...mixins: IMixin[]): IConstruct;
}

/**
 * Represents the construct node in the scope tree.
 */
export class Node {
  /**
   * Separator used to delimit construct path components.
   */
  public static readonly PATH_SEP = '/';

  /**
   * Returns the node associated with a construct.
   * @param construct the construct
   *
   * @deprecated use `construct.node` instead
   */
  public static of(construct: IConstruct): Node {
    return construct.node;
  }

  /**
   * Returns the scope in which this construct is defined.
   *
   * The value is `undefined` at the root of the construct scope tree.
   */
  public readonly scope?: IConstruct;

  /**
   * The id of this construct within the current scope.
   *
   * This is a scope-unique id. To obtain an id that reflects the full location
   * of this construct in the tree, use `path` or `addr`.
   */
  public readonly id: string;

  /**
   * The full, absolute path of this construct in the tree.
   *
   * Components are separated by '/'.
   */
  public readonly path: string;

  private _locked = false; // if this is "true", addChild will fail
  private _children: { [id: string]: IConstruct } | undefined;
  private _context: { [key: string]: any } | undefined;
  private _metadata: Array<MetadataEntry> | undefined;
  private _dependencies: Set<IDependable> | undefined;
  private _defaultChild: IConstruct | undefined;
  private _validations: Array<IValidation> | undefined;
  private _addr?: string; // cache
  private _scopes: readonly IConstruct[];


  public constructor(private readonly host: Construct, scope: IConstruct, id: string) {
    id = id ?? ''; // if undefined, convert to empty string

    this.id = sanitizeId(id);
    this.scope = scope;

    if (scope && !this.id) {
      throw new Error('Only root constructs may have an empty ID');
    }

    if (scope) {
      scope.node.addChild(host, this.id);
      this.path = scope.node.path ? `${scope.node.path}${Node.PATH_SEP}${this.id}` : this.id;
      this._scopes = [...scope.node._scopes, this.host];
    } else {
      this.path = this.id;
      this._scopes = [this.host];
    }
  }

  /**
   * All parent scopes of this construct.
   *
   * @returns a list of parent scopes. The last element in the list will always
   * be the current construct and the first element will be the root of the
   * tree.
   */
  public get scopes(): IConstruct[] {
    // Needs to return a copy to make sure callers can't accidentally mutate
    // internal state. jsii doesn't support ReadonlyArray.
    return [...this._scopes];
  }

  /**
   * An opaque, deterministic address for this construct, derived from its path.
   *
   * The address is a 42 character string: the prefix "c8" followed by 40
   * lowercase hexadecimal characters (0-9a-f). It is a SHA-1 over the ids of
   * the constructs on the path from the root of the tree down to this
   * construct.
   *
   * To enable refactoring of construct trees, constructs with the ID `Default`
   * are excluded from the calculation. Within a tree, `a/Default/b` and `a/b`
   * have the same address.
   *
   * This means the address is *not* guaranteed to identify a construct uniquely:
   *
   * - Any construct whose path is made up of the same ids has the same address.
   *   Two trees that are shaped alike therefore hand out the same addresses.
   * - As described above, a construct under a `Default` scope has the same
   *   address as its counterpart outside of that scope.
   * - The digest is of fixed width, so even distinct paths can in principle hash
   *   to the same address. SHA-1 in particular is no longer collision resistant.
   *
   * Use an address to derive stable, deterministic names from the location of a
   * construct in the tree. Do not use it as the identity of a construct:
   * instead, compare construct instances or use the `path`.
   *
   * @example c83a2846e506bcc5f10682b564084bca2d275709ee
   */
  public get addr(): string {
    if (!this._addr) {
      this._addr = addressOf(this._scopes.map(c => c.node.id));
    }

    return this._addr;
  }

  /**
   * Return a direct child by id, or undefined
   *
   * @param id Identifier of direct child
   * @returns the child if found, or undefined
   */
  public tryFindChild(id: string): IConstruct | undefined {
    return this._children?.[sanitizeId(id)];
  }

  /**
   * Return a direct child by id
   *
   * Throws an error if the child is not found.
   *
   * @param id Identifier of direct child
   * @returns Child with the given id.
   */
  public findChild(id: string): IConstruct {
    const ret = this.tryFindChild(id);
    if (!ret) {
      throw new Error(`No child with id: '${id}'`);
    }
    return ret;
  }

  /**
   * Returns the child construct that has the id `Default` or `Resource`.
   * This is usually the construct that provides the bulk of the underlying functionality.
   * Useful for modifications of the underlying construct that are not available at the higher levels.
   *
   * @throws if there is more than one child
   * @returns a construct or undefined if there is no default child
   */
  public get defaultChild(): IConstruct | undefined {
    if (this._defaultChild !== undefined) {
      return this._defaultChild;
    }

    const resourceChild = this.tryFindChild('Resource');
    const defaultChild = this.tryFindChild('Default');
    if (resourceChild && defaultChild) {
      throw new Error(`Cannot determine default child for ${this.path}. There is both a child with id "Resource" and id "Default"`);
    }

    return defaultChild || resourceChild;
  }

  /**
   * Override the defaultChild property.
   *
   * This should only be used in the cases where the correct
   * default child is not named 'Resource' or 'Default' as it
   * should be.
   *
   * If you set this to undefined, the default behavior of finding
   * the child named 'Resource' or 'Default' will be used.
   */
  public set defaultChild(value: IConstruct | undefined) {
    this._defaultChild = value;
  }

  /**
   * All direct children of this construct.
   */
  public get children() {
    return Object.values(this._children ?? {});
  }

  /**
   * Return this construct and all of its children in the given order
   */
  public findAll(order: ConstructOrder = ConstructOrder.PREORDER): IConstruct[] {
    const ret = new Array<IConstruct>();
    visit(this.host);
    return ret;

    function visit(c: IConstruct) {
      if (order === ConstructOrder.PREORDER) {
        ret.push(c);
      }

      for (const child of c.node.children) {
        visit(child);
      }

      if (order === ConstructOrder.POSTORDER) {
        ret.push(c);
      }
    }
  }

  /**
   * This can be used to set contextual values.
   * Context must be set before any children are added, since children may consult context info during construction.
   * If the key already exists, it will be overridden.
   * @param key The context key
   * @param value The context value
   */
  public setContext(key: string, value: any) {
    if (this.children.length > 0) {
      const names = this.children.map(c => c.node.id);
      throw new Error('Cannot set context after children have been added: ' + names.join(','));
    }
    if (!this._context) {
      // null prototype, so keys such as "toString" or "constructor" are not
      // mistaken for inherited properties
      this._context = Object.create(null) as { [key: string]: any };
    }
    this._context[key] = value;
  }

  /**
   * Retrieves a value from tree context if present. Otherwise, would throw an error.
   *
   * Context is usually initialized at the root, but can be overridden at any point in the tree.
   *
   * @param key The context key
   * @returns The context value or throws error if there is no context value for this key
   */
  public getContext(key: string): any {
    const value = this._context?.[key];

    if (value !== undefined) { return value; }

    if (value === undefined && !this.scope?.node) {
      throw new Error(`No context value present for ${key} key`);
    }

    return this.scope && this.scope.node.getContext(key);
  }

  /**
   * Retrieves the all context of a node from tree context.
   *
   * Context is usually initialized at the root, but can be overridden at any point in the tree.
   *
   * @param defaults Any keys to override the retrieved context
   * @returns The context object or an empty object if there is discovered context
   */
  public getAllContext(defaults?: object): any {
    const ret = { ...defaults };
    for (const scope of this._scopes) {
      Object.assign(ret, scope.node._context);
    }
    return ret;
  }

  /**
   * Retrieves a value from tree context.
   *
   * Context is usually initialized at the root, but can be overridden at any point in the tree.
   *
   * @param key The context key
   * @returns The context value or `undefined` if there is no context value for this key.
   */
  public tryGetContext(key: string): any {
    const value = this._context?.[key];
    if (value !== undefined) { return value; }

    return this.scope && this.scope.node.tryGetContext(key);
  }

  /**
   * An immutable array of metadata objects associated with this construct.
   * This can be used, for example, to implement support for deprecation notices, source mapping, etc.
   */
  public get metadata() {
    return [...this._metadata ?? []];
  }

  /**
   * Adds a metadata entry to this construct.
   * Entries are arbitrary values and will also include a stack trace to allow tracing back to
   * the code location for when the entry was added. It can be used, for example, to include source
   * mapping in CloudFormation templates to improve diagnostics.
   * Note that construct metadata is not the same as CloudFormation resource metadata and is never written to the CloudFormation template.
   * The metadata entries are written to the Cloud Assembly Manifest if the `treeMetadata` property is specified in the props of the App that contains this Construct.
   *
   * @param type a string denoting the type of metadata
   * @param data the value of the metadata (can be a Token). If null/undefined, metadata will not be added.
   * @param options options
   */
  public addMetadata(type: string, data: any, options: MetadataOptions = { }): void {
    if (data == null) {
      return;
    }

    const node = this;
    function getTrace() {
      if (options.stackTraceOverride && options.stackTraceOverride.length > 0) {
        return options.stackTraceOverride;
      }
      const shouldTrace = options.stackTrace ?? false;
      return shouldTrace ? captureStackTrace(options.traceFromFunction ?? node.addMetadata) : undefined;
    }

    if (!this._metadata) {
      this._metadata = [];
    }
    this._metadata.push({ type, data, trace: getTrace() });
  }

  /**
   * Returns the root of the construct tree.
   * @returns The root of the construct tree.
   */
  public get root() {
    return this._scopes[0];
  }

  /**
   * Returns true if this construct or the scopes in which it is defined are
   * locked.
   */
  public get locked() {
    if (this._locked) {
      return true;
    }

    if (this.scope && this.scope.node.locked) {
      return true;
    }

    return false;
  }

  /**
   * Add an ordering dependency on a Dependable (a construct or set of constructs)
   *
   * It is up to the target document language to decide what an ordering
   * relationship means and how it should be rendered; for example, in the AWS
   * CDK for CloudFormation it means a dependency from every resource in scope
   * of the current construct to every resource in scope of the target set
   * of constructs, that get realized as either stack dependencies or
   * `DependsOn` relationships in the synthesized template.
   *
   * `IDependable` is a marker interface that indicates that a class has used
   * `Dependable.implement()` to implement the `IDependable` interface. It
   * can be used to make the target object represent more than one set of
   * constructs at a time. For example, a `DependencyGroup` uses this
   * interface to represent an explicit list of 0 or more constructs that should
   * be involved in the dependency relationship.
   */
  public addDependency(...deps: IDependable[]) {
    if (!this._dependencies) {
      this._dependencies = new Set();
    }
    for (const d of deps) {
      this._dependencies.add(d);
    }
  }

  /**
   * Remove an ordering dependency on a Dependenable (a construct or set of constructs)
   *
   * This removes any dependency added using `node.addDependency()`. It must
   * use the exact same object that was involved in the `addDependency()` call.
   */
  public removeDependency(...deps: IDependable[]) {
    if (!this._dependencies) {
      this._dependencies = new Set();
    }
    for (const d of deps) {
      this._dependencies.delete(d);
    }
  }

  /**
   * Constructs that this construct depends on directly
   *
   * This expands the sets of `Dependables` to the set of `Constructs` that they
   * represent.
   */
  public get dependencies(): IConstruct[] {
    const result = new Array<IConstruct>();
    if (this._dependencies) {
      for (const dep of this._dependencies) {
        for (const root of Dependable.of(dep).dependencyRoots) {
          result.push(root);
        }
      }
    }
    return result;
  }

  /**
   * Remove the child with the given name, if present.
   *
   * @returns Whether a child with the given name was deleted.
   */
  public tryRemoveChild(childName: string): boolean {
    if (!this._children || !(childName in this._children)) { return false; }
    delete this._children[childName];
    return true;
  }

  /**
   * Adds a validation to this construct.
   *
   * When `node.validate()` is called, the `validate()` method will be called on
   * all validations and all errors will be returned.
   *
   * @param validation The validation object
   */
  public addValidation(validation: IValidation) {
    if (!this._validations) {
      this._validations = [];
    }
    this._validations.push(validation);
  }

  /**
   * Validates this construct.
   *
   * Invokes the `validate()` method on all validations added through
   * `addValidation()`.
   *
   * @returns an array of validation error messages associated with this
   * construct.
   */
  public validate(): string[] {
    return (this._validations ?? []).flatMap(v => v.validate());
  }

  /**
   * Locks this construct from allowing more children to be added. After this
   * call, no more children can be added to this construct or to any children.
   */
  public lock() {
    this._locked = true;
  }

  /**
   * Applies one or more mixins to this construct.
   *
   * Mixins are applied in order. The list of constructs is captured at the
   * start of the call, so constructs added by a mixin will not be visited.
   * Use multiple `with()` calls if subsequent mixins should apply to added
   * constructs.
   *
   * @param mixins The mixins to apply
   * @returns This construct for chaining
   */
  public with(...mixins: IMixin[]): IConstruct {
    const allConstructs = this.findAll();
    for (const mixin of mixins) {
      for (const construct of allConstructs) {
        if (mixin.supports(construct)) {
          mixin.applyTo(construct);
        }
      }
    }
    return this.host;
  };

  /**
   * Adds a child construct to this node.
   *
   * @param child The child construct
   * @param childName The type name of the child construct.
   * @returns The resolved path part name of the child
   */
  private addChild(child: Construct, childName: string) {
    if (this.locked) {

      // special error if root is locked
      if (!this.path) {
        throw new Error('Cannot add children during synthesis');
      }

      throw new Error(`Cannot add children to "${this.path}" during synthesis`);
    }

    if (!this._children) {
      // null prototype, so ids such as "toString" or "constructor" are not
      // mistaken for inherited properties
      this._children = Object.create(null) as { [id: string]: IConstruct };
    }

    if (this._children[childName]) {
      const name = this.id ?? '';
      const typeName = this.host.constructor.name;
      throw new Error(`There is already a Construct with name '${childName}' in ${typeName}${name.length > 0 ? ' [' + name + ']' : ''}`);
    }

    this._children[childName] = child;
  }
}

/**
 * Represents the building block of the construct graph.
 *
 * All constructs besides the root construct must be created within the scope of
 * another construct.
 */
export class Construct implements IConstruct {
  /**
   * Checks if `x` is a construct.
   *
   * Use this method instead of `instanceof` to properly detect `Construct`
   * instances, even when the construct library is symlinked.
   *
   * Explanation: in JavaScript, multiple copies of the `constructs` library on
   * disk are seen as independent, completely different libraries. As a
   * consequence, the class `Construct` in each copy of the `constructs` library
   * is seen as a different class, and an instance of one class will not test as
   * `instanceof` the other class. `npm install` will not create installations
   * like this, but users may manually symlink construct libraries together or
   * use a monorepo tool: in those cases, multiple copies of the `constructs`
   * library can be accidentally installed, and `instanceof` will behave
   * unpredictably. It is safest to avoid using `instanceof`, and using
   * this type-testing method instead.
   *
   * @returns true if `x` is an object created from a class which extends `Construct`.
   * @param x Any object
   */
  public static isConstruct(x: any): x is Construct {
    return x && typeof x === 'object' && x[CONSTRUCT_SYM];
  }

  /**
   * The tree node.
   */
  public readonly node: Node;

  /**
   * Creates a new construct node.
   *
   * @param scope The scope in which to define this construct
   * @param id The scoped construct ID. Must be unique amongst siblings. If
   * the ID includes a path separator (`/`) or a newline, then it will be
   * replaced by double dash `--`.
   */
  constructor(scope: Construct, id: string) {
    this.node = new Node(this, scope, id);

    // implement IDependable privately
    Dependable.implement(this, {
      dependencyRoots: [this],
    });
  }

  /**
   * Applies one or more mixins to this construct.
   *
   * Mixins are applied in order. The list of constructs is captured at the
   * start of the call, so constructs added by a mixin will not be visited.
   * Use multiple `with()` calls if subsequent mixins should apply to added
   * constructs.
   *
   * @param mixins The mixins to apply
   * @returns This construct for chaining
   */
  public with(...mixins: IMixin[]): IConstruct {
    return this.node.with(...mixins);
  };

  /**
   * Returns a string representation of this construct.
   */
  public toString() {
    return this.node.path || '<root>';
  }
}

/**
 * Implement this interface in order for the construct to be able to validate itself.
 */
export interface IValidation {
  /**
   * Validate the current construct.
   *
   * This method can be implemented by derived constructs in order to perform
   * validation logic. It is called on all constructs before synthesis.
   *
   * @returns An array of validation error messages, or an empty array if there the construct is valid.
   */
  validate(): string[];
}

/**
 * In what order to return constructs
 */
export enum ConstructOrder {
  /**
   * Depth-first, pre-order
   */
  PREORDER,

  /**
   * Depth-first, post-order (leaf nodes first)
   */
  POSTORDER,
}

const SEP_REGEX = new RegExp(`[${Node.PATH_SEP}${ADDR_SEP}]`, 'g');

/**
 * Return a sanitized version of an arbitrary string, so it can be used as an ID
 */
function sanitizeId(id: string) {
  // Escape the separators used by `path` and by `addr` as double dashes, so a
  // single id never looks like multiple path components in either of them.
  return id.replace(SEP_REGEX, '--');
}

/**
 * Options for `construct.addMetadata()`.
 */
export interface MetadataOptions {
  /**
   * Include stack trace with metadata entry.
   * @default false
   */
  readonly stackTrace?: boolean;

  /**
   * A JavaScript function to begin tracing from.
   *
   * This option is ignored unless `stackTrace` is `true`.
   *
   * @default addMetadata()
   */
  readonly traceFromFunction?: any;

  /**
   * The actual stack trace to be added to the metadata. If this
   * parameter is passed, the stackTrace parameter is ignored.
   */
  readonly stackTraceOverride?: string[];
}

// Mark all instances of 'Construct'
Object.defineProperty(Construct.prototype, CONSTRUCT_SYM, {
  value: true,
  enumerable: false,
  writable: false,
});

/**
 * Creates a new root construct node.
 *
 * The root construct represents the top of the construct tree and is not contained within a parent scope itself.
 * For root constructs, the id is optional.
 */
export class RootConstruct extends Construct {
  /**
   * Creates a new root construct node.
   *
   * @param id The scoped construct ID. Must be unique amongst siblings. If
   * the ID includes a path separator (`/`) or a newline, then it will be
   * replaced by double dash `--`.
   */
  constructor(id?: string) {
    super(undefined as any, id ?? '');
  }
}
