import { App as Root } from './util';
import type { IConstruct } from '../src';
import { Construct, ConstructOrder, DependencyGroup, Dependable } from '../src';

// tslint:disable:variable-name
// tslint:disable:max-line-length

test('the "Root" construct is a special construct which can be used as the root of the tree', () => {
  const root = new Root();
  const node = root.node;
  expect(node.id).toBe('');
  expect(node.scope).toBeUndefined();
  expect(node.children.length).toBe(0);
});

test('an empty string is a valid name for the root construct', () => {
  const root = new Root();
  expect(root.node.id).toEqual('');

  expect(() => new Construct(root, '')).toThrow(/Only root constructs/);
});

test('construct.name returns the name of the construct', () => {
  const t = createTree();

  expect(t.child1.node.id).toBe('Child1');
  expect(t.child2.node.id).toBe('Child2');
  expect(t.child1_1.node.id).toBe('Child11');
  expect(t.child1_2.node.id).toBe('Child12');
  expect(t.child1_1_1.node.id).toBe('Child111');
  expect(t.child2_1.node.id).toBe('Child21');

});

test('construct id can use any character except the path separator', () => {
  const root = new Root();
  expect(() => new Construct(root, 'valid')).not.toThrow();
  expect(() => new Construct(root, 'ValiD')).not.toThrow();
  expect(() => new Construct(root, 'Va123lid')).not.toThrow();
  expect(() => new Construct(root, 'v')).not.toThrow();
  expect(() => new Construct(root, '  invalid' )).not.toThrow();
  expect(() => new Construct(root, 'invalid   ' )).not.toThrow();
  expect(() => new Construct(root, '123invalid' )).not.toThrow();
  expect(() => new Construct(root, 'in valid' )).not.toThrow();
  expect(() => new Construct(root, 'in_Valid' )).not.toThrow();
  expect(() => new Construct(root, 'in-Valid' )).not.toThrow();
  expect(() => new Construct(root, 'in\\Valid' )).not.toThrow();
  expect(() => new Construct(root, 'in.Valid' )).not.toThrow();
});

test('if construct id contains path seperators, they will be replaced by double-dash', () => {
  const root = new Root();
  const c = new Construct(root, 'Boom/Boom/Bam');
  expect(c.node.id).toBe('Boom--Boom--Bam');
});

test('if construct id contains the separator used by addresses, it will be replaced by double-dash', () => {
  const root = new Root();
  const c = new Construct(root, 'Boom\nBoom\nBam');
  expect(c.node.id).toBe('Boom--Boom--Bam');
  expect(c.node.path).toBe('Boom--Boom--Bam');
});

test('if "undefined" is forcefully used as an "id", it will be treated as an empty string', () => {
  const c = new Construct(undefined as any, undefined as any);
  expect(c.node.id).toBe('');
});

test('node.addr returns an opaque address for any construct', () => {
  const root = new Root();

  const child1 = new Construct(root, 'This is the first child');
  const child2 = new Construct(child1, 'Second level');
  const c1 = new Construct(child2, 'My construct');
  const c2 = new Construct(child1, 'My construct');

  expect(c1.node.path).toBe('This is the first child/Second level/My construct');
  expect(c2.node.path).toBe('This is the first child/My construct');
  expect(child1.node.addr).toBe('c8a0dfcbdc45cb728d75ebe6914d369e565dc3f61c');
  expect(child2.node.addr).toBe('c825c5541e02ebd68e79ea636e370985b6c2de40a9');
  expect(c1.node.addr).toBe('c83a2846e506bcc5f10682b564084bca2d275709ee');
  expect(c2.node.addr).toBe('c8003bcb3e82977712d0d7220b155cb69abd9ad383');
});

test('node.addr excludes "default" from the address calculation', () => {
  // GIVEN
  const root = new Root();
  const c1 = new Construct(root, 'c1');

  // WHEN:
  const group1 = new Construct(root, 'Default'); // <-- this is a "hidden node"
  const c1a = new Construct(group1, 'c1');
  const group2 = new Construct(root, 'DeFAULt'); // <-- not hidden, "Default" is case sensitive
  const c1b = new Construct(group2, 'c1');

  // THEN: all addresses are the same because they go through "default"
  const addr = c1.node.addr;
  const addrA = c1a.node.addr;
  const addrB = c1b.node.addr;

  expect(addr).toEqual('c86a34031367d11f4bef80afca42b7e7e5c6253b77');
  expect(addrA).toEqual(addr);
  expect(addrB).toEqual('c8fa72abd28f794f6bacb100b26beb761d004572f5');
  expect(addrB).not.toEqual(addr);
});

