// `kwiva test` — pass through to `bun test` in the app root (M4).

/** `kwiva test` — pass through to `bun test` in the app root. */
export async function testCommand(
  root: string,
  args: ReadonlyArray<string> = []
): Promise<void> {
  const proc = Bun.spawn(["bun", "test", ...args], {
    cwd: root,
    stdio: ["inherit", "inherit", "inherit"],
  });
  const code = await proc.exited;
  if (code !== 0) process.exit(code);
}
