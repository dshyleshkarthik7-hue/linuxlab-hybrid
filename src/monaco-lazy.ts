import type * as Monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

export type MonacoEditorModule = typeof import('monaco-editor');

export async function loadMonaco(): Promise<MonacoEditorModule> {
  const monacoModule = await import('monaco-editor');

  Object.assign(self, {
    MonacoEnvironment: {
      getWorker: (): Worker => new EditorWorker(),
    },
  });

  return monacoModule;
}

export type MonacoEditor = Monaco.editor.IStandaloneCodeEditor;