test('node.addr differs between an id that contains the address separator and the ids it resembles', () => {
  // GIVEN
  const root = new Root();

  // WHEN: a single id that carries the address separator, next to the two ids
  // it resembles
  const single = new Construct(root, 'a\nb');
  const nested = new Construct(new Construct(root, 'a'), 'b');

  // THEN
  expect(single.node.path).toBe('a--b');
  expect(nested.node.path).toBe('a/b');
  expect(single.node.addr).not.toEqual(nested.node.addr);
});

test('node.addr differs no matter where in the path the address separator appears', () => {
  // GIVEN
  const root = new Root();

  // WHEN: both paths consist of the components "a", "b" and "c", split up
  // differently
  const left = new Construct(new Construct(root, 'a'), 'b\nc');
  const right = new Construct(new Construct(root, 'a\nb'), 'c');

  // THEN
  expect(left.node.path).toBe('a/b--c');
  expect(right.node.path).toBe('a--b/c');
  expect(left.node.addr).not.toEqual(right.node.addr);
});

test('node.addr is deterministic: equally shaped trees hand out equal addresses', () => {
  const c1 = new Construct(new Root(), 'a');
  const c2 = new Construct(new Root(), 'a');

  expect(c1).not.toBe(c2);
  expect(c1.node.addr).toEqual(c2.node.addr);
});

test('construct.getChildren() returns an array of all children', () => {
  const root = new Root();
  const child = new Construct(root, 'Child1');
  new Construct(root, 'Child2');
  expect(child.node.children.length).toBe(0);
  expect(root.node.children.length).toBe(2);
});

test('construct.findChild(name) can be used to retrieve a child from a parent', () => {
  const root = new Root();
  const child = new Construct(root, 'Contruct');
  expect(root.node.tryFindChild(child.node.id)).toBe(child);
  expect(root.node.tryFindChild('NotFound')).toBeUndefined();
});

test('construct.getChild(name) can be used to retrieve a child from a parent', () => {
  const root = new Root();
  const child = new Construct(root, 'Contruct');
  expect(root.node.findChild(child.node.id)).toBe(child);
  expect(() => root.node.findChild('NotFound')).toThrow(/No child with id: 'NotFound'/);
});

test('construct.getContext(key) can be used to read a value from context', () => {
  // GIVEN
  const context = {
    ctx1: 12,
    ctx2: 'hello',
  };

  // WHEN
  const t = createTree(context);

  // THEN
  expect(t.child1_2.node.getContext('ctx1')).toBe(12);
  expect(t.child1_1_1.node.getContext('ctx2')).toBe('hello');
});

test('construct.getContext(key) throws if context is not defined', () => {
  // GIVEN
  const context = {
    ctx1: 12,
  };

  // WHEN
  const t = createTree(context);
  const key = 'ctx2';

  // THEN
  expect(t.child1_2.node.getContext('ctx1')).toBe(12);
  expect(() => {
    t.child1_1_1.node.getContext(key);
  }).toThrowError(`No context value present for ${key} key`);
});

test('construct.getAllContext can be used to read the full context of a root node', () => {
  // GIVEN
  const context = {
    ctx1: 12,
    ctx2: 'hello',
  };

  // WHEN
  const t = new Root();
  for (const [k, v] of Object.entries(context)) {
    t.node.setContext(k, v);
  }

  // THEN
  expect(t.node.getAllContext()).toStrictEqual(context);
});

test('construct.getAllContext can be used to read the full context of a node', () => {
  // GIVEN
  const context = {
    ctx1: 12,
    ctx2: 'hello',
  };

  // WHEN
  const t = createTree(context);
  t.child1_1_1.node.setContext('ctx1', 13);

  // THEN
  expect(t.child1_2.node.getAllContext()).toStrictEqual(context);
  expect(t.child1_1_1.node.getAllContext()).toStrictEqual({ ctx1: 13, ctx2: 'hello' });
});

