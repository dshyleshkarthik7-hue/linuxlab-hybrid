import { strict as assert } from 'node:assert';
import { InBrowserLinuxEngine } from '../src/engine/LinuxEngine.ts';
import { AssessmentRunner } from '../src/engine/AssessmentRunner.ts';

async function run() {
  const e = new InBrowserLinuxEngine();

  assert.equal(await e.execute('pwd'), '/root');
  assert.ok((await e.execute('ping example.com')).startsWith('[SIMULATED — Engine A'));
  assert.ok((await e.execute('df')).startsWith('[SIMULATED — Engine A'));
  assert.equal(await e.execute('cd /tmp && pwd'), '/tmp');
  assert.equal(await e.execute('cd /root && pwd'), '/root');

  assert.equal(await e.execute('echo hi > f && cat f'), 'hi');
  assert.equal(await e.execute('cat missing && echo should-not-run'), 'cat: missing: No such file or directory');
  assert.equal(await e.execute('grep needle missing && echo should-not-run'), 'grep: missing: No such file or directory');
  assert.equal(await e.execute('echo invalid output && echo still-runs'), 'invalid output\nstill-runs');
  assert.equal(await e.execute('cat missing || echo recovered'), 'recovered');
  assert.equal(await e.execute('cat missing || echo one || echo two'), 'one');
  assert.equal(await e.execute('false || echo recovered'), 'recovered');
  assert.equal(await e.execute('echo one; echo two'), 'one\ntwo');
  assert.equal((await e.execute('echo alpha | grep alpha')).trim(), 'alpha');
  assert.equal((await e.execute('echo alpha | grep beta')).trim(), '');
  assert.equal((await e.execute('echo z | sort')).trim(), 'z');

  assert.equal(await e.execute('touch a && cp a b && mv b c && cat c'), '');
  assert.equal(await e.execute('cat b'), 'cat: b: No such file or directory');

  const found = await e.execute('find /root -name main.c');
  assert.equal(found.trim(), '/root/main.c');
  assert.ok((await e.execute('find /root -name "*.c"')).includes('/root/main.c'));
  assert.ok((await e.execute('find /root -type f')).includes('/root/main.c'));

  const ls = await e.execute('ls -la');
  assert.ok(ls.includes('main.c'));
  assert.ok((await e.execute('ls -l')).includes('-rw-r--r--'));

  assert.equal(await e.execute('rm c && cat c'), 'cat: c: No such file or directory');
  const touched = await e.execute('touch one two && ls');
  assert.ok(touched.includes('one'));
  assert.ok((await e.execute('ls')).includes('two'));
  assert.equal(await e.execute('mkdir dir && touch dir/file && cp dir/file /root && cat /root/file'), '');
  assert.equal(await e.execute('rm dir'), "rm: cannot remove 'dir': Is a directory");
  assert.equal(await e.execute('test -d dir'), '');
  assert.equal(await e.execute('rm -r dir'), '');
  assert.equal(await e.execute('echo one two | wc -w'), '2');

  // Regression coverage for shell semantics and common learner workflows.
  assert.equal(await e.execute('true && echo ok'), 'ok');
  assert.equal(await e.execute('false && echo no'), '');
  assert.equal(await e.execute('false || echo fallback'), 'fallback');
  assert.equal(await e.execute('echo a && false || echo b'), 'a\nb');
  assert.equal(await e.execute('echo a && false || echo b || echo c'), 'a\nb');
  assert.equal(await e.execute('cat missing || echo a && echo b'), 'a\nb');
  assert.equal(await e.execute('false || echo a && echo b'), 'a\nb');
  assert.equal(await e.execute('echo "invalid output" && echo ok'), 'invalid output\nok');
  assert.equal(await e.execute('echo first; false; echo last'), 'first\nlast');
  assert.equal((await e.execute('echo alpha | grep alpha | wc -l')).trim(), '1');
  assert.equal(await e.execute('echo hi > quoted && cat quoted'), 'hi');
  assert.ok((await e.execute('find /root -name "*.java"')).includes('/root/Main.java'));
  assert.equal(await e.execute('test -d /root'), '');
  assert.equal(await e.execute('test -f /root/main.c'), '');

  // A failed test predicate must participate in &&/|| control flow even though
  // it produces no stdout. This catches the old “empty output means success” bug.
  assert.equal(await e.execute('test -f /root && echo WRONG || echo correct'), 'correct');
  assert.equal(await e.execute('[ -f /root ] && echo WRONG || echo correct'), 'correct');
  assert.equal(await e.execute('test -d /root && echo directory'), 'directory');

  assert.equal(await e.execute('echo "a | b"'), 'a | b');
  assert.equal(await e.execute('echo "a > b"'), 'a > b');
  assert.equal(await e.execute("echo 'a >> b'"), 'a >> b');
  assert.equal(await e.execute('mkdir /tmp/redirection-tests'), '');
  assert.equal(await e.execute('echo "a > b" > /tmp/redirection-tests/quoted-redirection && cat /tmp/redirection-tests/quoted-redirection'), 'a > b');
  assert.equal(await e.execute('echo "a >> b" >> /tmp/redirection-tests/quoted-append && cat /tmp/redirection-tests/quoted-append'), 'a >> b');
  assert.equal(await e.execute('rm -r /tmp/redirection-tests'), '');
  assert.equal(await e.execute("echo 'a && b'"), 'a && b');
  assert.equal(await e.execute('echo first > /tmp/a; cat /tmp/a'), 'first');
  assert.equal(await e.execute('mkdir /tmp/nested && touch /tmp/nested/x && find /tmp -type f'), '/tmp/a\n/tmp/nested/x');
  assert.equal(await e.execute('rm /tmp/nested'), "rm: cannot remove '/tmp/nested': Is a directory");
  assert.equal(await e.execute('rm -r /tmp/nested && test -e /tmp/nested'), '');

  const javaPrimeProgram = `public class Main {
    public static void main(String[] args) {
      int num = 7;
      boolean isPrime = true;
      for (int i = 2; i <= num / 2; i++) {
        if (num % i == 0) { isPrime = false; break; }
      }
      if (isPrime) {
        System.out.println(num + " is a Prime Number");
      } else {
        System.out.println(num + " is not a Prime Number");
      }
    }
  }`;
  assert.match(e.executeGeneralCode(javaPrimeProgram, 'java', { num: 7 }), /Loop execution is not supported/);
  assert.match(e.executeGeneralCode(javaPrimeProgram, 'java', { num: 8 }), /Loop execution is not supported/);
  const javaAssessment = new AssessmentRunner(e).runJavaTestSuite(javaPrimeProgram);
  const composite = javaAssessment.checks.find(check => check.label === 'Composite test for 8');
  assert.equal(composite?.state, 'unable-to-verify');
  assert.equal(composite?.passed, false);
  assert.equal(javaAssessment.educationalOnly, true);
  assert.equal(javaAssessment.executionVerified, false);

  const nestedJava = `public class Main { static void main(String[] args) {
    int num = 8; boolean isPrime = false;
    if (num > 0) { if (isPrime) { System.out.println("inner"); } }
    if (isPrime) { System.out.println(num + " prime"); } else { System.out.println(num + " composite"); }
  } }`;
  assert.equal(e.executeGeneralCode(nestedJava, 'java', { num: 8 }), '8 composite\n');
  assert.equal(e.executeGeneralCode(nestedJava, 'java', { num: 7 }), '7 composite\n');

  const assessment = new AssessmentRunner(e);
  assert.equal(assessment.runCTestSuite(e.readFile('/root/main.c') || '').total > 0, true);
  assert.ok((await e.execute('free')).includes('illustrative 256 MiB model'));
  assert.ok((await e.execute('top')).includes('illustrative 256 MiB model'));

  // Regression tests for corrected simulator option and operand semantics.
  assert.equal(await e.execute('mkdir -p /tmp/regression/nested && test -d /tmp/regression/nested'), '');
  assert.equal(await e.execute('echo first > /tmp/regression/a && echo second > /tmp/regression/b'), '');
  assert.equal(await e.execute('cp /tmp/regression/a /tmp/regression/b /tmp'), '');
  assert.equal(await e.execute('cat /tmp/a'), 'first');
  assert.equal(await e.execute('cat /tmp/b'), 'second');
  assert.equal(await e.execute('mv /tmp/a /tmp/b /tmp/regression'), '');
  assert.equal(await e.execute('cat /tmp/regression/a'), 'first');
  assert.equal(await e.execute('cat /tmp/regression/b'), 'second');
  assert.equal(await e.execute('echo Alpha > /tmp/regression/text && echo beta >> /tmp/regression/text'), '');
  assert.equal(await e.execute('grep -i alpha /tmp/regression/text'), 'Alpha');
  assert.equal(await e.execute('grep -n beta /tmp/regression/text'), '2:beta');
  assert.equal(await e.execute('grep -iv alpha /tmp/regression/text'), 'beta');
  assert.equal(await e.execute('head -n 1 /tmp/regression/text'), 'Alpha');
  assert.equal(await e.execute('tail -n 1 /tmp/regression/text'), 'beta');
  assert.equal(await e.execute('touch /tmp/regression/data /tmp/regression/log && ls /tmp/regression/data'), 'data');
  assert.equal(await e.execute('mv /tmp/regression/a /tmp/regression/a && cat /tmp/regression/a'), 'first');
  assert.equal(await e.execute('export GREETING=world && echo "$GREETING"'), 'world');
  assert.equal(await e.execute("echo '$GREETING'"), '$GREETING');
  assert.equal(await e.execute('false; echo $?'), '1');
  assert.equal(await e.execute("printf 'hello %s\\n' world"), 'hello world\n');
  assert.equal(await e.execute("printf '%04d %.2f %%\\n' 7 3.5"), '0007 3.50 %\n');
  assert.equal(await e.execute("grep -c beta /tmp/regression/text"), '1');
  assert.equal(await e.execute('touch /tmp/regression/alpha.txt /tmp/regression/beta.txt /tmp/regression/gamma.log'), '');
  assert.equal(await e.execute('ls /tmp/regression/*.txt'), 'alpha.txt  beta.txt');
  assert.equal(await e.execute('mkdir -p /tmp/regression/copy-source/nested && echo content > /tmp/regression/copy-source/nested/value.txt'), '');
  assert.equal(await e.execute('cp -r /tmp/regression/copy-source /tmp/regression/copy-dest'), '');
  assert.equal(await e.execute('cat /tmp/regression/copy-dest/nested/value.txt'), 'content');
  assert.equal(await e.execute('mv /tmp/regression/copy-dest /tmp/regression/moved-copy && cat /tmp/regression/moved-copy/nested/value.txt'), 'content');
  assert.equal(await e.execute('mv /tmp/regression/moved-copy /tmp/regression/moved-copy/nested'), 'mv: cannot move /tmp/regression/moved-copy to a subdirectory of itself');
  assert.equal(await e.execute('cp -r /tmp/regression/copy-source /tmp/regression/copy-source/nested/loop'), 'cp: cannot copy a directory, /tmp/regression/copy-source into itself');

  console.log('LinuxTerminal engine checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
