import { posix, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const owner = context => relative(root, context.filename).replaceAll('\\', '/');

// Resolve against the importing file, not the number of ../ segments. Vite also
// accepts @, root-relative URLs, query suffixes and JS extensions for TS sources.
function moduleId(file, specifier) {
  const path = specifier.replaceAll('\\', '/').replace(/[?#].*$/, '');
  const id = path.startsWith('.') ? posix.join(posix.dirname(file), path)
    : posix.normalize(path.replace(/^@\//, 'src/').replace(/^\//, ''));
  return id.replace(/\.[cm]?[jt]sx?$/, '').replace(/\/(?:index)?$/, '');
}

function binding(code, id) {
  if (id?.type !== 'Identifier') return;
  for (let scope = code.getScope(id); scope; scope = scope.upper) {
    const variable = scope.set.get(id.name);
    if (variable) return variable.defs[0];
  }
}

function constant(code, node) {
  const def = binding(code, node);
  return def?.node.type === 'VariableDeclarator' && def.parent.kind === 'const' && def.node.id === def.name
    ? def.node.init : node;
}

const mediaReaders = new Set([
  'src/utils/imageFileUtils', 'src/utils/imageFileLookupPolicy', 'src/utils/urlImageFiles', 'src/utils/zipImageFiles',
  'src/utils/fetchDatasetResource', 'src/dataset/datasetSourceAdapters',
  'src/dataset/importers/importedMedia', 'src/dataset/importers/sourceAccess',
]);

function importsDatasetImplementation(node) {
  if (node.type === 'TSImportType' || node.importKind === 'type' || node.exportKind === 'type') return false;
  // Only named hooks and types cross the component-facing dataset entry point.
  return !node.specifiers || node.specifiers.some(spec => spec.importKind !== 'type' && spec.exportKind !== 'type'
    && !/^use[A-Z]/.test((spec.imported ?? spec.local)?.name));
}

const moduleBoundaries = {
  meta: { type: 'problem', schema: [], messages: {
    components: 'Core modules must not depend on UI components.',
    ui: 'Keep React and UI rendering out of core modules. Expose data to a UI hook instead.',
    dataset: 'Use useDataset() or useDatasetDiagnostics() for image and mask access, not source readers or singletons.',
  } },
  create(context) {
    const file = owner(context);
    const component = file.startsWith('src/components/');
    const core = /^src\/(archive|dataset|parsers|splat|store|wasm)\//.test(file);
    const production = !file.startsWith('src/test/') && !/\.(test|spec)\.[jt]sx?$/.test(file);
    // Top-level entry points compose the UI. Lower layers may not import back into it.
    if (!component && !core && !(production && /^src\/[^/]+\//.test(file))) return {};

    function check(node) {
      const source = constant(context.sourceCode, node.source);
      const path = source?.type === 'TemplateLiteral'
        ? source.quasis[0].value.cooked + (source.expressions.length ? '*' : '') : source?.value;
      if (typeof path !== 'string') return;
      const target = moduleId(file, path);
      if (component) {
        if (mediaReaders.has(target) || (production && /^src\/dataset(?:\/Dataset(?:Manager|Diagnostics))?$/.test(target)
          && importsDatasetImplementation(node))) context.report({ node: node.source, messageId: 'dataset' });
      } else if (/^src\/components(?:\/|$)/.test(target)) {
        context.report({ node: node.source, messageId: 'components' });
      } else if (core && production) {
        // The public dataset entry point owns React subscriptions, never rendering.
        if (file === 'src/dataset/index.ts' && target === 'react') return;
        if (/^(react|react-dom|@react-three|src\/icons)(\/|$)/.test(target)
          || (file.startsWith('src/parsers/') && /^src\/(hooks|nodes|theme)(\/|$)/.test(target))) {
          context.report({ node: node.source, messageId: 'ui' });
        }
      }
    }
    const visitors = { ImportDeclaration: check, ExportNamedDeclaration: check, ExportAllDeclaration: check,
      ImportExpression: check, TSImportType: check };
    if (core && production) {
      visitors.JSXElement = visitors.JSXFragment = node => context.report({ node, messageId: 'ui' });
    }
    return visitors;
  },
};

const property = node => node.property ?? node.key;
const propertyName = node => node.computed ? property(node).value : property(node).name ?? property(node).value;
const keyMethods = new Set(['getItem', 'setItem', 'removeItem']);
const migration = 'src/store/migration';
const middleware = 'zustand/middleware';

const storageKeys = {
  meta: { type: 'problem', schema: [], messages: {
    registry: 'Use STORAGE_KEYS from src/store/migration so settings can be migrated and reset together.',
  } },
  create(context) {
    const code = context.sourceCode;
    const file = owner(context);
    const registry = file === `${migration}.ts`;
    const hasMiddleware = code.ast.body.some(node => node.type === 'ImportDeclaration' && node.source.value === middleware);

    function imported(node, from, name) {
      const member = node.type === 'MemberExpression';
      const def = binding(code, member ? node.object : node);
      return def?.type === 'ImportBinding' && moduleId(file, def.parent.source.value) === from && (member
        ? def.node.type === 'ImportNamespaceSpecifier' && propertyName(node) === name : def.node.imported?.name === name);
    }

    function check(key, access) {
      const value = constant(code, key);
      // The registry itself iterates keys and passes them to its migration helpers.
      if (registry && value?.type === 'Identifier') return;
      if (value?.type === 'MemberExpression' && (registry ? value.object.name === 'STORAGE_KEYS'
        : imported(value.object, migration, 'STORAGE_KEYS'))) return;
      context.report({ node: key ?? access, messageId: 'registry' });
    }

    function localStorage(node) {
      if (node?.name === 'localStorage') return code.isGlobalReference(node);
      return node?.type === 'MemberExpression' && (node.object.name === 'window' || node.object.name === 'globalThis')
        && propertyName(node) === 'localStorage' && code.isGlobalReference(node.object);
    }

    return {
      MemberExpression(node) {
        const name = propertyName(node);
        if (!localStorage(node.object)) {
          if (!keyMethods.has(name)) return;
          const parent = binding(code, node.object)?.name.parent;
          if (!localStorage(parent?.type === 'AssignmentPattern' ? parent.right : parent?.init)) return;
        }
        if (name === 'length' || name === 'key') return;
        if (keyMethods.has(name) && node.parent.type === 'CallExpression' && node.parent.callee === node) {
          check(node.parent.arguments[0], node);
        } else {
          check(node.computed ? node.property : undefined, node);
        }
      },
      CallExpression(node) {
        if (!hasMiddleware || !imported(node.callee, middleware, 'persist')) return;
        const options = constant(code, node.arguments[1]);
        const name = options?.properties?.find(prop => prop.type === 'Property' && propertyName(prop) === 'name');
        check(name?.value, options ?? node);
      },
    };
  },
};

export default { rules: { 'module-boundaries': moduleBoundaries, 'storage-keys': storageKeys } };