test('construct.tryGetContext(key) can be used to read a value from context defined at the root level', () => {
  const context = {
    ctx1: 12,
    ctx2: 'hello',
  };

  const t = createTree(context);
  expect(t.child1_2.node.tryGetContext('ctx1')).toBe(12);
  expect(t.child1_1_1.node.tryGetContext('ctx2')).toBe('hello');
});

// tslint:disable-next-line:max-line-length
test('construct.setContext(k,v) sets context at some level and construct.tryGetContext(key) will return the lowermost value defined in the stack', () => {
  const root = new Root();
  const highChild = new Construct(root, 'highChild');
  highChild.node.setContext('c1', 'root');
  highChild.node.setContext('c2', 'root');

  const child1 = new Construct(highChild, 'child1');
  child1.node.setContext('c2', 'child1');
  child1.node.setContext('c3', 'child1');

  const child2 = new Construct(highChild, 'child2');
  const child3 = new Construct(child1, 'child1child1');
  child3.node.setContext('c1', 'child3');
  child3.node.setContext('c4', 'child3');

  expect(highChild.node.tryGetContext('c1')).toBe('root');
  expect(highChild.node.tryGetContext('c2')).toBe('root');
  expect(highChild.node.tryGetContext('c3')).toBeUndefined();

  expect(child1.node.tryGetContext('c1')).toBe('root');
  expect(child1.node.tryGetContext('c2')).toBe('child1');
  expect(child1.node.tryGetContext('c3')).toBe('child1');

  expect(child2.node.tryGetContext('c1')).toBe('root');
  expect(child2.node.tryGetContext('c2')).toBe('root');
  expect(child2.node.tryGetContext('c3')).toBeUndefined();

  expect(child3.node.tryGetContext('c1')).toBe('child3');
  expect(child3.node.tryGetContext('c2')).toBe('child1');
  expect(child3.node.tryGetContext('c3')).toBe('child1');
  expect(child3.node.tryGetContext('c4')).toBe('child3');
});

test('construct.setContext(key, value) can only be called before adding any children', () => {
  const root = new Root();
  new Construct(root, 'child1');
  expect(() => root.node.setContext('k', 'v')).toThrow(/Cannot set context after children have been added: child1/);
});

test('construct.pathParts returns an array of strings of all names from root to node', () => {
  const tree = createTree();
  expect(tree.root.node.path).toBe('');
  expect(tree.child1_1_1.node.path).toBe('HighChild/Child1/Child11/Child111');
  expect(tree.child2.node.path).toBe('HighChild/Child2');
});

test('if a root construct has a name, it should be included in the path', () => {
  const tree = createTree({});
  expect(tree.root.node.path).toBe('');
  expect(tree.child1_1_1.node.path).toBe('HighChild/Child1/Child11/Child111');
});

test('construct can not be created with the name of a sibling', () => {
  const root = new Root();

  // WHEN
  new Construct(root, 'SameName');

  // THEN: They have different paths
  expect(() => new Construct(root, 'SameName')).toThrow(/There is already a Construct with name 'SameName' in App/);

  // WHEN
  const c0 = new Construct(root, 'c0');
  new Construct(c0, 'SameName');

  // THEN: They have different paths
  expect(() => new Construct(c0, 'SameName')).toThrow(/There is already a Construct with name 'SameName' in Construct \[c0\]/);
});

test('addMetadata(type, data) can be used to attach metadata to constructs', () => {
  const root = new Root();
  const con = new Construct(root, 'MyConstruct');
  expect(con.node.metadata).toEqual([]);

  const node = con.node;
  (function FIND_ME() { // <-- Creates a stack trace marker we'll be able to look for
    node.addMetadata('key', 'value', { stackTrace: true });
    node.addMetadata('number', 103);
    node.addMetadata('array', [123, 456]);
  })();

  expect(node.metadata[0].type).toBe('key');
  expect(node.metadata[0].data).toBe('value');
  expect(node.metadata[1].data).toBe(103);
  expect(node.metadata[2].data).toEqual([123, 456]);

  expect(node.metadata[0].trace?.[0]).toContain('FIND_ME');
});

