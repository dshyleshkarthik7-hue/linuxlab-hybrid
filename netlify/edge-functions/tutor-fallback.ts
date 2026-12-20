const TOPIC_HINTS: Array<[RegExp, string]> = [
  [/\b(pwd|working directory)\b/i, "Use pwd to print the absolute path of your current working directory. Try cd /tmp followed by pwd, then cd - to return to the previous directory."],
  [/\b(ls|list files|directory contents)\b/i, "Use ls to list directory entries. Try ls -la to include hidden entries and show permissions, ownership, sizes, and timestamps."],
  [/\b(grep|search text)\b/i, "Use grep to find matching lines in text. For example, grep -n -i 'error' app.log shows matching lines with line numbers, ignoring case."],
  [/\b(find|locate files)\b/i, "Use find to search filesystem paths. For example, find . -type f -name '*.log' searches below the current directory for regular files ending in .log."],
  [/\b(chmod|permissions)\b/i, "chmod changes Unix permission bits. Prefer explicit modes such as chmod 640 file for owner read/write, group read, and no access for others; check with ls -l."],
  [/\b(ps|process)\b/i, "ps displays process information. Try ps aux to inspect processes, then use a carefully checked PID with tools such as kill when you have permission."],
  [/\b(df|disk space)\b/i, "df reports filesystem space. Use df -h for human-readable sizes and df -i to inspect inode usage."],
  [/\b(du|directory size)\b/i, "du estimates file and directory space usage. Try du -sh directory to show a concise total."],
  [/\b(ip|network|route)\b/i, "The ip tool inspects and configures Linux networking. Try ip addr for interfaces and addresses, and ip route for the routing table."],
  [/\b(tar|archive)\b/i, "tar creates and extracts archives. For a gzip-compressed archive use tar -czf backup.tar.gz directory/; inspect before extracting untrusted archives."],
];
export function deterministicTutorAnswer(question: string): string {
  const clean = question.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 1200);
  const match = TOPIC_HINTS.find(([pattern]) => pattern.test(clean));
  if (match) return match[1];
  return "I can help you work through this Linux question. First identify the command or subsystem involved, check its manual page with man COMMAND (or COMMAND --help), and inspect the current state before changing anything. If you share the exact command and error output with secrets removed, I can explain the next safe diagnostic step. This built-in fallback works without the AI provider.";
}
