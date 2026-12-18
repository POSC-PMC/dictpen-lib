export function createRegistry() {
  const nodes = [];
  let current = nodes;

  function suite(name, define) {
    const children = [];
    current.push({ name, children });
    const parent = current;
    current = children;
    try {
      define();
    } finally {
      current = parent;
    }
    return children;
  }

  function test(id, name, run) {
    current.push({ id, name, run });
  }

  return { nodes, suite, test };
}

const registry = createRegistry();
export const suite = registry.suite;
export const test = registry.test;
export const nodes = registry.nodes;