test('addMetadata() respects the "stackTrace" option', () => {
  const root = new Root();
  const con = new Construct(root, 'Foo');

  con.node.addMetadata('foo', 'bar1', { stackTrace: true });
  con.node.addMetadata('foo', 'bar2', { stackTrace: false });

  expect(con.node.metadata.length).toBe(2);
  expect(con.node.metadata[0]?.trace?.length).toBeGreaterThan(0);
  expect(con.node.metadata[1]?.trace).toBeUndefined();
});

test('addMetadata() respects the "stackTraceOverride" option', () => {
  const root = new Root();
  const con = new Construct(root, 'Foo');
  const customTrace = ['custom/path/file.ts:10', 'custom/path/other.ts:20'];

  con.node.addMetadata('foo', 'bar1', { stackTraceOverride: customTrace });
  con.node.addMetadata('foo', 'bar2', { stackTrace: true, stackTraceOverride: customTrace });
  con.node.addMetadata('foo', 'bar3', { stackTraceOverride: [] });
  con.node.addMetadata('foo', 'bar4', { stackTrace: true });

  expect(con.node.metadata[0].trace).toEqual(customTrace);
  expect(con.node.metadata[1].trace).toEqual(customTrace);
  expect(con.node.metadata[2].trace).toBeUndefined();
  expect(con.node.metadata[3].trace?.length).toBeGreaterThan(0);
});

test('addMetadata(type, undefined/null) is ignored', () => {
  const root = new Root();
  const con = new Construct(root, 'Foo');
  const node = con.node;
  node.addMetadata('Null', null);
  node.addMetadata('Undefined', undefined);
  node.addMetadata('True', true);
  node.addMetadata('False', false);
  node.addMetadata('Empty', '');

  const exists = (key: string) => node.metadata.find(x => x.type === key);

  expect(exists('Null')).toBeFalsy();
  expect(exists('Undefined')).toBeFalsy();
  expect(exists('True')).toBeTruthy();
  expect(exists('False')).toBeTruthy();
  expect(exists('Empty')).toBeTruthy();
});

test('multiple children of the same type, with explicit names are welcome', () => {
  const root = new Root();
  new MyBeautifulConstruct(root, 'mbc1');
  new MyBeautifulConstruct(root, 'mbc2');
  new MyBeautifulConstruct(root, 'mbc3');
  new MyBeautifulConstruct(root, 'mbc4');
  expect(root.node.children.length).toBeGreaterThanOrEqual(4);
});

// tslint:disable-next-line:max-line-length
test('node.addValidation() can be implemented to perform validation, node.validate() will return errors', () => {

  class MyConstruct extends Construct {
    constructor(scope: Construct, id: string) {
      super(scope, id);

      this.node.addValidation({ validate: () => ['my-error1', 'my-error2'] });
    }
  }

  class YourConstruct extends Construct {
    constructor(scope: Construct, id: string) {
      super(scope, id);

      this.node.addValidation({ validate: () => ['your-error1'] });
    }
  }

  class TheirConstruct extends Construct {
    constructor(scope: Construct, id: string) {
      super(scope, id);

      new YourConstruct(this, 'YourConstruct');

      this.node.addValidation({ validate: () => ['their-error'] });
    }
  }

  class TestStack extends Root {
    constructor() {
      super();

      new MyConstruct(this, 'MyConstruct');
      new TheirConstruct(this, 'TheirConstruct');

      this.node.addValidation({ validate: () => ['stack-error'] });
    }
  }

  const stack = new TestStack();

  const validateTree = (root: Construct) => {
    const errors: ValidationError[] = [];
    for (const child of root.node.children) {
      errors.push(...validateTree(child));
    }

    errors.push(...root.node.validate().map(message => ({ source: root, message })));
    return errors;
  };

  const errors = validateTree(stack)
    .map((v: ValidationError) => ({ path: v.source.node.path, message: v.message }));

  // validate DFS
  expect(errors).toEqual([
    { path: 'MyConstruct', message: 'my-error1' },
    { path: 'MyConstruct', message: 'my-error2' },
    { path: 'TheirConstruct/YourConstruct', message: 'your-error1' },
    { path: 'TheirConstruct', message: 'their-error' },
    { path: '', message: 'stack-error' },
  ]);

});

