// Thin VS Code wiring around core.ts. All decisions are made in core.ts.
import * as vscode from 'vscode';
import { claimCounts, diagnose, indexCriteria, lensTitle, parseCriteria, tagAt, type Claims, type CriterionLoc, type LedgerLike } from './core.js';

const MAX_BYTES = 1_000_000;

type Index = Map<string, CriterionLoc & { file: string }>;

async function loadIndex(): Promise<Index> {
  const files = await vscode.workspace.findFiles('.okproof/*.md', undefined, 200);
  const proofs: { file: string; source: string }[] = [];
  for (const uri of files) {
    if (uri.path.split('/').pop()!.startsWith('ledger-')) continue;
    try {
      proofs.push({ file: uri.fsPath, source: Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8') });
    } catch {
      /* unreadable: skip */
    }
  }
  return indexCriteria(proofs);
}

async function loadClaims(): Promise<Map<string, Claims>> {
  const files = await vscode.workspace.findFiles('.okproof/ledger-*.json', undefined, 200);
  const ledgers: LedgerLike[] = [];
  for (const uri of files) {
    try {
      ledgers.push(JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8')) as LedgerLike);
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

  const refresh = async (): Promise<void> => {
    index = await loadIndex();
    claims = await loadClaims();
    lensChanged.fire();
    for (const doc of vscode.workspace.textDocuments) check(doc);
  };

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(check),
    vscode.workspace.onDidChangeTextDocument((e) => check(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => diagnostics.delete(d.uri)),
  );
  for (const glob of ['**/.okproof/*.md', '**/.okproof/ledger-*.json']) {
    const w = vscode.workspace.createFileSystemWatcher(glob);
    w.onDidChange(() => void refresh());
    w.onDidCreate(() => void refresh());
    w.onDidDelete(() => void refresh());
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
          return c ? new vscode.Location(vscode.Uri.file(c.file), new vscode.Position(c.line, 0)) : undefined;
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
      const doc = await vscode.workspace.openTextDocument(c.file);
      const shown = await vscode.window.showTextDocument(doc);
      const p = new vscode.Position(c.line, 0);
      shown.selection = new vscode.Selection(p, p);
      shown.revealRange(new vscode.Range(p, p), vscode.TextEditorRevealType.InCenter);
    }),
  );

  void refresh();
}

export function deactivate(): void {}
