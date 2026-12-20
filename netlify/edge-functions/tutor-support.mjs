export function isValidTutorModelId(value) {
  return typeof value === 'string'
    && value.length <= 200
    && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+)?$/i.test(value);
}

export function buildDeterministicTutorFallback(question = '') {
  const hasQuestion = typeof question === 'string' && question.trim().length > 0;
  return [
    'The AI tutor is temporarily unavailable, so I will not guess at command-specific behavior.',
    hasQuestion ? 'Your question has been received. Use this safe investigation path while the model reconnects:' : 'Use this safe investigation path:',
    '1. Identify the exact command and its options before running it.',
    '2. Inspect how the shell resolves it with: type -a COMMAND',
    '3. Read its local documentation with: man COMMAND. If no manual is installed, try COMMAND --help when the program supports it.',
    '4. For an error, keep the exact command and error text; remove passwords, tokens, private keys, and other secrets before sharing.',
    '5. Do not repeat a command that changes files, permissions, disks, users, or network settings until you understand its effects.',
    'This fallback is deterministic guidance, not a claim that your command was executed or independently verified. Try the tutor again when the AI provider is available.',
  ].join('\n');
}