test('node.validate() returns an empty array if the construct does not implement IValidation', () => {
  // GIVEN
  const root = new Root();

  // THEN
  expect(root.node.validate()).toStrictEqual([]);
});

test('node.addValidation() can be used to add a validation function to a construct', () => {
  // GIVEN
  const construct = new Root();
  construct.node.addValidation({ validate: () => ['error1', 'error2'] });
  construct.node.addValidation({ validate: () => ['error3'] });

  expect(construct.node.validate()).toStrictEqual(['error1', 'error2', 'error3']);
});

test('construct.lock() protects against adding children anywhere under this construct (direct or indirect)', () => {

  const root = new Root();

  const c0a = new Construct(root, 'c0a');
  const c0b = new Construct(root, 'c0b');

  const c1a = new Construct(c0a, 'c1a');
  const c1b = new Construct(c0a, 'c1b');

  c0a.node.lock();

  // now we should still be able to add children to c0b, but not to c0a or any its children
  new Construct(c0b, 'c1a');
  expect(() => new Construct(c0a, 'fail1')).toThrow(/Cannot add children to "c0a" during synthesis/);
  expect(() => new Construct(c1a, 'fail2')).toThrow(/Cannot add children to "c0a\/c1a" during synthesis/);
  expect(() => new Construct(c1b, 'fail3')).toThrow(/Cannot add children to "c0a\/c1b" during synthesis/);

  new Construct(root, 'c2');

  // lock root
  root.node.lock();
  expect(() => new Construct(root, 'test')).toThrow(/Cannot add children during synthesis/);
});

test('findAll returns a list of all children in either DFS or BFS', () => {
  // GIVEN
  const c1 = new Construct(undefined as any, '1');
  const c2 = new Construct(c1, '2');
  new Construct(c1, '3');
  new Construct(c2, '4');
  new Construct(c2, '5');

  // THEN
  const node = c1.node;
  expect(node.findAll().map(x => x.node.id)).toEqual(c1.node.findAll(ConstructOrder.PREORDER).map(x => x.node.id)); // default is PreOrder
  expect(node.findAll(ConstructOrder.PREORDER).map(x => x.node.id)).toEqual(['1', '2', '4', '5', '3']);
  expect(node.findAll(ConstructOrder.POSTORDER).map(x => x.node.id)).toEqual(['4', '5', '2', '3', '1']);
});

test('ancestors returns a list of parents up to root', () => {
  const { child1_1_1 } = createTree();
  expect(child1_1_1.node.scopes.map(x => x.node.id)).toEqual(['', 'HighChild', 'Child1', 'Child11', 'Child111']);
});

test('"root" returns the root construct', () => {
  const { child1, child2, child1_1_1, root } = createTree();
  expect(child1.node.root).toBe(root);
  expect(child2.node.root).toBe(root);
  expect(child1_1_1.node.root).toBe(root);
});

describe('defaultChild', () => {
  test('returns the child with id "Resource"', () => {
    const root = new Root();
    new Construct(root, 'child1');
    const defaultChild = new Construct(root, 'Resource');
    new Construct(root, 'child2');

    expect(root.node.defaultChild).toBe(defaultChild);
  });
  test('returns the child with id "Default"', () => {
    const root = new Root();
    new Construct(root, 'child1');
    const defaultChild = new Construct(root, 'Default');
    new Construct(root, 'child2');

    expect(root.node.defaultChild).toBe(defaultChild);
  });
  test('can override defaultChild', () => {
    const root = new Root();
    new Construct(root, 'Resource');
    const defaultChild = new Construct(root, 'OtherResource');
    root.node.defaultChild = defaultChild;

    expect(root.node.defaultChild).toBe(defaultChild);
  });
  test('returns "undefined" if there is no default', () => {
    const root = new Root();
    new Construct(root, 'child1');
    new Construct(root, 'child2');

    expect(root.node.defaultChild).toBeUndefined();
  });
  test('fails if there are both "Resource" and "Default"', () => {
    const root = new Root();
    new Construct(root, 'child1');
    new Construct(root, 'Default');
    new Construct(root, 'child2');
    new Construct(root, 'Resource');

    expect(() => root.node.defaultChild)
      .toThrow(/Cannot determine default child for . There is both a child with id "Resource" and id "Default"/);
  });
});

