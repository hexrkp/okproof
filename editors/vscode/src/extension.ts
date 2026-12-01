// Thin VS Code wiring around core.ts. All decisions are made in core.ts.
import * as vscode from 'vscode';
import { claimCounts, diagnose, indexCriteria, lensTitle, parseCriteria, tagAt, type Claims, type CriterionLoc } from './core.js';

const MAX_BYTES = 1_000_000;

type Index = Map<string, CriterionLoc & { file: string }>;

/** Text of a workspace file, or undefined when it is unreadable or larger than MAX_BYTES (never read whole). */
async function readCapped(uri: vscode.Uri): Promise<string | undefined> {
  try {
    if ((await vscode.workspace.fs.stat(uri)).size > MAX_BYTES) return undefined;
    const bytes = await vscode.workspace.fs.readFile(uri);
    return bytes.byteLength > MAX_BYTES ? undefined : Buffer.from(bytes).toString('utf8');
  } catch {
    return undefined;
  }
}

/** fsPath -> the Uri findFiles returned, so definitions and openCriterion keep the real scheme and authority. */
const uriByFile = new Map<string, vscode.Uri>();

async function loadIndex(): Promise<Index> {
  const files = await vscode.workspace.findFiles('.okproof/*.md', undefined, 200);
  const proofs: { file: string; source: string }[] = [];
  uriByFile.clear();
  for (const uri of files) {
    if (uri.path.split('/').pop()!.startsWith('ledger-')) continue;
    const source = await readCapped(uri);
    if (source === undefined) continue;
    uriByFile.set(uri.fsPath, uri);
    proofs.push({ file: uri.fsPath, source });
  }
  return indexCriteria(proofs);
}

async function loadClaims(): Promise<Map<string, Claims>> {
  const files = await vscode.workspace.findFiles('.okproof/ledger-*.json', undefined, 200);
  const ledgers: unknown[] = [];
  for (const uri of files) {
    const text = await readCapped(uri);
    if (text === undefined) continue;
    try {
      ledgers.push(JSON.parse(text) as unknown);
    } catch {
      /* a half-written ledger: skip */
    }
  }
  return claimCounts(ledgers);
}

export function activate(context: vscode.ExtensionContext): void {
  const diagnostics = vscode.languages.createDiagnosticCollection('okproof');
  context.subscriptions.push(diagnostics);
  let index: Index = new Map();
  let claims = new Map<string, Claims>();
  const lensChanged = new vscode.EventEmitter<void>();

  const check = (doc: vscode.TextDocument): void => {
    if (doc.uri.scheme !== 'file' || doc.languageId === 'markdown' || doc.languageId === 'json') return;
    if (doc.getText().length > MAX_BYTES) return;
    const problems = diagnose(doc.getText(), index).map((p) => {
      const d = new vscode.Diagnostic(new vscode.Range(p.line, p.start, p.line, p.end), p.message, p.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
      d.source = 'okproof';
      d.code = p.code;
      return d;
    });
    diagnostics.set(doc.uri, problems);
  };

  // One bad file must never stop the others: each step is isolated, and nothing here can reject.
  const refresh = async (): Promise<void> => {
    try {
      index = await loadIndex();
    } catch {
      index = new Map();
    }
    try {
      claims = await loadClaims();
    } catch {
      claims = new Map();
    }
    try {
      lensChanged.fire();
    } catch {
      /* a listener failed: ignore */
    }
    for (const doc of vscode.workspace.textDocuments) {
      try {
        check(doc);
      } catch {
        /* one document failed: keep going */
      }
    }
  };
  const refreshSafe = (): void => {
    refresh().catch(() => undefined);
  };

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(check),
    vscode.workspace.onDidChangeTextDocument((e) => check(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => diagnostics.delete(d.uri)),
  );
  for (const glob of ['**/.okproof/*.md', '**/.okproof/ledger-*.json']) {
    const w = vscode.workspace.createFileSystemWatcher(glob);
    w.onDidChange(refreshSafe);
    w.onDidCreate(refreshSafe);
    w.onDidDelete(refreshSafe);
    context.subscriptions.push(w);
  }

  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      { pattern: '**/.okproof/*.md' },
      {
        onDidChangeCodeLenses: lensChanged.event,
        provideCodeLenses(doc) {
          return parseCriteria(doc.getText()).map((c) => new vscode.CodeLens(new vscode.Range(c.line, 0, c.line, 0), { title: lensTitle(claims.get(c.id)), command: '' }));
        },
      },
    ),
    // Go to definition: from a tag in any file to the criterion line in .okproof/.
    vscode.languages.registerDefinitionProvider(
      { scheme: 'file' },
      {
        provideDefinition(doc, pos) {
          const hit = tagAt(doc.lineAt(pos.line).text, 0, pos.character);
          const c = hit ? index.get(hit.id) : undefined;
          return c ? new vscode.Location((uriByFile.get(c.file) ?? vscode.Uri.file(c.file)), new vscode.Position(c.line, 0)) : undefined;
        },
      },
    ),
    vscode.commands.registerCommand('okproof.openCriterion', async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      const hit = tagAt(ed.document.lineAt(ed.selection.active.line).text, 0, ed.selection.active.character);
      const c = hit ? index.get(hit.id) : undefined;
      if (!c) {
        void vscode.window.showInformationMessage('No okproof tag with a known criterion at the cursor.');
        return;
      }
      const doc = await vscode.workspace.openTextDocument(uriByFile.get(c.file) ?? vscode.Uri.file(c.file));
      const shown = await vscode.window.showTextDocument(doc);
      const p = new vscode.Position(c.line, 0);
      shown.selection = new vscode.Selection(p, p);
      shown.revealRange(new vscode.Range(p, p), vscode.TextEditorRevealType.InCenter);
    }),
  );

  refreshSafe();
}

export function deactivate(): void {}
