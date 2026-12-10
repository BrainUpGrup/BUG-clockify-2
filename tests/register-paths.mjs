import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const PROJECT_ROOT = process.cwd();
const SRC_ROOT = path.join(PROJECT_ROOT, 'src');

function resolveCandidateFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mts`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
    path.join(basePath, 'index.js'),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignorar errores de acceso
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    // 1. Alias `@/*` -> `./src/*`
    if (specifier.startsWith('@/')) {
      const target = resolveCandidateFile(path.join(SRC_ROOT, specifier.slice(2)));
      if (target) {
        return {
          url: pathToFileURL(target).href,
          shortCircuit: true,
        };
      }
    }

    // 2. Imports relativos sin extensión en TypeScript (`./foo`, `../bar`)
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://') &&
      !context.parentURL.includes('/node_modules/')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = resolveCandidateFile(path.resolve(parentDir, specifier));
      if (target) {
        return {
          url: pathToFileURL(target).href,
          shortCircuit: true,
        };
      }
    }

    // 3. Next.js `next/server` y `next/headers` en ESM bajo Node
    if (specifier === 'next/server' || specifier === 'next/headers') {
      return nextResolve(`${specifier}.js`, context);
    }

    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (
      url.startsWith('file://') &&
      !url.includes('/node_modules/') &&
      (url.endsWith('.ts') || url.endsWith('.tsx'))
    ) {
      const filePath = fileURLToPath(url);
      const sourceText = fs.readFileSync(filePath, 'utf8');
      const { outputText } = ts.transpileModule(sourceText, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          resolveJsonModule: true,
        },
      });
      return {
        format: 'module',
        source: outputText,
        shortCircuit: true,
      };
    }

    return nextLoad(url, context);
  },
});