describe('dependencies', () => {
  test('addDependency() defines a dependency between two scopes', () => {
    // GIVEN
    const root = new Root();
    const consumer = new Construct(root, 'consumer');
    const producer1 = new Construct(root, 'producer1');
    const producer2 = new Construct(root, 'producer2');

    // WHEN
    consumer.node.addDependency(producer1);
    consumer.node.addDependency(producer2);

    // THEN
    expect(consumer.node.dependencies.map(x => x.node.path)).toStrictEqual(['producer1', 'producer2']);
  });

  test('are deduplicated', () => {
    // GIVEN
    const root = new Root();
    const consumer = new Construct(root, 'consumer');
    const producer = new Construct(root, 'producer');


    // WHEN
    consumer.node.addDependency(producer);
    consumer.node.addDependency(producer);
    consumer.node.addDependency(producer);
    consumer.node.addDependency(producer);

    // THEN
    expect(consumer.node.dependencies.map(x => x.node.path)).toStrictEqual(['producer']);
  });

  test('can be removed', () => {
    // GIVEN
    const root = new Root();
    const consumer = new Construct(root, 'consumer');
    const producer = new Construct(root, 'producer');


    // WHEN
    consumer.node.addDependency(producer);
    consumer.node.removeDependency(producer);

    // THEN
    expect(consumer.node.dependencies.map(x => x.node.path)).toStrictEqual([]);
  });

  test('DependencyGroup can represent a group of disjoined producers', () => {
    // GIVEN
    const root = new Root();
    const group = new DependencyGroup(new Construct(root, 'producer1'), new Construct(root, 'producer2'));
    const consumer = new Construct(root, 'consumer');

    // WHEN
    group.add(new Construct(root, 'producer3'), new Construct(root, 'producer4'));
    consumer.node.addDependency(group);

    // THEN
    expect(consumer.node.dependencies.map(x => x.node.path)).toStrictEqual(['producer1', 'producer2', 'producer3', 'producer4']);
  });

  test('Dependable.implement() can be used to implement IDependable on any object', () => {
    // GIVEN
    const root = new Root();
    const producer = new Construct(root, 'producer');
    const consumer = new Construct(root, 'consumer');

    // WHEN
    const foo = { };
    Dependable.implement(foo, {
      get dependencyRoots() { return [producer]; },
    });
    consumer.node.addDependency(foo);

    // THEN
    expect(Dependable.of(foo).dependencyRoots.map(x => x.node.path)).toStrictEqual(['producer']);
    expect(consumer.node.dependencies.map(x => x.node.path)).toStrictEqual(['producer']);
  });

  test('Dependable.of() throws an error the object does not implement IDependable', () => {
    expect(() => Dependable.of({})).toThrow(/does not implement IDependable/);
  });

  test('dependencyRoots are only resolved when node dependencies are evaluated', () => {
    // GIVEN
    const root = new Root();
    const c1 = new Construct(root, 'c1');
    const c2 = new Construct(root, 'c2');
    const c3 = new Construct(root, 'c3');
    const group = new DependencyGroup();
    group.add(c2);
    c1.node.addDependency(group);

    // WHEN
    // add s3 after "addDependency" is called
    group.add(c3);

    // THEN
    expect(c1.node.dependencies.length).toBe(2);
    expect(c1.node.dependencies.map(x => x.node.path)).toStrictEqual(['c2', 'c3']);
  });

  test('DependencyGroup can also include other IDependables', () => {
    // GIVEN
    const root = new Root();
    const c1 = new Construct(root, 'c1');

    // WHEN
    const groupA = new DependencyGroup(new Construct(root, 'a1'), new Construct(root, 'a2'));
    const groupB = new DependencyGroup(new Construct(root, 'b1'), new Construct(root, 'b2'));
    const composite = new DependencyGroup(groupA);

    c1.node.addDependency(composite);
    composite.add(groupB);
    groupB.add(new Construct(root, 'b3'));

    // THEN
    expect(c1.node.dependencies.map(x => x.node.path)).toStrictEqual(['a1', 'a2', 'b1', 'b2', 'b3']);
    expect(c1.node.dependencies.length).toBe(5);
  });
});

test('tryRemoveChild()', () => {
  // GIVEN
  const root = new Root();
  new Construct(root, 'child1');
  new Construct(root, 'child2');

  // WHEN
  expect(root.node.children.length).toBe(2);
  expect(root.node.tryRemoveChild('child1')).toBeTruthy();
  expect(root.node.tryRemoveChild('child-not-found')).toBeFalsy();

  // THEN
  expect(root.node.children.length).toBe(1);
});

test('ids that match Object.prototype property names are ordinary child ids', () => {
  const names = ['toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__'];

  // a scope with no children yet
  const root = new Root();
  for (const name of names) {
    expect(root.node.tryFindChild(name)).toBeUndefined();
    const child = new Construct(root, name);
    expect(root.node.tryFindChild(name)).toBe(child);
    expect(root.node.findChild(name)).toBe(child);
  }
  expect(root.node.children.map(c => c.node.id)).toEqual(names);
  expect(() => new Construct(root, 'toString')).toThrow(/There is already a Construct with name 'toString'/);

  // a scope that already has an unrelated child
  const parent = new Root();
  new Construct(parent, 'child');
  for (const name of names) {
    expect(parent.node.tryFindChild(name)).toBeUndefined();
    expect(() => parent.node.findChild(name)).toThrow(`No child with id: '${name}'`);
    expect(parent.node.tryRemoveChild(name)).toBe(false);
  }
  expect(parent.node.children.length).toBe(1);
});

test('context keys that match Object.prototype property names are not inherited', () => {
  const root = new Root();
  root.node.setContext('k', 'v');

  for (const key of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
    expect(root.node.tryGetContext(key)).toBeUndefined();
    expect(() => root.node.getContext(key)).toThrow(`No context value present for ${key} key`);
  }

  const withKeys = new Root();
  withKeys.node.setContext('toString', 'a');
  withKeys.node.setContext('constructor', 'b');
  const child = new Construct(withKeys, 'child');
  expect(child.node.tryGetContext('toString')).toBe('a');
  expect(child.node.getContext('constructor')).toBe('b');
});

test('toString()', () => {
  // GIVEN
  const root = new Root();
  const child = new Construct(root, 'child');
  const grand = new Construct(child, 'grand');

  // THEN
  expect(root.toString()).toStrictEqual('<root>');
  expect(child.toString()).toStrictEqual('child');
  expect(grand.toString()).toStrictEqual('child/grand');
});

test('Construct.isConstruct returns true for constructs', () => {
  // GIVEN
  const root = new Root();
  class Subclass extends Construct {};
  const subclass = new Subclass(root, 'subclass');
  const someRandomObject = {};

  // THEN
  expect(Construct.isConstruct(root)).toBeTruthy();
  expect(Construct.isConstruct(subclass)).toBeTruthy();
  expect(Construct.isConstruct(undefined)).toBeFalsy();
  expect(Construct.isConstruct(null)).toBeFalsy();
  expect(Construct.isConstruct('string')).toBeFalsy();
  expect(Construct.isConstruct(1234)).toBeFalsy();
  expect(Construct.isConstruct(true)).toBeFalsy();
  expect(Construct.isConstruct([1, 2, 3])).toBeFalsy();
  expect(Construct.isConstruct(someRandomObject)).toBeFalsy();
});

function createTree(context?: any) {
  const root = new Root();
  const highChild = new Construct(root, 'HighChild');
  if (context) {
    Object.keys(context).forEach(key => highChild.node.setContext(key, context[key]));
  }

  const child1 = new Construct(highChild, 'Child1');
  const child2 = new Construct(highChild, 'Child2');
  const child1_1 = new Construct(child1, 'Child11');
  const child1_2 = new Construct(child1, 'Child12');
  const child1_1_1 = new Construct(child1_1, 'Child111');
  const child2_1 = new Construct(child2, 'Child21');

  return {
    root, child1, child2, child1_1, child1_2, child1_1_1, child2_1,
  };
}

class MyBeautifulConstruct extends Construct {
  constructor(scope: Construct, id: string) {
    super(scope, id);
  }
}

interface ValidationError {
  readonly source: IConstruct;
  readonly message: string;
}

describe('with() mixin support', () => {
  test('returns the construct for chaining', () => {
    const root = new Root();
    const result = root.with();
    expect(result).toBe(root);
  });

  test('applies a single mixin to the construct', () => {
    const root = new Root();
    const applied: IConstruct[] = [];
    const mixin = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied.push(c),
    };

    root.with(mixin);

    expect(applied).toContain(root);
  });

  test('applies multiple mixins to the construct', () => {
    const root = new Root();
    const applied1: IConstruct[] = [];
    const applied2: IConstruct[] = [];
    const mixin1 = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied1.push(c),
    };
    const mixin2 = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied2.push(c),
    };

    root.with(mixin1, mixin2);

    expect(applied1).toContain(root);
    expect(applied2).toContain(root);
  });

  test('applies mixin to all children in the tree', () => {
    const root = new Root();
    const child1 = new Construct(root, 'child1');
    new Construct(root, 'child2');
    new Construct(child1, 'grandchild');

    const applied: string[] = [];
    const mixin = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied.push(c.node.id || 'root'),
    };

    root.with(mixin);

    expect(applied).toEqual(['root', 'child1', 'grandchild', 'child2']);
  });

  test('only applies mixin to constructs that pass supports() check', () => {
    const root = new Root();
    new Construct(root, 'child1');
    new Construct(root, 'child2');

    const applied: string[] = [];
    const mixin = {
      supports: (c: IConstruct) => c.node.id === 'child1',
      applyTo: (c: IConstruct) => applied.push(c.node.id),
    };

    root.with(mixin);

    expect(applied).toEqual(['child1']);
  });

  test('does not apply mixin when supports() returns false for all', () => {
    const root = new Root();
    new Construct(root, 'child1');

    const applied: IConstruct[] = [];
    const mixin = {
      supports: () => false,
      applyTo: (c: IConstruct) => applied.push(c),
    };

    root.with(mixin);

    expect(applied).toHaveLength(0);
  });

  test('supports chaining multiple with() calls', () => {
    const root = new Root();
    const applied1: IConstruct[] = [];
    const applied2: IConstruct[] = [];
    const mixin1 = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied1.push(c),
    };
    const mixin2 = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied2.push(c),
    };

    root.with(mixin1).with(mixin2);

    expect(applied1).toContain(root);
    expect(applied2).toContain(root);
  });

  test('mixin can modify construct metadata', () => {
    const root = new Root();
    const mixin = {
      supports: () => true,
      applyTo: (c: IConstruct) => c.node.addMetadata('mixin-applied', true),
    };

    root.with(mixin);

    expect(root.node.metadata).toEqual([{ type: 'mixin-applied', data: true, trace: undefined }]);
  });

  test('applies mixins in order, completing each mixin before the next', () => {
    const root = new Root();
    new Construct(root, 'child');

    const order: string[] = [];
    const mixin1 = {
      supports: () => true,
      applyTo: (c: IConstruct) => order.push(`m1:${c.node.id || 'root'}`),
    };
    const mixin2 = {
      supports: () => true,
      applyTo: (c: IConstruct) => order.push(`m2:${c.node.id || 'root'}`),
    };

    root.with(mixin1, mixin2);

    expect(order).toEqual(['m1:root', 'm1:child', 'm2:root', 'm2:child']);
  });

  test('does not apply mixins to constructs added by other mixins', () => {
    const root = new Root();

    const applied: string[] = [];
    const addingMixin = {
      supports: (c: IConstruct) => c.node.id === '',
      applyTo: (c: IConstruct) => new Construct(c, 'added-by-mixin'),
    };
    const trackingMixin = {
      supports: () => true,
      applyTo: (c: IConstruct) => applied.push(c.node.id || 'root'),
    };

    root.with(addingMixin, trackingMixin);

    expect(applied).toEqual(['root']);
    expect(root.node.findChild('added-by-mixin')).toBeDefined();
  });
});
